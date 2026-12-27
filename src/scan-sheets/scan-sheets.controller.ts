import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  StreamableFile,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiOkResponse,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ScanSheetsService } from './scan-sheets.service';
import { CreateScanSheetDto } from './dto/create-scan-sheet.dto';
import { CreateScanSheetResponseDto } from './dto/create-scan-sheet-response.dto';
import { RemoveScanSheetOrdersDto } from './dto/remove-scan-sheet-orders.dto';
import { RemoveScanSheetOrdersResponseDto } from './dto/remove-scan-sheet-orders-response.dto';
import { ScanSheetResponseDto } from './dto/scan-sheet-response.dto';
import { ScanSheetSenderQueryDto } from './dto/scan-sheet-sender-query.dto';

const NOVA_POSHTA_CALL_THROTTLE_TTL_MS = 60_000;
const NOVA_POSHTA_CALL_THROTTLE_LIMIT = 20;

@ApiTags('scan-sheets')
@Throttle({
  default: {
    limit: NOVA_POSHTA_CALL_THROTTLE_LIMIT,
    ttl: NOVA_POSHTA_CALL_THROTTLE_TTL_MS,
  },
})
@Controller('scan-sheets')
export class ScanSheetsController {
  constructor(private readonly scanSheetsService: ScanSheetsService) {}

  @Post()
  @ApiCreatedResponse({ type: CreateScanSheetResponseDto })
  create(@Body() dto: CreateScanSheetDto): Promise<CreateScanSheetResponseDto> {
    return this.scanSheetsService.create(dto);
  }

  @Get()
  @ApiOkResponse({ type: [ScanSheetResponseDto] })
  findAll(
    @Query() query: ScanSheetSenderQueryDto,
  ): Promise<ScanSheetResponseDto[]> {
    return this.scanSheetsService.findAll(query.senderId);
  }

  @Get(':ref/print')
  @Header('Content-Type', 'application/pdf')
  @ApiProduces('application/pdf')
  @ApiOkResponse({
    description: 'Nova Poshta scan sheet with its barcode as a PDF',
    schema: { type: 'string', format: 'binary' },
  })
  async getPdf(
    @Param('ref', ParseUUIDPipe) ref: string,
    @Query() query: ScanSheetSenderQueryDto,
  ): Promise<StreamableFile> {
    const buffer = await this.scanSheetsService.getPdf(ref, query.senderId);

    return new StreamableFile(buffer, {
      type: 'application/pdf',
      disposition: `inline; filename="scan-sheet-${ref}.pdf"`,
    });
  }

  @Delete(':ref/documents')
  @ApiOkResponse({ type: RemoveScanSheetOrdersResponseDto })
  removeOrders(
    @Param('ref', ParseUUIDPipe) ref: string,
    @Body() dto: RemoveScanSheetOrdersDto,
  ): Promise<RemoveScanSheetOrdersResponseDto> {
    return this.scanSheetsService.removeOrders(ref, dto);
  }

  @Delete(':ref')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @Param('ref', ParseUUIDPipe) ref: string,
    @Query() query: ScanSheetSenderQueryDto,
  ): Promise<void> {
    return this.scanSheetsService.remove(ref, query.senderId);
  }
}
