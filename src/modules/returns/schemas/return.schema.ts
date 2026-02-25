import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { ApiProperty } from '@nestjs/swagger';

export enum ReturnStatus {
  PENDING = 'pending',
  APPROVED = 'approved',
  REJECTED = 'rejected',
  SHIPPED = 'shipped',
  RECEIVED = 'received',
  REFUNDED = 'refunded',
  CLOSED = 'closed',
}

export enum ReturnReason {
  DEFECTIVE = 'defective',
  WRONG_ITEM = 'wrong_item',
  NOT_AS_DESCRIBED = 'not_as_described',
  CHANGED_MIND = 'changed_mind',
  SIZE_FIT = 'size_fit',
  ARRIVED_LATE = 'arrived_late',
  OTHER = 'other',
}

export enum RefundMethod {
  ORIGINAL_PAYMENT = 'original_payment',
  STORE_CREDIT = 'store_credit',
}

@Schema({ _id: false })
export class ReturnItem {
  @ApiProperty({ type: String })
  @Prop({ type: Types.ObjectId, ref: 'Product', required: true })
  productId: Types.ObjectId;

  @ApiProperty()
  @Prop({ required: true })
  productName: string;

  @ApiProperty()
  @Prop({ required: true, min: 1 })
  quantity: number;

  @ApiProperty()
  @Prop({ required: true, min: 0 })
  price: number;

  @ApiProperty()
  @Prop()
  image: string;
}

@Schema({ _id: false })
export class ReturnStatusHistory {
  @ApiProperty({ enum: ReturnStatus })
  @Prop({ type: String, enum: ReturnStatus, required: true })
  status: ReturnStatus;

  @ApiProperty()
  @Prop({ default: Date.now })
  timestamp: Date;

  @ApiProperty()
  @Prop()
  note: string;

  @ApiProperty()
  @Prop()
  updatedBy: string;
}

@Schema({ timestamps: true })
export class Return {
  @ApiProperty()
  @Prop({ required: true, unique: true })
  returnNumber: string;

  @ApiProperty({ type: String })
  @Prop({ type: Types.ObjectId, ref: 'Order', required: true })
  orderId: Types.ObjectId;

  @ApiProperty()
  @Prop({ required: true })
  orderNumber: string;

  @ApiProperty({ type: String })
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  customerId: Types.ObjectId;

  @ApiProperty({ type: String })
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  vendorId: Types.ObjectId;

  @ApiProperty({ type: [ReturnItem] })
  @Prop({ type: [ReturnItem], required: true })
  items: ReturnItem[];

  @ApiProperty({ enum: ReturnReason })
  @Prop({ type: String, enum: ReturnReason, required: true })
  reason: ReturnReason;

  @ApiProperty()
  @Prop()
  reasonDetail: string;

  @ApiProperty({ type: [String] })
  @Prop({ type: [String], default: [] })
  images: string[];

  @ApiProperty({ enum: ReturnStatus })
  @Prop({ type: String, enum: ReturnStatus, default: ReturnStatus.PENDING })
  status: ReturnStatus;

  @ApiProperty({ enum: RefundMethod })
  @Prop({ type: String, enum: RefundMethod, default: RefundMethod.ORIGINAL_PAYMENT })
  refundMethod: RefundMethod;

  @ApiProperty()
  @Prop({ min: 0 })
  refundAmount: number;

  @ApiProperty()
  @Prop()
  adminNote: string;

  @ApiProperty({ type: [ReturnStatusHistory] })
  @Prop({ type: [ReturnStatusHistory], default: [] })
  statusHistory: ReturnStatusHistory[];

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export type ReturnDocument = Return & Document;
export const ReturnSchema = SchemaFactory.createForClass(Return);

// returnNumber has unique: true in @Prop, so no duplicate index
ReturnSchema.index({ customerId: 1 });
ReturnSchema.index({ vendorId: 1 });
ReturnSchema.index({ orderId: 1 });
ReturnSchema.index({ status: 1 });
