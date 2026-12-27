import { ApiProperty } from '@nestjs/swagger';

export class RemoveScanSheetOrdersResponseDto {
  @ApiProperty({ type: [String] })
  removedOrderIds: string[];

  @ApiProperty({
    type: [String],
    description: 'Замовлення, які Нова Пошта не прибрала',
  })
  failedOrderIds: string[];

  @ApiProperty({ type: [String], description: 'Помилки від Нової Пошти' })
  errors: string[];
}
