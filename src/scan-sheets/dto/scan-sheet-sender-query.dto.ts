import { ApiProperty } from '@nestjs/swagger';
import { IsMongoId } from 'class-validator';

export class ScanSheetSenderQueryDto {
  @ApiProperty({ description: 'Відправник, якому належить реєстр' })
  @IsMongoId()
  senderId: string;
}
