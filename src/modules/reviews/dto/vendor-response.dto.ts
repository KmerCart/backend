import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNotEmpty, MaxLength } from 'class-validator';

export class VendorResponseDto {
  @ApiProperty({ example: 'Thank you for your feedback!' })
  @IsString()
  @IsNotEmpty({ message: 'Response comment is required' })
  @MaxLength(1000, { message: 'Response must be at most 1000 characters' })
  comment: string;
}
