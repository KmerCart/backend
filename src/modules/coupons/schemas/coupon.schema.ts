import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { ApiProperty } from '@nestjs/swagger';

export enum CouponType {
  PERCENTAGE = 'percentage',
  FIXED = 'fixed',
  FREE_SHIPPING = 'free_shipping',
}

@Schema({ timestamps: true })
export class Coupon {
  @ApiProperty()
  @Prop({ required: true, unique: true, uppercase: true, trim: true })
  code: string;

  @ApiProperty()
  @Prop({ required: true })
  description: string;

  @ApiProperty({ enum: CouponType })
  @Prop({ type: String, enum: CouponType, required: true })
  type: CouponType;

  @ApiProperty({ description: 'Discount value (percentage or fixed amount)' })
  @Prop({ required: true, min: 0 })
  value: number;

  @ApiProperty()
  @Prop({ min: 0, default: 0 })
  minimumOrderAmount: number;

  @ApiProperty()
  @Prop({ min: 0 })
  maximumDiscount: number;

  @ApiProperty()
  @Prop({ required: true })
  startDate: Date;

  @ApiProperty()
  @Prop({ required: true })
  endDate: Date;

  @ApiProperty()
  @Prop({ default: null })
  usageLimit: number;

  @ApiProperty()
  @Prop({ default: 1 })
  usageLimitPerUser: number;

  @ApiProperty()
  @Prop({ default: 0 })
  usedCount: number;

  @ApiProperty({ type: [String] })
  @Prop({ type: [String], default: [] })
  applicableCategories: string[];

  @ApiProperty({ type: [String] })
  @Prop({ type: [{ type: Types.ObjectId, ref: 'Product' }], default: [] })
  applicableProducts: Types.ObjectId[];

  @ApiProperty({ type: String })
  @Prop({ type: Types.ObjectId, ref: 'User' })
  vendorId: Types.ObjectId;

  @ApiProperty()
  @Prop({ default: true })
  isActive: boolean;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export type CouponDocument = Coupon & Document;
export const CouponSchema = SchemaFactory.createForClass(Coupon);

// code has unique: true in @Prop, so no duplicate index
CouponSchema.index({ isActive: 1, startDate: 1, endDate: 1 });
