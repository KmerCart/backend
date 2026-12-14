import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { createHash } from 'node:crypto';
import { CacheService } from '../../common/cache/cache.service';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationType } from '../notifications/schemas/notification.schema';
import { Cart } from '../cart/schemas/cart.schema';
import { Order, OrderStatus, PaymentStatus } from '../orders/schemas/order.schema';
import { User, UserDocument } from '../users/schemas/user.schema';
import {
  callLogistics,
  LogisticsError,
  sandboxConfigured,
  SandboxEvent,
  SANDBOX_EVENT_TYPES,
} from './logistics.bridge';
import { PickupPoint, Shipment, ShipmentDocument, ShipmentStatus } from './schemas/shipment.schema';

export interface AuthUser {
  id: string;
  email?: string;
  role: string;
}

export interface SellerQuote {
  vendorId: string;
  vendorName: string;
  originCity: string;
  weightGrams: number;
  quoteId: string;
  feeXaf: number;
  expiresAt: string;
}

export interface CartQuote {
  pickupPoint: PickupPoint;
  sellers: SellerQuote[];
  totalFee: number;
  currency: 'XAF';
}

const DEFAULT_ITEM_WEIGHT_KG = 0.5;
const QUOTE_SAFETY_MS = 60_000;
const ID_RE = /^[\w-]{1,100}$/;
const CITY_RE = /^[\p{L}][\p{L} '-]{0,49}$/u;

@Injectable()
export class LogisticsService {
  private readonly logger = new Logger('Logistics');

  constructor(
    @InjectModel(Shipment.name) private shipmentModel: Model<ShipmentDocument>,
    @InjectModel(Order.name) private orderModel: Model<Order>,
    @InjectModel(Cart.name) private cartModel: Model<Cart>,
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    private cache: CacheService,
    private notifications: NotificationsService,
  ) {}

  // ───────────────────────── access ─────────────────────────

  /** Sandbox logistics is only offered to allow-listed test accounts (all accounts outside production). */
  canUse(user?: AuthUser | null): boolean {
    if (!user || !sandboxConfigured()) return false;
    const list = (process.env.LOGISTICS_TEST_EMAILS || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (list.length === 0) return process.env.NODE_ENV !== 'production';
    return !!user.email && list.includes(user.email.toLowerCase());
  }

  private assertCanUse(user: AuthUser) {
    if (!this.canUse(user)) {
      throw new ForbiddenException('Pickup-point delivery is not available for this account');
    }
  }

  cities(): string[] {
    return (process.env.LOGISTICS_CITIES || 'Douala')
      .split(',')
      .map((s) => s.trim())
      .filter((s) => CITY_RE.test(s));
  }

  getConfig(user: AuthUser) {
    const enabled = this.canUse(user);
    return { enabled, mode: enabled ? 'sandbox' : null, cities: enabled ? this.cities() : [] };
  }

  // ───────────────────────── pickup points & quotes ─────────────────────────

  private normaliseCity(city: string): string {
    const c = (city || '').trim();
    if (!CITY_RE.test(c) || !this.cities().some((x) => x.toLowerCase() === c.toLowerCase())) {
      throw new BadRequestException('Pickup points are not available in that city');
    }
    return this.cities().find((x) => x.toLowerCase() === c.toLowerCase())!;
  }

  async getPickupPoints(user: AuthUser, cityInput: string): Promise<PickupPoint[]> {
    this.assertCanUse(user);
    const city = this.normaliseCity(cityInput);
    const cacheKey = `logistics:pudos:${city.toLowerCase()}`;
    const cached = await this.cache.get<PickupPoint[]>(cacheKey);
    if (cached) return cached;

    const res = await this.call('pudos', { city });
    const points: PickupPoint[] = (Array.isArray(res.points) ? res.points : [])
      .filter(
        (p: any) =>
          p &&
          typeof p.id === 'string' &&
          ID_RE.test(p.id) &&
          typeof p.name === 'string' &&
          p.name.length <= 200,
      )
      .map((p: any) => ({
        id: p.id,
        name: p.name,
        landmark: typeof p.landmark === 'string' ? p.landmark.slice(0, 300) : '',
        city,
      }));
    await this.cache.set(cacheKey, points, 600);
    return points;
  }

  private cartSignature(items: { productId: string; quantity: number }[]): string {
    const s = items
      .map((i) => `${i.productId}:${i.quantity}`)
      .sort()
      .join('|');
    return createHash('sha256').update(s).digest('hex');
  }

  /**
   * Price delivery of the caller's cart to a pickup point: one quote per seller.
   * The result is remembered for this user so the order uses the fee they were shown.
   */
  async quoteCart(user: AuthUser, cityInput: string, pudoId: string): Promise<CartQuote> {
    this.assertCanUse(user);
    const city = this.normaliseCity(cityInput);
    if (!ID_RE.test(pudoId || '')) throw new BadRequestException('Invalid pickup point');

    const points = await this.getPickupPoints(user, city);
    const pickupPoint = points.find((p) => p.id === pudoId);
    if (!pickupPoint) throw new BadRequestException('Pickup point not found');

    const cart = await this.cartModel
      .findOne({ userId: new Types.ObjectId(user.id) })
      .populate('items.productId', 'vendorId weight isActive name')
      .lean();
    const lines = (cart?.items || [])
      .map((i: any) => ({ product: i.productId, quantity: i.quantity }))
      .filter((l: any) => l.product && l.product.isActive);
    if (lines.length === 0) throw new BadRequestException('Cart is empty');

    const signature = this.cartSignature(
      lines.map((l: any) => ({ productId: l.product._id.toString(), quantity: l.quantity })),
    );
    const cacheKey = `logistics:quote:${user.id}`;
    const previous = await this.cache.get<{ signature: string; quote: CartQuote }>(cacheKey);
    if (
      previous &&
      previous.signature === signature &&
      previous.quote.pickupPoint.id === pudoId &&
      previous.quote.sellers.every((s) => Date.parse(s.expiresAt) - Date.now() > QUOTE_SAFETY_MS)
    ) {
      return previous.quote;
    }

    // Group the cart by seller
    const groups = new Map<string, { grams: number }>();
    for (const l of lines as any[]) {
      const vid = l.product.vendorId?.toString();
      if (!vid) throw new BadRequestException(`${l.product.name} has no seller`);
      const kg = l.product.weight > 0 ? l.product.weight : DEFAULT_ITEM_WEIGHT_KG;
      const g = groups.get(vid) || { grams: 0 };
      g.grams += Math.round(kg * 1000) * l.quantity;
      groups.set(vid, g);
    }

    const sellers: SellerQuote[] = [];
    for (const [vendorId, g] of groups) {
      const vendor = await this.userModel
        .findById(vendorId)
        .select('firstName vendorProfile.businessName vendorProfile.businessAddress.city')
        .lean();
      const weightGrams = Math.max(100, g.grams);
      if (weightGrams > 30000) {
        throw new BadRequestException('Parcel is too heavy for pickup-point delivery (max 30 kg per seller)');
      }
      const originCity = this.originCity(vendor);
      const q = await this.requestQuote(originCity, pudoId, weightGrams);
      sellers.push({
        vendorId,
        vendorName: (vendor as any)?.vendorProfile?.businessName || (vendor as any)?.firstName || 'Seller',
        originCity,
        weightGrams,
        ...q,
      });
    }

    const quote: CartQuote = {
      pickupPoint,
      sellers,
      totalFee: sellers.reduce((s, x) => s + x.feeXaf, 0),
      currency: 'XAF',
    };
    await this.cache.set(cacheKey, { signature, quote }, 14 * 60);
    return quote;
  }

  async forgetQuote(userId: string) {
    await this.cache.del(`logistics:quote:${userId}`);
  }

  private originCity(vendor: any): string {
    return (
      process.env.KC_SANDBOX_ORIGIN_CITY ||
      vendor?.vendorProfile?.businessAddress?.city ||
      'Douala'
    );
  }

  private async requestQuote(originCity: string, pudoId: string, weightGrams: number) {
    const res = await this.call('quote', { originCity, pudoId, weightGrams });
    const expires = Date.parse(res.expiresAt);
    if (
      typeof res.quoteId !== 'string' ||
      !ID_RE.test(res.quoteId) ||
      res.pudoId !== pudoId ||
      !Number.isSafeInteger(res.feeXaf) ||
      res.feeXaf < 0 ||
      !Number.isFinite(expires) ||
      expires <= Date.now()
    ) {
      throw new ServiceUnavailableException('Delivery quote was invalid. Please try again.');
    }
    return { quoteId: res.quoteId as string, feeXaf: res.feeXaf as number, expiresAt: new Date(expires).toISOString() };
  }

  /** Create one shipment record per seller for a new pickup-point order. */
  async attachShipments(order: { _id: any; orderNumber: string; customerId: any }, quote: CartQuote) {
    const docs = quote.sellers.map((s, i) => ({
      orderId: order._id,
      orderNumber: order.orderNumber,
      customerId: order.customerId,
      vendorId: new Types.ObjectId(s.vendorId),
      // Globally unique (order numbers repeat across databases, e.g. local tests vs live)
      fulfilmentId: `FUL-${order._id.toString()}-${i + 1}`,
      originCity: s.originCity,
      pickupPoint: quote.pickupPoint,
      weightGrams: s.weightGrams,
      quoteId: s.quoteId,
      quoteExpiresAt: new Date(s.expiresAt),
      feeXaf: s.feeXaf,
      status: ShipmentStatus.QUOTED,
    }));
    await this.shipmentModel.insertMany(docs);
  }

  // ───────────────────────── payment & booking ─────────────────────────

  /** Sandbox-only stand-in for a payment provider: marks the order paid, then books its parcels. */
  async simulatePayment(orderId: string, user: AuthUser) {
    this.assertCanUse(user);
    const order = await this.loadOrder(orderId);
    if (order.customerId.toString() !== user.id) throw new ForbiddenException('Access denied');
    if ((order as any).deliveryMethod !== 'pickup') {
      throw new BadRequestException('Test payment is only available for pickup-point orders');
    }
    if (order.status === OrderStatus.CANCELLED) throw new BadRequestException('Order is cancelled');

    if (order.paymentStatus !== PaymentStatus.PAID) {
      await this.orderModel.updateOne(
        { _id: order._id, paymentStatus: { $ne: PaymentStatus.PAID } },
        {
          $set: { paymentStatus: PaymentStatus.PAID, status: OrderStatus.CONFIRMED },
          $push: {
            statusHistory: {
              status: OrderStatus.CONFIRMED,
              timestamp: new Date(),
              note: 'Payment received (sandbox test payment)',
            },
          },
        },
      );
    }
    return this.bookOrder(orderId);
  }

  /** Book every parcel of a paid order that is not booked yet. Safe to call again. */
  async bookOrder(orderId: string) {
    const order = await this.loadOrder(orderId);
    if (order.paymentStatus !== PaymentStatus.PAID) {
      throw new BadRequestException('Order is not paid');
    }
    const pending = await this.shipmentModel.find({
      orderId: order._id,
      status: { $in: [ShipmentStatus.QUOTED, ShipmentStatus.FAILED] },
    });
    for (const s of pending) {
      await this.bookOne(s);
    }

    const shipments = await this.shipmentModel.find({ orderId: order._id }).lean();
    const booked = shipments.filter((s) => s.trackingNumber);
    if (booked.length) {
      const update: any = { $set: { trackingNumber: booked.map((s) => s.trackingNumber).join(', ') } };
      const allBooked = booked.length === shipments.length;
      if (allBooked) {
        update.$push = {
          statusHistory: {
            status: OrderStatus.PROCESSING,
            timestamp: new Date(),
            note: `Parcel booked with KmerCart Logistics (${booked.map((s) => s.trackingNumber).join(', ')})`,
          },
        };
        update.$set.status = OrderStatus.PROCESSING;
        await this.orderModel.updateOne({ _id: order._id, status: OrderStatus.CONFIRMED }, update);
      } else {
        await this.orderModel.updateOne({ _id: order._id }, { $set: update.$set });
      }
    }
    return this.publicShipments(shipments);
  }

  private async bookOne(s: ShipmentDocument) {
    const book = async () => {
      if (!s.quoteId || !s.quoteExpiresAt || s.quoteExpiresAt.getTime() - Date.now() < 30_000) {
        await this.requote(s);
      }
      return this.call('shipment', {
        orderId: s.orderNumber,
        fulfilmentId: s.fulfilmentId,
        quoteId: s.quoteId,
        pudoId: s.pickupPoint.id,
        idempotencyKey: s.fulfilmentId,
      });
    };

    let result: Record<string, any> | null = null;
    try {
      try {
        result = await book();
      } catch (err) {
        if (!(err instanceof LogisticsError)) throw err;
        if (err.code === 'TIMEOUT' || err.code === 'NETWORK' || err.httpStatus >= 500) {
          // The booking may have gone through: reconcile by fulfilment before asking for a new quote
          result = await this.lookup('status', { fulfilmentId: s.fulfilmentId }).catch(() => null);
          if (!result) throw err;
        } else if (['QUOTE_EXPIRED', 'QUOTE_NOT_ACTIVE', 'QUOTE_NOT_FOUND'].includes(err.code)) {
          s.quoteId = undefined as any;
          result = await book();
        } else {
          throw err;
        }
      }

      if (
        result.fulfilmentId !== s.fulfilmentId ||
        typeof result.shipmentId !== 'string' ||
        !ID_RE.test(result.shipmentId) ||
        typeof result.trackingNumber !== 'string' ||
        !ID_RE.test(result.trackingNumber)
      ) {
        throw new LogisticsError('INVALID_BOOKING', 502, 'Invalid booking response');
      }
      if (s.shipmentId && (s.shipmentId !== result.shipmentId || s.trackingNumber !== result.trackingNumber)) {
        throw new LogisticsError('BOOKING_MISMATCH', 502, 'Booking does not match the stored shipment');
      }
      s.shipmentId = result.shipmentId;
      s.trackingNumber = result.trackingNumber;
      s.status = ShipmentStatus.BOOKED;
      s.bookedAt = new Date();
      s.lastError = undefined as any;
      await s.save();
      this.logger.log(`Booked ${s.fulfilmentId} → ${s.shipmentId} (${s.trackingNumber})`);
    } catch (err: any) {
      const code = err instanceof LogisticsError ? err.code : 'ERROR';
      this.logger.warn(`Booking ${s.fulfilmentId} failed: ${code}`);
      await this.shipmentModel.updateOne(
        { _id: s._id, shipmentId: { $exists: false } },
        { $set: { status: ShipmentStatus.FAILED, lastError: code } },
      );
    }
  }

  private async requote(s: ShipmentDocument) {
    const q = await this.requestQuote(s.originCity, s.pickupPoint.id, s.weightGrams);
    if (q.feeXaf !== s.feeXaf) {
      this.logger.warn(`Fee for ${s.fulfilmentId} changed ${s.feeXaf} → ${q.feeXaf}; customer keeps the charged fee`);
    }
    s.quoteId = q.quoteId;
    s.quoteExpiresAt = new Date(q.expiresAt);
    await s.save();
  }

  // ───────────────────────── callbacks ─────────────────────────

  /** Apply one verified sandbox callback. Throws 503 so the sender retries when we can't apply it yet. */
  async acceptEvent(e: SandboxEvent) {
    const row = await this.shipmentModel.findOne({ fulfilmentId: e.fulfilmentId });
    if (!row || row.shipmentId !== e.shipmentId || row.trackingNumber !== e.trackingNumber) {
      throw new ServiceUnavailableException();
    }
    if (row.events.some((x) => x.eventId === e.eventId) || e.sequence <= row.sequence) {
      return { ignored: true };
    }
    if (e.sequence !== row.sequence + 1 || SANDBOX_EVENT_TYPES[row.sequence] !== e.type) {
      throw new ServiceUnavailableException();
    }
    const status = e.type.slice('shipment.'.length) as ShipmentStatus;
    const now = new Date();
    const res = await this.shipmentModel.updateOne(
      { _id: row._id, sequence: row.sequence, 'events.eventId': { $ne: e.eventId } },
      {
        $set: { sequence: e.sequence, status, lastEventAt: now },
        $push: { events: { eventId: e.eventId, sequence: e.sequence, type: e.type, receivedAt: now } },
      },
    );
    if (res.modifiedCount === 0) {
      // A concurrent delivery of the same event won the race
      const fresh = await this.shipmentModel.findById(row._id).lean();
      if (fresh && (fresh.sequence >= e.sequence)) return { ignored: true };
      throw new ServiceUnavailableException();
    }

    await this.applyToOrder(row.orderId, row.pickupPoint, e.type).catch((err) =>
      this.logger.error(`Order update after ${e.eventId} failed: ${err?.message}`),
    );
    return { accepted: true };
  }

  private async applyToOrder(orderId: Types.ObjectId, pudo: PickupPoint, type: string) {
    const order = await this.orderModel.findById(orderId).select('orderNumber customerId status').lean();
    if (!order) return;
    const link = `/orders/${orderId}`;
    const customerId = order.customerId.toString();

    if (type === 'shipment.collected') {
      const r = await this.orderModel.updateOne(
        { _id: orderId, status: { $in: [OrderStatus.CONFIRMED, OrderStatus.PROCESSING] } },
        {
          $set: { status: OrderStatus.SHIPPED },
          $push: { statusHistory: { status: OrderStatus.SHIPPED, timestamp: new Date(), note: 'Parcel collected by KmerCart Logistics' } },
        },
      );
      if (r.modifiedCount) {
        await this.notify(customerId, NotificationType.ORDER_SHIPPED, 'Your order is on its way',
          `Order ${order.orderNumber} was collected from the seller.`, link);
      }
    } else if (type === 'shipment.ready_for_pickup') {
      await this.notify(customerId, NotificationType.ORDER_SHIPPED, 'Ready for pickup',
        `A parcel from order ${order.orderNumber} is ready at ${pudo.name}${pudo.landmark ? ` (${pudo.landmark})` : ''}.`, link);
    } else if (type === 'shipment.delivered') {
      const open = await this.shipmentModel.countDocuments({
        orderId,
        status: { $nin: [ShipmentStatus.DELIVERED, ShipmentStatus.CANCELLED] },
      });
      if (open > 0) return;
      const r = await this.orderModel.updateOne(
        { _id: orderId, status: { $nin: [OrderStatus.DELIVERED, OrderStatus.CANCELLED, OrderStatus.REFUNDED] } },
        {
          $set: { status: OrderStatus.DELIVERED, deliveredAt: new Date() },
          $push: { statusHistory: { status: OrderStatus.DELIVERED, timestamp: new Date(), note: 'Collected by the customer at the pickup point' } },
        },
      );
      if (r.modifiedCount) {
        await this.notify(customerId, NotificationType.ORDER_DELIVERED, 'Order delivered',
          `Order ${order.orderNumber} has been collected. You can now review your items.`, link);
      }
    }
  }

  private async notify(userId: string, type: NotificationType, title: string, message: string, link: string) {
    try {
      await this.notifications.create({ userId, type, title, message, link });
    } catch (err: any) {
      this.logger.warn(`Notification failed: ${err?.message}`);
    }
  }

  // ───────────────────────── reads ─────────────────────────

  async getOrderShipments(orderId: string, user: AuthUser, live: boolean) {
    const order = await this.loadOrder(orderId);
    const isOwner = order.customerId.toString() === user.id;
    const isVendor = user.role === 'vendor' && order.items.some((i: any) => i.vendorId?.toString() === user.id);
    if (user.role !== 'admin' && !isOwner && !isVendor) throw new ForbiddenException('Access denied');

    const filter: any = { orderId: order._id };
    if (user.role === 'vendor' && !isOwner) filter.vendorId = new Types.ObjectId(user.id);
    const shipments = await this.shipmentModel.find(filter).sort({ fulfilmentId: 1 }).lean();
    const result: any[] = this.publicShipments(shipments);

    if (live && sandboxConfigured()) {
      await Promise.all(
        result.map(async (s) => {
          if (!s.shipmentId) return;
          try {
            const t = await this.lookup('tracking', { shipmentId: s.shipmentId });
            s.live = {
              status: typeof t.status === 'string' ? t.status : undefined,
              estimatedDeliveryDate: typeof t.estimatedDeliveryDate === 'string' ? t.estimatedDeliveryDate : undefined,
              lastSuccessfulUpdate: typeof t.lastSuccessfulUpdate === 'string' ? t.lastSuccessfulUpdate : undefined,
              events: (Array.isArray(t.events) ? t.events : []).map((ev: any) => ({
                sequence: ev?.sequence,
                eventType: ev?.eventType,
                occurredAt: ev?.occurredAt,
              })),
            };
          } catch (err: any) {
            s.live = { error: err instanceof LogisticsError ? err.code : 'ERROR' };
          }
        }),
      );
    }
    return {
      deliveryMethod: (order as any).deliveryMethod || 'address',
      canSimulatePayment:
        isOwner &&
        this.canUse(user) &&
        (order as any).deliveryMethod === 'pickup' &&
        order.paymentStatus !== PaymentStatus.PAID &&
        order.status !== OrderStatus.CANCELLED,
      shipments: result,
    };
  }

  private publicShipments(shipments: any[]) {
    return shipments.map((s) => ({
      fulfilmentId: s.fulfilmentId,
      vendorId: s.vendorId?.toString(),
      pickupPoint: s.pickupPoint,
      originCity: s.originCity,
      weightGrams: s.weightGrams,
      feeXaf: s.feeXaf,
      shipmentId: s.shipmentId,
      trackingNumber: s.trackingNumber,
      status: s.status,
      sequence: s.sequence,
      events: (s.events || []).map((e: any) => ({ sequence: e.sequence, type: e.type, receivedAt: e.receivedAt })),
      bookedAt: s.bookedAt,
      lastEventAt: s.lastEventAt,
      lastError: s.lastError,
    }));
  }

  private async lookup(op: 'status' | 'tracking', ref: Record<string, string>) {
    return this.call(op, ref);
  }

  private async loadOrder(orderId: string) {
    if (!Types.ObjectId.isValid(orderId)) throw new NotFoundException('Order not found');
    const order = await this.orderModel.findById(orderId).lean();
    if (!order) throw new NotFoundException('Order not found');
    return order as any;
  }

  /** Call the sandbox and turn its errors into user-safe HTTP errors. */
  private async call(op: Parameters<typeof callLogistics>[0], payload: object) {
    try {
      return await callLogistics(op, payload);
    } catch (err) {
      if (!(err instanceof LogisticsError)) throw err;
      this.logger.warn(`Logistics ${op} failed: ${err.code} (${err.httpStatus})`);
      if (op === 'shipment' || op === 'status' || op === 'tracking') throw err;
      if (['CITY_MISMATCH', 'PUDO_NOT_FOUND', 'PUDO_UNAVAILABLE', 'PUDO_FULL', 'VALIDATION'].includes(err.code)) {
        const msg: Record<string, string> = {
          CITY_MISMATCH: 'This seller cannot deliver to that pickup point. Choose a pickup point in the seller’s city.',
          PUDO_FULL: 'That pickup point is full. Please choose another.',
          PUDO_UNAVAILABLE: 'That pickup point is unavailable. Please choose another.',
          PUDO_NOT_FOUND: 'Pickup point not found.',
          VALIDATION: 'Delivery details were not accepted.',
        };
        throw new BadRequestException(msg[err.code]);
      }
      throw new ServiceUnavailableException('Delivery service is unavailable. Please try again shortly.');
    }
  }
}
