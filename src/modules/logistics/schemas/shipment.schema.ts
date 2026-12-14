import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export enum ShipmentStatus {
  QUOTED = 'quoted',
  BOOKED = 'booked',
  COLLECTED = 'collected',
  READY_FOR_PICKUP = 'ready_for_pickup',
  DELIVERED = 'delivered',
  FAILED = 'failed',
  CANCELLED = 'cancelled',
}

@Schema({ _id: false })
export class PickupPoint {
  @Prop({ required: true })
  id: string;

  @Prop()
  name: string;

  @Prop()
  landmark: string;

  @Prop()
  city: string;
}
export const PickupPointSchema = SchemaFactory.createForClass(PickupPoint);

@Schema({ _id: false })
export class ShipmentEventRecord {
  @Prop({ required: true })
  eventId: string;

  @Prop({ required: true })
  sequence: number;

  @Prop({ required: true })
  type: string;

  @Prop({ default: Date.now })
  receivedAt: Date;
}
const ShipmentEventRecordSchema = SchemaFactory.createForClass(ShipmentEventRecord);

/** One parcel per seller per order (a "fulfilment"), booked with KmerCart Logistics. */
@Schema({ timestamps: true })
export class Shipment {
  @Prop({ type: Types.ObjectId, ref: 'Order', required: true, index: true })
  orderId: Types.ObjectId;

  @Prop({ required: true })
  orderNumber: string;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  customerId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  vendorId: Types.ObjectId;

  @Prop({ required: true, unique: true })
  fulfilmentId: string;

  @Prop({ default: 'sandbox' })
  environment: string;

  @Prop({ required: true })
  originCity: string;

  @Prop({ type: PickupPointSchema, required: true })
  pickupPoint: PickupPoint;

  @Prop({ required: true, min: 1 })
  weightGrams: number;

  @Prop()
  quoteId: string;

  @Prop()
  quoteExpiresAt: Date;

  /** Fee charged to the customer for this parcel (whole XAF). */
  @Prop({ required: true, min: 0 })
  feeXaf: number;

  @Prop()
  shipmentId: string;

  @Prop()
  trackingNumber: string;

  @Prop({ type: String, enum: ShipmentStatus, default: ShipmentStatus.QUOTED })
  status: ShipmentStatus;

  /** Last accepted callback sequence (0 = none yet). */
  @Prop({ default: 0 })
  sequence: number;

  @Prop({ type: [ShipmentEventRecordSchema], default: [] })
  events: ShipmentEventRecord[];

  @Prop()
  bookedAt: Date;

  @Prop()
  lastEventAt: Date;

  @Prop()
  lastError: string;
}

export type ShipmentDocument = Shipment & Document;
export const ShipmentSchema = SchemaFactory.createForClass(Shipment);
ShipmentSchema.index({ 'events.eventId': 1 });
ShipmentSchema.index({ vendorId: 1, createdAt: -1 });
