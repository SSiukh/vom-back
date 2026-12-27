import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { Order, Sender } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { EncryptionService } from '../shared/encryption/encryption.service';
import {
  NovaPoshtaService,
  ScanSheetSummary,
} from '../nova-poshta/nova-poshta.service';
import { CreateScanSheetDto } from './dto/create-scan-sheet.dto';
import { CreateScanSheetResponseDto } from './dto/create-scan-sheet-response.dto';
import { RemoveScanSheetOrdersDto } from './dto/remove-scan-sheet-orders.dto';
import { RemoveScanSheetOrdersResponseDto } from './dto/remove-scan-sheet-orders-response.dto';
import { ScanSheetResponseDto } from './dto/scan-sheet-response.dto';

type WaybillOrder = Order & { npWaybillRef: string };

@Injectable()
export class ScanSheetsService {
  private readonly logger = new Logger(ScanSheetsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly encryption: EncryptionService,
    private readonly novaPoshta: NovaPoshtaService,
  ) {}

  async create(dto: CreateScanSheetDto): Promise<CreateScanSheetResponseDto> {
    const orders = await this.findWaybillOrders(dto.orderIds);
    const [{ senderId, senderAddressRef }] = orders;

    if (orders.some((order) => order.senderId !== senderId)) {
      throw new BadRequestException(
        'All orders in a scan sheet must belong to the same sender',
      );
    }
    if (orders.some((order) => order.senderAddressRef !== senderAddressRef)) {
      throw new BadRequestException(
        'All orders in a scan sheet must be sent from the same sender address',
      );
    }

    const sender = await this.findSender(senderId);
    const { apiKey } = sender;
    await this.assertNotInScanSheet(sender, orders);

    const result = await this.novaPoshta.createScanSheet(
      apiKey,
      orders.map((order) => order.npWaybillRef),
    );
    const added = new Set(result.addedDocumentRefs);
    const addedOrderIds = orders
      .filter((order) => added.has(order.npWaybillRef))
      .map((order) => order.id);

    try {
      await this.prisma.order.updateMany({
        where: { id: { in: addedOrderIds } },
        data: { scanSheetRef: result.ref },
      });
    } catch (error) {
      await this.cleanupOrphanedScanSheet(apiKey, result.ref);
      throw error;
    }

    return {
      ref: result.ref,
      number: result.number,
      addedOrderIds,
      failedOrderIds: orders
        .filter((order) => !added.has(order.npWaybillRef))
        .map((order) => order.id),
      errors: result.errors,
    };
  }

  async findAll(senderId: string): Promise<ScanSheetResponseDto[]> {
    const sender = await this.findSender(senderId);
    const scanSheets = await this.novaPoshta.getScanSheets(sender.apiKey);
    await this.releaseDeletedScanSheets(sender, scanSheets);

    return scanSheets;
  }

  async getPdf(ref: string, senderId: string): Promise<Buffer> {
    const { apiKey } = await this.findSender(senderId);

    return this.novaPoshta.getScanSheetPdf(apiKey, ref);
  }

  async removeOrders(
    ref: string,
    dto: RemoveScanSheetOrdersDto,
  ): Promise<RemoveScanSheetOrdersResponseDto> {
    const orders = await this.findWaybillOrders(dto.orderIds);
    if (orders.some((order) => order.senderId !== dto.senderId)) {
      throw new BadRequestException(
        'All orders must belong to the sender of the scan sheet',
      );
    }

    const { apiKey } = await this.findSender(dto.senderId);
    const result = await this.novaPoshta.removeScanSheetDocuments(
      apiKey,
      ref,
      orders.map((order) => order.npWaybillRef),
    );
    const removed = new Set(result.removedDocumentRefs);
    const removedOrderIds = orders
      .filter((order) => removed.has(order.npWaybillRef))
      .map((order) => order.id);

    await this.prisma.order.updateMany({
      where: { id: { in: removedOrderIds }, scanSheetRef: ref },
      data: { scanSheetRef: null },
    });

    return {
      removedOrderIds,
      failedOrderIds: orders
        .filter((order) => !removed.has(order.npWaybillRef))
        .map((order) => order.id),
      errors: result.errors,
    };
  }

  async remove(ref: string, senderId: string): Promise<void> {
    const { apiKey } = await this.findSender(senderId);

    await this.novaPoshta.deleteScanSheet(apiKey, ref);
    await this.prisma.order.updateMany({
      where: { senderId, scanSheetRef: ref },
      data: { scanSheetRef: null },
    });
  }

  private async findSender(senderId: string): Promise<Sender> {
    const sender = await this.prisma.sender.findUnique({
      where: { id: senderId },
    });
    if (!sender) {
      throw new BadRequestException('Sender not found');
    }

    return { ...sender, apiKey: this.encryption.decrypt(sender.apiKey) };
  }

  private async findWaybillOrders(orderIds: string[]): Promise<WaybillOrder[]> {
    const orders = await this.prisma.order.findMany({
      where: { id: { in: orderIds } },
    });
    if (orders.length !== orderIds.length) {
      throw new BadRequestException('Some of the orders were not found');
    }
    if (!orders.every((order): order is WaybillOrder => !!order.npWaybillRef)) {
      throw new BadRequestException(
        'Every order in a scan sheet must have a Nova Poshta waybill',
      );
    }

    return orders;
  }

  private async assertNotInScanSheet(
    sender: Sender,
    orders: WaybillOrder[],
  ): Promise<void> {
    const marked = orders.filter((order) => order.scanSheetRef);
    if (marked.length === 0) {
      return;
    }

    const scanSheets = await this.novaPoshta.getScanSheets(sender.apiKey);
    const existing = new Set(scanSheets.map((scanSheet) => scanSheet.ref));
    const unlisted = new Set(
      marked
        .map((order) => order.scanSheetRef!)
        .filter((ref) => !existing.has(ref)),
    );

    for (const ref of unlisted) {
      const exists = await this.novaPoshta.scanSheetExists(
        sender.apiKey,
        ref,
        sender.npCounterpartyRef,
      );
      if (exists) {
        existing.add(ref);
      }
    }

    const taken = marked.filter((order) => existing.has(order.scanSheetRef!));
    if (taken.length > 0) {
      throw new BadRequestException(
        `Orders are already in a scan sheet: ${taken.map((order) => order.id).join(', ')}`,
      );
    }
  }

  private async releaseDeletedScanSheets(
    sender: Sender,
    scanSheets: ScanSheetSummary[],
  ): Promise<void> {
    const marked = await this.prisma.order.findMany({
      where: { senderId: sender.id, scanSheetRef: { not: null } },
      select: { scanSheetRef: true },
    });
    const listed = new Set(scanSheets.map((scanSheet) => scanSheet.ref));
    const unlisted = [
      ...new Set(marked.map((order) => order.scanSheetRef!)),
    ].filter((ref) => !listed.has(ref));

    for (const ref of unlisted) {
      try {
        const exists = await this.novaPoshta.scanSheetExists(
          sender.apiKey,
          ref,
          sender.npCounterpartyRef,
        );
        if (!exists) {
          await this.prisma.order.updateMany({
            where: { senderId: sender.id, scanSheetRef: ref },
            data: { scanSheetRef: null },
          });
        }
      } catch (error) {
        this.logger.warn(
          `Could not check whether scan sheet ${ref} still exists: ${String(error)}`,
        );
      }
    }
  }

  private async cleanupOrphanedScanSheet(
    apiKey: string,
    ref: string,
  ): Promise<void> {
    try {
      await this.novaPoshta.deleteScanSheet(apiKey, ref);
    } catch (cleanupError) {
      this.logger.error(
        `Failed to delete Nova Poshta scan sheet ${ref} after its orders could not be marked — needs manual cleanup`,
        cleanupError instanceof Error ? cleanupError.stack : undefined,
      );
      throw new BadGatewayException(
        'The scan sheet was created in Nova Poshta but could not be saved — remove it manually',
      );
    }
  }
}
