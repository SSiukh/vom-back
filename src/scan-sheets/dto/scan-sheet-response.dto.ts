import { ApiProperty } from '@nestjs/swagger';

export class ScanSheetResponseDto {
  @ApiProperty({ description: 'Ідентифікатор реєстру в Новій Пошті' })
  ref: string;

  @ApiProperty({ description: 'Номер реєстру' })
  number: string;

  @ApiProperty({ description: 'Дата і час створення за даними Нової Пошти' })
  dateTime: string;

  @ApiProperty({ description: 'Кількість посилок у реєстрі' })
  count: number;

  @ApiProperty({ description: 'Чи реєстр уже друкували' })
  printed: boolean;
}
