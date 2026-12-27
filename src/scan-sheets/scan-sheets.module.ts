import { Module } from '@nestjs/common';
import { ScanSheetsController } from './scan-sheets.controller';
import { ScanSheetsService } from './scan-sheets.service';
import { EncryptionModule } from '../shared/encryption/encryption.module';
import { NovaPoshtaModule } from '../nova-poshta/nova-poshta.module';

@Module({
  imports: [EncryptionModule, NovaPoshtaModule],
  controllers: [ScanSheetsController],
  providers: [ScanSheetsService],
})
export class ScanSheetsModule {}
