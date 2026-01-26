import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsNumber,
  IsArray,
  IsOptional,
  IsBoolean,
  ValidateNested,
  Min,
  ArrayMinSize,
} from 'class-validator';
import { Type } from 'class-transformer';

export class VariantOptionDto {
  @ApiProperty({ example: 'color', description: 'Option name (e.g., size, color)' })
  @IsString()
  name: string;

  @ApiProperty({ example: 'Red', description: 'Option value' })
  @IsString()
  value: string;
}

export class CreateVariantDto {
  @ApiProperty({ type: [VariantOptionDto], description: 'Variant options' })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => VariantOptionDto)
  @ArrayMinSize(1)
  options: VariantOptionDto[];

  @ApiProperty({ example: 'SKU-RED-L', description: 'Unique SKU for this variant' })
  @IsString()
  sku: string;

  @ApiPropertyOptional({ description: 'Price override for this variant' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  price?: number;

  @ApiProperty({ description: 'Stock quantity for this variant' })
  @IsNumber()
  @Min(0)
  stock: number;

  @ApiPropertyOptional({ type: [String], description: 'Images specific to this variant' })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  images?: string[];

  @ApiPropertyOptional({ description: 'Weight override for this variant' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  weight?: number;
}

export class UpdateVariantDto {
  @ApiPropertyOptional({ type: [VariantOptionDto], description: 'Variant options' })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => VariantOptionDto)
  options?: VariantOptionDto[];

  @ApiPropertyOptional({ description: 'Unique SKU for this variant' })
  @IsOptional()
  @IsString()
  sku?: string;

  @ApiPropertyOptional({ description: 'Price override for this variant' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  price?: number;

  @ApiPropertyOptional({ description: 'Stock quantity for this variant' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  stock?: number;

  @ApiPropertyOptional({ type: [String], description: 'Images specific to this variant' })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  images?: string[];

  @ApiPropertyOptional({ description: 'Whether this variant is active' })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ description: 'Weight override for this variant' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  weight?: number;
}

export class BulkCreateVariantsDto {
  @ApiProperty({ type: [CreateVariantDto], description: 'Array of variants to create' })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateVariantDto)
  @ArrayMinSize(1)
  variants: CreateVariantDto[];
}
