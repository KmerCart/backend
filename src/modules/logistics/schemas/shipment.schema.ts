import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export enum ShipmentStatus {
  QUOTED = 'quoted', // priced at checkout, waiting for admin confirmation
  BOOKED = 'booked', // shipment.created
  SELLER_READY = 'seller_ready',
  ASSIGNED = 'assigned',
  COLLECTED = 'collected',
  IN_TRANSIT = 'in_transit',
  ARRIVED = 'arrived',
  READY_FOR_PICKUP = 'ready_for_pickup',
  DELIVERED = 'delivered',
  FAILED = 'failed', // delivery failed (shipment.failed)
  CANCELLED = 'cancelled',
  BOOKING_FAILED = 'booking_failed', // our createShipment call failed; admin can retry
}

@Schema({ _id: false })
export class PickupPoint {
  @Prop({ required: true })
  id: string;

  @Prop()
  code: string;

  @Prop()
  name: string;

  @Prop()
  landmark: string;

  @Prop()
  address: string;

  @Prop()
  neighbourhood: string;

  @Prop()
  openingHours: string;

  @Prop()
  city: string;
}
export const PickupPointSchema = SchemaFactory.createForClass(PickupPoint);

@Schema({ _id: false })
export class ShipmentEventRecord {
  @Prop({ required: true })
  eventId: string;

  @Prop()
  sequence: number;

  @Prop({ required: true })
  type: string;

  @Prop()
  status: string;

  @Prop()
  occurredAt: Date;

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

  @Prop()
  vendorName: string;

  @Prop({ required: true, unique: true })
  fulfilmentId: string;

  /** 'sandbox' or 'production' — the Base44 environment the parcel lives in. */
  @Prop({ default: 'sandbox' })
  environment: string;

  @Prop({ required: true })
  originCity: string;

  @Prop({ type: PickupPointSchema, required: true })
  pickupPoint: PickupPoint;

  @Prop({ required: true, min: 1 })
  weightGrams: number;

  @Prop({ default: 1 })
  itemCount: number;

  @Prop()
  quoteId: string;

  @Prop()
  quoteExpiresAt: Date;

  @Prop()
  serviceLevel: string;

  /** Fee charged to the customer for this parcel (whole XAF). */
  @Prop({ required: true, min: 0 })
  feeXaf: number;

  @Prop()
  shipmentId: string;

  @Prop()
  shipmentCode: string;

  @Prop()
  trackingNumber: string;

  @Prop()
  estimatedDeliveryDate: string;

  @Prop()
  promisedFrom: Date;

  @Prop()
  promisedUntil: Date;

  @Prop({ type: String, enum: ShipmentStatus, default: ShipmentStatus.QUOTED })
  status: ShipmentStatus;

  /** Highest event sequence applied to `status` (0 = none yet). */
  @Prop({ default: 0 })
  sequence: number;

  @Prop({ type: [ShipmentEventRecordSchema], default: [] })
  events: ShipmentEventRecord[];

  @Prop()
  bookedAt: Date;

  @Prop()
  sellerReadyAt: Date;

  @Prop()
  lastEventAt: Date;

  @Prop()
  lastError: string;

  /** Code the customer shows at the pickup point (from shipment.ready_for_pickup). Only the order's customer may read it. */
  @Prop({ select: false })
  collectionCode: string;

  @Prop()
  collectionCodeExpiresAt: Date;

  // Return leg (created when a return request is approved)
  @Prop({ type: Types.ObjectId, ref: 'Return' })
  returnId: Types.ObjectId;

  @Prop()
  returnShipmentId: string;

  @Prop()
  returnTrackingNumber: string;

  @Prop()
  returnStatus: string;
}

export type ShipmentDocument = Shipment & Document;
export const ShipmentSchema = SchemaFactory.createForClass(Shipment);
ShipmentSchema.index({ 'events.eventId': 1 });
ShipmentSchema.index({ shipmentId: 1 });
ShipmentSchema.index({ vendorId: 1, createdAt: -1 });
