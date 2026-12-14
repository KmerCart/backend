import { ApiProperty } from '@nestjs/swagger';
import {
  IsString,
  IsNumber,
  IsOptional,
  ValidateNested,
  MaxLength,
  Matches,
} from 'class-validator';
import { Type } from 'class-transformer';

class ShippingAddressDto {
  @ApiProperty()
  @IsString()
  fullName: string;

  @ApiProperty()
  @IsString()
  street: string;

  @ApiProperty()
  @IsString()
  city: string;

  @ApiProperty()
  @IsString()
  state: string;

  @ApiProperty()
  @IsString()
  zipCode: string;

  @ApiProperty()
  @IsString()
  country: string;

  @ApiProperty()
  @IsString()
  phone: string;
}

export class CreateOrderDto {
  @ApiProperty()
  @IsString()
  paymentMethod: string;

  @ApiProperty({ type: ShippingAddressDto })
  @ValidateNested()
  @Type(() => ShippingAddressDto)
  shippingAddress: ShippingAddressDto;

  @ApiProperty({ type: ShippingAddressDto, required: false })
  @ValidateNested()
  @Type(() => ShippingAddressDto)
  @IsOptional()
  billingAddress?: ShippingAddressDto;

  @ApiProperty({ required: false, deprecated: true, description: 'Ignored: shipping is computed by the server' })
  @IsNumber()
  @IsOptional()
  shippingCost?: number;

  @ApiProperty({ required: false, deprecated: true, description: 'Ignored: discounts are computed by the server' })
  @IsNumber()
  @IsOptional()
  discount?: number;

  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  notes?: string;

  @ApiProperty({ required: false, description: 'Coupon code; the discount is computed by the server' })
  @IsString()
  @IsOptional()
  @MaxLength(50)
  couponCode?: string;

  @ApiProperty({ required: false, description: 'KmerCart Logistics pickup point id (pickup-point delivery)' })
  @IsString()
  @IsOptional()
  @Matches(/^[\w-]{1,100}$/)
  pickupPointId?: string;

  @ApiProperty({ required: false, description: 'City of the pickup point' })
  @IsString()
  @IsOptional()
  @MaxLength(50)
  pickupCity?: string;
}
