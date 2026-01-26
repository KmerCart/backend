import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsNumber,
  IsArray,
  IsOptional,
  IsBoolean,
  ValidateNested,
  Min,
  IsMongoId,
} from 'class-validator';
import { Type } from 'class-transformer';

export class ShippingRateDto {
  @ApiProperty({ description: 'Minimum weight in kg' })
  @IsNumber()
  @Min(0)
  minWeight: number;

  @ApiProperty({ description: 'Maximum weight in kg' })
  @IsNumber()
  @Min(0)
  maxWeight: number;

  @ApiProperty({ description: 'Base price for this weight range' })
  @IsNumber()
  @Min(0)
  basePrice: number;

  @ApiPropertyOptional({ description: 'Additional price per kg over min weight' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  pricePerKg?: number;
}

export class CreateShippingZoneDto {
  @ApiProperty({ example: 'Cameroon - Douala' })
  @IsString()
  name: string;

  @ApiProperty({ example: 'cm-douala' })
  @IsString()
  code: string;

  @ApiPropertyOptional({ type: [String], example: ['CM'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  countries?: string[];

  @ApiPropertyOptional({ type: [String], example: ['Littoral'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  regions?: string[];

  @ApiPropertyOptional({ type: [String], example: ['Douala'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  cities?: string[];

  @ApiPropertyOptional({ description: 'Zone priority (lower = higher priority)' })
  @IsOptional()
  @IsNumber()
  priority?: number;
}

export class UpdateShippingZoneDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  countries?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  regions?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  cities?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  priority?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class CreateShippingMethodDto {
  @ApiProperty({ example: 'Standard Delivery' })
  @IsString()
  name: string;

  @ApiProperty({ example: 'standard' })
  @IsString()
  code: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ description: 'Estimated delivery days (min)' })
  @IsNumber()
  @Min(0)
  estimatedDaysMin: number;

  @ApiProperty({ description: 'Estimated delivery days (max)' })
  @IsNumber()
  @Min(0)
  estimatedDaysMax: number;

  @ApiProperty({ description: 'Shipping zone ID' })
  @IsMongoId()
  zoneId: string;

  @ApiPropertyOptional({ type: [ShippingRateDto], description: 'Weight-based rates' })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ShippingRateDto)
  rates?: ShippingRateDto[];

  @ApiPropertyOptional({ description: 'Flat rate (overrides weight-based if set)' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  flatRate?: number;

  @ApiPropertyOptional({ description: 'Free shipping threshold (order total)' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  freeShippingThreshold?: number;

  @ApiPropertyOptional({ description: 'Maximum weight allowed (kg)' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  maxWeight?: number;

  @ApiPropertyOptional({ description: 'Sort order for display' })
  @IsOptional()
  @IsNumber()
  sortOrder?: number;
}

export class UpdateShippingMethodDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  estimatedDaysMin?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  estimatedDaysMax?: number;

  @ApiPropertyOptional({ type: [ShippingRateDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ShippingRateDto)
  rates?: ShippingRateDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  flatRate?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  freeShippingThreshold?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  maxWeight?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  sortOrder?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class CalculateShippingDto {
  @ApiProperty({ description: 'Destination country (ISO code)', example: 'CM' })
  @IsString()
  country: string;

  @ApiPropertyOptional({ description: 'Destination region/state', example: 'Littoral' })
  @IsOptional()
  @IsString()
  region?: string;

  @ApiPropertyOptional({ description: 'Destination city', example: 'Douala' })
  @IsOptional()
  @IsString()
  city?: string;

  @ApiProperty({ description: 'Total weight in kg' })
  @IsNumber()
  @Min(0)
  weight: number;

  @ApiProperty({ description: 'Order subtotal for free shipping check' })
  @IsNumber()
  @Min(0)
  subtotal: number;
}

export class ShippingEstimate {
  @ApiProperty()
  methodId: string;

  @ApiProperty()
  methodCode: string;

  @ApiProperty()
  methodName: string;

  @ApiProperty()
  description: string;

  @ApiProperty()
  price: number;

  @ApiProperty()
  isFreeShipping: boolean;

  @ApiProperty()
  estimatedDaysMin: number;

  @ApiProperty()
  estimatedDaysMax: number;

  @ApiProperty()
  estimatedDelivery: string;
}
