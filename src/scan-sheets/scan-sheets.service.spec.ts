import { BadGatewayException, BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ScanSheetsService } from './scan-sheets.service';
import { PrismaService } from '../prisma/prisma.service';
import { EncryptionService } from '../shared/encryption/encryption.service';
import { NovaPoshtaService } from '../nova-poshta/nova-poshta.service';

const sender = {
  id: 'sender-1',
  apiKey: 'encrypted',
  npCounterpartyRef: 'counterparty-ref',
};

function order(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    senderId: 'sender-1',
    senderAddressRef: 'address-1',
    npWaybillRef: `waybill-${id}`,
    scanSheetRef: null,
    ...overrides,
  };
}

describe('ScanSheetsService', () => {
  let service: ScanSheetsService;
  const prisma = {
    order: { findMany: jest.fn(), updateMany: jest.fn() },
    sender: { findUnique: jest.fn() },
  };
  const novaPoshta = {
    createScanSheet: jest.fn(),
    getScanSheets: jest.fn(),
    scanSheetExists: jest.fn(),
    getScanSheetPdf: jest.fn(),
    removeScanSheetDocuments: jest.fn(),
    deleteScanSheet: jest.fn(),
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    prisma.sender.findUnique.mockResolvedValue(sender);
    const module = await Test.createTestingModule({
      providers: [
        ScanSheetsService,
        { provide: PrismaService, useValue: prisma },
        {
          provide: EncryptionService,
          useValue: { decrypt: () => 'raw-key' },
        },
        { provide: NovaPoshtaService, useValue: novaPoshta },
      ],
    }).compile();
    service = module.get(ScanSheetsService);
  });

  describe('create', () => {
    it('marks only the orders Nova Poshta accepted', async () => {
      prisma.order.findMany.mockResolvedValue([order('a'), order('b')]);
      novaPoshta.createScanSheet.mockResolvedValue({
        ref: 'sheet',
        number: '105-1',
        addedDocumentRefs: ['waybill-a'],
        errors: ['rejected'],
      });

      await expect(service.create({ orderIds: ['a', 'b'] })).resolves.toEqual({
        ref: 'sheet',
        number: '105-1',
        addedOrderIds: ['a'],
        failedOrderIds: ['b'],
        errors: ['rejected'],
      });
      expect(novaPoshta.createScanSheet).toHaveBeenCalledWith('raw-key', [
        'waybill-a',
        'waybill-b',
      ]);
      expect(prisma.order.updateMany).toHaveBeenCalledWith({
        where: { id: { in: ['a'] } },
        data: { scanSheetRef: 'sheet' },
      });
    });

    it.each([
      ['a missing order', [order('a')]],
      ['no waybill', [order('a'), order('b', { npWaybillRef: null })]],
      ['another sender', [order('a'), order('b', { senderId: 'other' })]],
      [
        'another address',
        [order('a'), order('b', { senderAddressRef: 'other' })],
      ],
    ])('rejects a selection with %s', async (_, orders) => {
      prisma.order.findMany.mockResolvedValue(orders);

      await expect(service.create({ orderIds: ['a', 'b'] })).rejects.toThrow(
        BadRequestException,
      );
      expect(novaPoshta.createScanSheet).not.toHaveBeenCalled();
    });

    it('rejects an order that is in an existing scan sheet', async () => {
      prisma.order.findMany.mockResolvedValue([
        order('a', { scanSheetRef: 'old' }),
      ]);
      novaPoshta.getScanSheets.mockResolvedValue([{ ref: 'old' }]);

      await expect(service.create({ orderIds: ['a'] })).rejects.toThrow(
        'already in a scan sheet',
      );
      expect(novaPoshta.createScanSheet).not.toHaveBeenCalled();
    });

    it('rejects an order whose unlisted scan sheet still exists', async () => {
      prisma.order.findMany.mockResolvedValue([
        order('a', { scanSheetRef: 'old' }),
      ]);
      novaPoshta.getScanSheets.mockResolvedValue([]);
      novaPoshta.scanSheetExists.mockResolvedValue(true);

      await expect(service.create({ orderIds: ['a'] })).rejects.toThrow(
        'already in a scan sheet',
      );
      expect(novaPoshta.createScanSheet).not.toHaveBeenCalled();
    });

    it('accepts an order whose scan sheet is no longer listed', async () => {
      prisma.order.findMany.mockResolvedValue([
        order('a', { scanSheetRef: 'gone' }),
      ]);
      novaPoshta.getScanSheets.mockResolvedValue([]);
      novaPoshta.scanSheetExists.mockResolvedValue(false);
      novaPoshta.createScanSheet.mockResolvedValue({
        ref: 'sheet',
        number: '1',
        addedDocumentRefs: ['waybill-a'],
        errors: [],
      });

      await expect(service.create({ orderIds: ['a'] })).resolves.toMatchObject({
        addedOrderIds: ['a'],
      });
    });

    it('deletes the scan sheet when orders cannot be marked', async () => {
      prisma.order.findMany.mockResolvedValue([order('a')]);
      novaPoshta.createScanSheet.mockResolvedValue({
        ref: 'sheet',
        number: '1',
        addedDocumentRefs: ['waybill-a'],
        errors: [],
      });
      prisma.order.updateMany.mockRejectedValue(new Error('db down'));

      await expect(service.create({ orderIds: ['a'] })).rejects.toThrow(
        'db down',
      );
      expect(novaPoshta.deleteScanSheet).toHaveBeenCalledWith(
        'raw-key',
        'sheet',
      );

      novaPoshta.deleteScanSheet.mockRejectedValue(new Error('np down'));
      await expect(service.create({ orderIds: ['a'] })).rejects.toThrow(
        BadGatewayException,
      );
    });
  });

  describe('findAll', () => {
    it('clears marks only for scan sheets Nova Poshta no longer has', async () => {
      novaPoshta.getScanSheets.mockResolvedValue([{ ref: 'listed' }]);
      prisma.order.findMany.mockResolvedValue(
        ['listed', 'gone', 'old', 'broken'].map((ref) => ({
          scanSheetRef: ref,
        })),
      );
      novaPoshta.scanSheetExists
        .mockResolvedValueOnce(false)
        .mockResolvedValueOnce(true)
        .mockRejectedValueOnce(new Error('np down'));

      await expect(service.findAll('sender-1')).resolves.toEqual([
        { ref: 'listed' },
      ]);
      expect(prisma.order.updateMany).toHaveBeenCalledTimes(1);
      expect(prisma.order.updateMany).toHaveBeenCalledWith({
        where: { senderId: 'sender-1', scanSheetRef: 'gone' },
        data: { scanSheetRef: null },
      });
    });

    it('rejects an unknown sender', async () => {
      prisma.sender.findUnique.mockResolvedValue(null);

      await expect(service.findAll('nope')).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  it('returns the PDF', async () => {
    novaPoshta.getScanSheetPdf.mockResolvedValue(Buffer.from('pdf'));

    await expect(service.getPdf('sheet', 'sender-1')).resolves.toEqual(
      Buffer.from('pdf'),
    );
  });

  describe('removeOrders', () => {
    it('unmarks only the removed orders', async () => {
      prisma.order.findMany.mockResolvedValue([order('a'), order('b')]);
      novaPoshta.removeScanSheetDocuments.mockResolvedValue({
        removedDocumentRefs: ['waybill-a'],
        errors: ['no'],
      });

      await expect(
        service.removeOrders('sheet', {
          senderId: 'sender-1',
          orderIds: ['a', 'b'],
        }),
      ).resolves.toEqual({
        removedOrderIds: ['a'],
        failedOrderIds: ['b'],
        errors: ['no'],
      });
      expect(prisma.order.updateMany).toHaveBeenCalledWith({
        where: { id: { in: ['a'] }, scanSheetRef: 'sheet' },
        data: { scanSheetRef: null },
      });
    });

    it('rejects orders of another sender', async () => {
      prisma.order.findMany.mockResolvedValue([order('a')]);

      await expect(
        service.removeOrders('sheet', { senderId: 'x', orderIds: ['a'] }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('remove', () => {
    it('deletes the scan sheet and unmarks its orders', async () => {
      await service.remove('sheet', 'sender-1');

      expect(prisma.order.updateMany).toHaveBeenCalledWith({
        where: { senderId: 'sender-1', scanSheetRef: 'sheet' },
        data: { scanSheetRef: null },
      });
    });

    it('keeps the marks when Nova Poshta refuses', async () => {
      novaPoshta.deleteScanSheet.mockRejectedValue(new BadRequestException());

      await expect(service.remove('sheet', 'sender-1')).rejects.toThrow(
        BadRequestException,
      );
      expect(prisma.order.updateMany).not.toHaveBeenCalled();
    });
  });
});
