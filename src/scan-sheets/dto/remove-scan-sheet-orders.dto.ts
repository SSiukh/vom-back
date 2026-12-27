import { ApiProperty } from '@nestjs/swagger';
import { ArrayNotEmpty, ArrayUnique, IsMongoId } from 'class-validator';

export class RemoveScanSheetOrdersDto {
  @ApiProperty({ description: 'Відправник, якому належить реєстр' })
  @IsMongoId()
  senderId: string;

  @ApiProperty({
    type: [String],
    description: 'Замовлення, які треба прибрати',
  })
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsMongoId({ each: true })
  orderIds: string[];
}
