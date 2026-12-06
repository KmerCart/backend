import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class RejectProductDto {
  @ApiProperty({ description: 'Shown to the vendor so they can fix and resubmit the product' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason: string;
}
