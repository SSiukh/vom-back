import { ApiProperty } from '@nestjs/swagger';
import { ArrayNotEmpty, ArrayUnique, IsMongoId } from 'class-validator';

export class CreateScanSheetDto {
  @ApiProperty({
    type: [String],
    description: 'Замовлення одного відправника з однієї адреси відправлення',
  })
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsMongoId({ each: true })
  orderIds: string[];
}
