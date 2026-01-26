import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { ApiProperty } from '@nestjs/swagger';

@Schema({ _id: false })
export class ShippingRate {
  @ApiProperty({ description: 'Minimum weight in kg' })
  @Prop({ required: true, min: 0 })
  minWeight: number;

  @ApiProperty({ description: 'Maximum weight in kg' })
  @Prop({ required: true, min: 0 })
  maxWeight: number;

  @ApiProperty({ description: 'Base price for this weight range' })
  @Prop({ required: true, min: 0 })
  basePrice: number;

  @ApiProperty({ description: 'Additional price per kg over min weight' })
  @Prop({ default: 0, min: 0 })
  pricePerKg: number;
}

export const ShippingRateSchema = SchemaFactory.createForClass(ShippingRate);

@Schema({ timestamps: true })
export class ShippingZone {
  @ApiProperty()
  @Prop({ required: true, unique: true })
  name: string;

  @ApiProperty()
  @Prop({ required: true, unique: true, lowercase: true })
  code: string;

  @ApiProperty({ type: [String], description: 'Countries in this zone (ISO codes)' })
  @Prop({ type: [String], default: [] })
  countries: string[];

  @ApiProperty({ type: [String], description: 'Regions/states in this zone' })
  @Prop({ type: [String], default: [] })
  regions: string[];

  @ApiProperty({ type: [String], description: 'Cities in this zone' })
  @Prop({ type: [String], default: [] })
  cities: string[];

  @ApiProperty({ description: 'Zone priority (lower = higher priority)' })
  @Prop({ default: 100 })
  priority: number;

  @ApiProperty()
  @Prop({ default: true })
  isActive: boolean;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export type ShippingZoneDocument = ShippingZone & Document;
export const ShippingZoneSchema = SchemaFactory.createForClass(ShippingZone);

@Schema({ timestamps: true })
export class ShippingMethod {
  @ApiProperty()
  @Prop({ required: true })
  name: string;

  @ApiProperty()
  @Prop({ required: true, unique: true, lowercase: true })
  code: string;

  @ApiProperty()
  @Prop()
  description: string;

  @ApiProperty({ description: 'Estimated delivery days (min)' })
  @Prop({ required: true, min: 0 })
  estimatedDaysMin: number;

  @ApiProperty({ description: 'Estimated delivery days (max)' })
  @Prop({ required: true, min: 0 })
  estimatedDaysMax: number;

  @ApiProperty({ type: String, description: 'Shipping zone ID' })
  @Prop({ type: Types.ObjectId, ref: 'ShippingZone', required: true })
  zoneId: Types.ObjectId;

  @ApiProperty({ type: [ShippingRate], description: 'Weight-based rates' })
  @Prop({ type: [ShippingRateSchema], default: [] })
  rates: ShippingRate[];

  @ApiProperty({ description: 'Flat rate (overrides weight-based if set)' })
  @Prop()
  flatRate: number;

  @ApiProperty({ description: 'Free shipping threshold (order total)' })
  @Prop()
  freeShippingThreshold: number;

  @ApiProperty({ description: 'Maximum weight allowed (kg)' })
  @Prop()
  maxWeight: number;

  @ApiProperty({ description: 'Sort order for display' })
  @Prop({ default: 0 })
  sortOrder: number;

  @ApiProperty()
  @Prop({ default: true })
  isActive: boolean;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export type ShippingMethodDocument = ShippingMethod & Document;
export const ShippingMethodSchema = SchemaFactory.createForClass(ShippingMethod);

// Indexes
ShippingZoneSchema.index({ code: 1 });
ShippingZoneSchema.index({ countries: 1 });
ShippingZoneSchema.index({ regions: 1 });
ShippingZoneSchema.index({ cities: 1 });

ShippingMethodSchema.index({ code: 1 });
ShippingMethodSchema.index({ zoneId: 1 });
ShippingMethodSchema.index({ isActive: 1, sortOrder: 1 });
