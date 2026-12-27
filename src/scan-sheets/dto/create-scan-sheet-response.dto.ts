import { ApiProperty } from '@nestjs/swagger';

export class CreateScanSheetResponseDto {
  @ApiProperty({ description: 'Ідентифікатор реєстру в Новій Пошті' })
  ref: string;

  @ApiProperty({ description: 'Номер реєстру' })
  number: string;

  @ApiProperty({ type: [String] })
  addedOrderIds: string[];

  @ApiProperty({
    type: [String],
    description: 'Замовлення, які Нова Пошта не додала',
  })
  failedOrderIds: string[];

  @ApiProperty({ type: [String], description: 'Помилки від Нової Пошти' })
  errors: string[];
}
