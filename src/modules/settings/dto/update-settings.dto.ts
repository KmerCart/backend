import { ApiProperty } from '@nestjs/swagger';
import {
  IsDefined,
  IsIn,
  IsInt,
  IsObject,
  IsString,
  Length,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { CurrencyPosition } from '../schemas/setting.schema';

export class CurrencySettingsDto {
  @ApiProperty({ example: 'XAF', description: 'ISO 4217 currency code (3 letters)' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsString()
  @Matches(/^[A-Z]{3}$/, { message: 'code must be a 3-letter ISO currency code (e.g. XAF)' })
  code: string;

  @ApiProperty({ example: 'CFA' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(1, 8)
  symbol: string;

  @ApiProperty({ enum: ['before', 'after'], example: 'after' })
  @IsIn(['before', 'after'])
  position: CurrencyPosition;

  @ApiProperty({ example: 0, minimum: 0, maximum: 3 })
  @IsInt()
  @Min(0)
  @Max(3)
  decimals: number;
}

export class UpdateSettingsDto {
  @ApiProperty({ type: CurrencySettingsDto })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => CurrencySettingsDto)
  currency: CurrencySettingsDto;
}
