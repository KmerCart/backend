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
import { Order, OrderStatus } from '../orders/schemas/order.schema';
import { Return, ReturnStatus } from '../returns/schemas/return.schema';
import { User, UserDocument } from '../users/schemas/user.schema';
import { callMarketplace, LogisticsError, logisticsConfigured, logisticsMode } from './logistics.client';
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
  itemCount: number;
  quoteId: string;
  feeXaf: number;
  expiresAt: string;
  serviceLevel?: string;
  estimatedDeliveryDate?: string;
}

export interface CartQuote {
  pickupPoint: PickupPoint;
  sellers: SellerQuote[];
  totalFee: number;
  currency: 'XAF';
}

/** Webhook body from KmerCart Logistics (General Marketplace API). */
export interface MarketplaceEvent {
  eventId: string;
  eventType: string;
  occurredAt?: string;
  sequence?: number;
  orderId?: string;
  fulfilmentId?: string;
  fulfillmentId?: string;
  shipmentId?: string;
  shipmentCode?: string;
  trackingNumber?: string;
  status?: string;
  sandbox?: boolean;
  returnShipmentId?: string;
  /** Only on shipment.ready_for_pickup: the code the customer shows at the counter. */
  collectionCode?: string;
  collectionCodeExpiresAt?: string;
}

const DEFAULT_ITEM_WEIGHT_KG = 0.5;
const QUOTE_SAFETY_MS = 60_000;
const DEFAULT_QUOTE_TTL_MS = 15 * 60_000;
const ID_RE = /^[\w:.-]{1,120}$/;
const CITY_RE = /^[\p{L}][\p{L} '-]{0,49}$/u;
const COLLECTION_CODE_RE = /^[0-9]{6}$/;
/** Statuses after which the collection code is no longer usable. */
const CODE_FINISHED = new Set<ShipmentStatus>([ShipmentStatus.DELIVERED, ShipmentStatus.CANCELLED, ShipmentStatus.FAILED]);

/** Shipment event → our parcel status. */
const EVENT_STATUS: Record<string, ShipmentStatus> = {
  'shipment.created': ShipmentStatus.BOOKED,
  'shipment.seller_ready': ShipmentStatus.SELLER_READY,
  'shipment.assigned': ShipmentStatus.ASSIGNED,
  'shipment.collected': ShipmentStatus.COLLECTED,
  'shipment.in_transit': ShipmentStatus.IN_TRANSIT,
  'shipment.arrived': ShipmentStatus.ARRIVED,
  'shipment.ready_for_pickup': ShipmentStatus.READY_FOR_PICKUP,
  'shipment.delivered': ShipmentStatus.DELIVERED,
  'shipment.failed': ShipmentStatus.FAILED,
  'shipment.cancelled': ShipmentStatus.CANCELLED,
};
const RETURN_EVENTS = new Set(['return.created', 'return.in_transit', 'return.completed']);
/** Parcel has physically left the seller. */
const MOVING = new Set<ShipmentStatus>([
  ShipmentStatus.COLLECTED,
  ShipmentStatus.IN_TRANSIT,
  ShipmentStatus.ARRIVED,
  ShipmentStatus.READY_FOR_PICKUP,
]);

@Injectable()
export class LogisticsService {
  private readonly logger = new Logger('Logistics');

  constructor(
    @InjectModel(Shipment.name) private shipmentModel: Model<ShipmentDocument>,
    @InjectModel(Order.name) private orderModel: Model<Order>,
    @InjectModel(Cart.name) private cartModel: Model<Cart>,
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    @InjectModel(Return.name) private returnModel: Model<Return>,
    private cache: CacheService,
    private notifications: NotificationsService,
  ) {}

  // ───────────────────────── access ─────────────────────────

  /** Pickup-point delivery is offered when enabled; LOGISTICS_ALLOWED_EMAILS limits it to listed accounts. */
  canUse(user?: AuthUser | null): boolean {
    if (!user || !logisticsConfigured()) return false;
    const list = (process.env.LOGISTICS_ALLOWED_EMAILS || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (list.length === 0) return true;
    return !!user.email && list.includes(user.email.toLowerCase());
  }

  private assertCanUse(user: AuthUser) {
    if (!this.canUse(user)) {
      throw new ForbiddenException('Pickup-point delivery is not available for this account');
    }
  }

  async getConfig(user: AuthUser) {
    const enabled = this.canUse(user);
    let cities: string[] = [];
    if (enabled) {
      try {
        cities = await this.cities();
      } catch {
        cities = [];
      }
    }
    return { enabled: enabled && cities.length > 0, mode: enabled ? logisticsMode() : null, cities };
  }

  /** Cities with at least one active pickup point (optionally limited by LOGISTICS_CITIES). */
  async cities(): Promise<string[]> {
    const cacheKey = `logistics:${logisticsMode()}:cities`;
    const cached = await this.cache.get<string[]>(cacheKey);
    if (cached) return cached;
    const res = await this.call('getPudoLocations', {});
    const only = (process.env.LOGISTICS_CITIES || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    const set = new Set<string>();
    for (const p of Array.isArray(res.pudoLocations) ? res.pudoLocations : []) {
      if (p?.status !== 'active' || typeof p.city !== 'string' || !CITY_RE.test(p.city)) continue;
      if (only.length && !only.includes(p.city.toLowerCase())) continue;
      set.add(p.city);
    }
    const cities = [...set].sort((a, b) => a.localeCompare(b));
    await this.cache.set(cacheKey, cities, 600);
    return cities;
  }

  // ───────────────────────── pickup points & quotes ─────────────────────────

  private async normaliseCity(city: string): Promise<string> {
    const c = (city || '').trim();
    const match = CITY_RE.test(c) ? (await this.cities()).find((x) => x.toLowerCase() === c.toLowerCase()) : undefined;
    if (!match) throw new BadRequestException('Pickup points are not available in that city');
    return match;
  }

  async getPickupPoints(user: AuthUser, cityInput: string): Promise<PickupPoint[]> {
    this.assertCanUse(user);
    const city = await this.normaliseCity(cityInput);
    const cacheKey = `logistics:${logisticsMode()}:pudos:${city.toLowerCase()}`;
    const cached = await this.cache.get<PickupPoint[]>(cacheKey);
    if (cached) return cached;

    const res = await this.call('getPudoLocations', { city });
    const str = (v: any, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');
    const points: PickupPoint[] = (Array.isArray(res.pudoLocations) ? res.pudoLocations : [])
      .filter(
        (p: any) =>
          p &&
          typeof p.id === 'string' &&
          ID_RE.test(p.id) &&
          typeof p.name === 'string' &&
          p.status === 'active' &&
          (p.availableCapacity == null || p.availableCapacity > 0),
      )
      .map((p: any) => ({
        id: p.id,
        code: str(p.code, 40),
        name: str(p.name),
        landmark: str(p.landmark, 300),
        address: str(p.address, 300),
        neighbourhood: str(p.neighbourhood, 100),
        openingHours: str(p.openingHours, 100),
        city,
      }))
      .sort((a: PickupPoint, b: PickupPoint) => a.name.localeCompare(b.name));
    await this.cache.set(cacheKey, points, 300);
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
   * The result is remembered for this user so the order charges the fee they were shown.
   */
  async quoteCart(user: AuthUser, cityInput: string, pudoId: string): Promise<CartQuote> {
    this.assertCanUse(user);
    const city = await this.normaliseCity(cityInput);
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
    const cacheKey = `logistics:${logisticsMode()}:quote:${user.id}`;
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
    const groups = new Map<string, { grams: number; count: number }>();
    for (const l of lines as any[]) {
      const vid = l.product.vendorId?.toString();
      if (!vid) throw new BadRequestException(`${l.product.name} has no seller`);
      const kg = l.product.weight > 0 ? l.product.weight : DEFAULT_ITEM_WEIGHT_KG;
      const g = groups.get(vid) || { grams: 0, count: 0 };
      g.grams += Math.round(kg * 1000) * l.quantity;
      g.count += l.quantity;
      groups.set(vid, g);
    }

    const sellers: SellerQuote[] = [];
    for (const [vendorId, g] of groups) {
      const vendor = await this.userModel
        .findById(vendorId)
        .select('firstName lastName vendorProfile.businessName vendorProfile.businessAddress.city')
        .lean();
      const vendorName = this.vendorName(vendor);
      const originCity = (vendor as any)?.vendorProfile?.businessAddress?.city;
      if (!originCity) {
        throw new BadRequestException(
          `${vendorName} has not set a pickup city yet, so pickup-point delivery is unavailable for their items`,
        );
      }
      const weightGrams = Math.max(100, g.grams);
      const q = await this.requestQuote({ vendorId, vendorName, originCity, pudoId, weightGrams, count: g.count });
      sellers.push({ vendorId, vendorName, originCity, weightGrams, itemCount: g.count, ...q });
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
    await this.cache.del(`logistics:${logisticsMode()}:quote:${userId}`);
  }

  private vendorName(vendor: any): string {
    return (
      vendor?.vendorProfile?.businessName ||
      [vendor?.firstName, vendor?.lastName].filter(Boolean).join(' ') ||
      'Seller'
    );
  }

  private async requestQuote(p: {
    vendorId: string;
    vendorName: string;
    originCity: string;
    pudoId: string;
    weightGrams: number;
    count: number;
  }) {
    const res = await this.call('calculateDeliveryQuote', {
      pickupPointId: p.pudoId,
      sellerId: p.vendorId,
      seller: { name: p.vendorName, town: p.originCity },
      parcel: { weightKg: p.weightGrams / 1000, count: p.count },
    });
    const q = res.quote || {};
    if (q.available !== true) {
      const reason = typeof q.reason === 'string' ? q.reason : 'Delivery is unavailable';
      this.logger.warn(`Quote unavailable for seller ${p.vendorId}: ${q.reasonCode || 'UNKNOWN'}`);
      throw new BadRequestException(`${p.vendorName}: ${reason}`);
    }
    const expires = q.expiresAt ? Date.parse(q.expiresAt) : Date.now() + DEFAULT_QUOTE_TTL_MS;
    if (
      typeof q.quoteId !== 'string' ||
      !ID_RE.test(q.quoteId) ||
      !Number.isSafeInteger(q.deliveryFee) ||
      q.deliveryFee < 0 ||
      (q.currency && q.currency !== 'XAF') ||
      !Number.isFinite(expires) ||
      expires <= Date.now()
    ) {
      throw new ServiceUnavailableException('Delivery quote was invalid. Please try again.');
    }
    return {
      quoteId: q.quoteId as string,
      feeXaf: q.deliveryFee as number,
      expiresAt: new Date(expires).toISOString(),
      serviceLevel: typeof q.serviceLevel === 'string' ? q.serviceLevel : undefined,
      estimatedDeliveryDate: typeof res.estimatedDeliveryDate === 'string' ? res.estimatedDeliveryDate : undefined,
    };
  }

  /** Create one shipment record per seller for a new pickup-point order. */
  async attachShipments(order: { _id: any; orderNumber: string; customerId: any }, quote: CartQuote) {
    const docs = quote.sellers.map((s, i) => ({
      orderId: order._id,
      orderNumber: order.orderNumber,
      customerId: order.customerId,
      vendorId: new Types.ObjectId(s.vendorId),
      vendorName: s.vendorName,
      // Globally unique (order numbers repeat across databases, e.g. local tests vs live)
      fulfilmentId: `FUL-${order._id.toString()}-${i + 1}`,
      environment: logisticsMode(),
      originCity: s.originCity,
      pickupPoint: quote.pickupPoint,
      weightGrams: s.weightGrams,
      itemCount: s.itemCount,
      quoteId: s.quoteId,
      quoteExpiresAt: new Date(s.expiresAt),
      serviceLevel: s.serviceLevel,
      estimatedDeliveryDate: s.estimatedDeliveryDate,
      feeXaf: s.feeXaf,
      status: ShipmentStatus.QUOTED,
    }));
    await this.shipmentModel.insertMany(docs);
  }

  // ───────────────────────── booking (admin confirmation) ─────────────────────────

  /** Book every parcel of a confirmed order that is not booked yet. Safe to call again. */
  async bookOrder(orderId: string) {
    const order = await this.loadOrder(orderId);
    if (order.deliveryMethod !== 'pickup') throw new BadRequestException('Not a pickup-point order');
    if ([OrderStatus.CANCELLED, OrderStatus.REFUNDED, OrderStatus.PENDING].includes(order.status)) {
      throw new BadRequestException('Confirm the order before booking delivery');
    }
    const pending = await this.shipmentModel.find({
      orderId: order._id,
      status: { $in: [ShipmentStatus.QUOTED, ShipmentStatus.BOOKING_FAILED] },
    });
    for (const s of pending) await this.bookOne(s, order);
    return this.publicShipments(await this.finishOrderBooking(order._id));
  }

  /**
   * Copy tracking numbers onto the order and move it CONFIRMED → PROCESSING once every parcel is booked.
   * Idempotent: also runs when a booking is completed by a webhook (e.g. after a booking timeout).
   */
  private async finishOrderBooking(orderId: Types.ObjectId) {
    const shipments = await this.shipmentModel.find({ orderId }).lean();
    const booked = shipments.filter((s) => s.trackingNumber);
    if (booked.length) {
      const tracking = booked.map((s) => s.trackingNumber).join(', ');
      await this.orderModel.updateOne({ _id: orderId, trackingNumber: { $ne: tracking } }, { $set: { trackingNumber: tracking } });
      if (booked.length === shipments.length) {
        await this.orderModel.updateOne(
          { _id: orderId, status: OrderStatus.CONFIRMED },
          {
            $set: { status: OrderStatus.PROCESSING },
            $push: {
              statusHistory: {
                status: OrderStatus.PROCESSING,
                timestamp: new Date(),
                note: `Parcel booked with KmerCart Logistics (${tracking})`,
              },
            },
          },
        );
      }
    }
    return shipments;
  }

  private async notifyVendorBooked(row: { vendorId: Types.ObjectId; orderId: Types.ObjectId; orderNumber: string }, tracking: string) {
    await this.notify(
      row.vendorId.toString(),
      NotificationType.ORDER_PLACED,
      'Parcel booked for collection',
      `Order ${row.orderNumber}: pack the parcel and mark it as packed. Tracking ${tracking}.`,
      `/vendor/orders/${row.orderId}`,
    );
  }

  private async bookOne(s: ShipmentDocument, order: any) {
    const book = async () => {
      if (!s.quoteId || !s.quoteExpiresAt || s.quoteExpiresAt.getTime() - Date.now() < 30_000) {
        await this.requote(s);
      }
      const items = (order.items || []).filter((i: any) => i.vendorId?.toString() === s.vendorId.toString());
      const description =
        items.map((i: any) => `${i.quantity}× ${i.name}`).join(', ').slice(0, 200) || 'Marketplace order';
      return callMarketplace('createShipment', {
        orderId: s.orderNumber,
        fulfillmentId: s.fulfilmentId,
        sellerId: s.vendorId.toString(),
        customerReference: s.orderNumber,
        seller: { name: s.vendorName, town: s.originCity },
        pickupPointId: s.pickupPoint.id,
        recipient: { name: order.shippingAddress?.fullName, phone: order.shippingAddress?.phone },
        parcel: { description, weightKg: s.weightGrams / 1000, count: s.itemCount || 1 },
        serviceType: s.serviceLevel,
        quoteReference: s.quoteId,
        paymentReference: `${order.paymentMethod || 'unknown'}:${s.orderNumber}`,
        orderCreatedAt: new Date(order.createdAt).toISOString(),
      });
    };

    let result: Record<string, any> | null = null;
    try {
      try {
        result = await book();
      } catch (err) {
        if (!(err instanceof LogisticsError)) throw err;
        if (err.code === 'TIMEOUT' || err.code === 'NETWORK' || err.httpStatus >= 500) {
          // The booking may have gone through (or still be finishing): look it up a few times before giving up
          for (const wait of [0, 3000, 6000]) {
            if (wait) await new Promise((r) => setTimeout(r, wait));
            const found = await callMarketplace('getShipment', {
              orderId: s.orderNumber,
              fulfillmentId: s.fulfilmentId,
            }).catch(() => null);
            result = found ? found.shipment || found : null;
            if (result?.shipmentId) break;
            result = null;
          }
          if (!result) throw err;
        } else if (err.code === 'ESTIMATE_EXPIRED') {
          s.quoteId = undefined as any;
          result = await book();
        } else {
          throw err;
        }
      }

      const fid = result.fulfillmentId ?? result.fulfilmentId;
      if (
        (fid && fid !== s.fulfilmentId) ||
        typeof result.shipmentId !== 'string' ||
        !ID_RE.test(result.shipmentId) ||
        typeof result.trackingNumber !== 'string' ||
        !ID_RE.test(result.trackingNumber)
      ) {
        throw new LogisticsError('INVALID_BOOKING', 502, 'Invalid booking response');
      }
      const extra: Record<string, any> = {};
      if (typeof result.shipmentCode === 'string') extra.shipmentCode = result.shipmentCode;
      if (typeof result.estimatedDeliveryDate === 'string') extra.estimatedDeliveryDate = result.estimatedDeliveryDate;
      if (result.promisedFrom) extra.promisedFrom = new Date(result.promisedFrom);
      if (result.promisedUntil) extra.promisedUntil = new Date(result.promisedUntil);
      // Claim atomically: a shipment.created webhook may already have recorded this booking.
      const claim = await this.shipmentModel.updateOne(
        { _id: s._id, trackingNumber: null },
        {
          $set: { shipmentId: result.shipmentId, trackingNumber: result.trackingNumber, bookedAt: new Date(), ...extra },
          $unset: { lastError: 1 },
        },
      );
      if (!claim.modifiedCount) {
        const fresh = await this.shipmentModel.findById(s._id).select('shipmentId trackingNumber').lean();
        if (fresh?.shipmentId !== result.shipmentId || fresh?.trackingNumber !== result.trackingNumber) {
          throw new LogisticsError('BOOKING_MISMATCH', 502, 'Booking does not match the stored shipment');
        }
        await this.shipmentModel.updateOne({ _id: s._id }, { $set: extra, $unset: { lastError: 1 } });
      }
      await this.shipmentModel.updateOne(
        { _id: s._id, status: { $in: [ShipmentStatus.QUOTED, ShipmentStatus.BOOKING_FAILED] } },
        { $set: { status: ShipmentStatus.BOOKED } },
      );
      this.logger.log(
        `Booked ${s.fulfilmentId} → ${result.shipmentId} (${result.trackingNumber})${result.duplicate ? ' [duplicate]' : ''}`,
      );
      if (claim.modifiedCount) await this.notifyVendorBooked(s, result.trackingNumber);
    } catch (err: any) {
      const code =
        err instanceof LogisticsError ? err.code : typeof err?.message === 'string' ? err.message : 'ERROR';
      this.logger.warn(`Booking ${s.fulfilmentId} failed: ${code}`);
      await this.shipmentModel.updateOne(
        { _id: s._id, shipmentId: { $exists: false } },
        { $set: { status: ShipmentStatus.BOOKING_FAILED, lastError: String(code).slice(0, 200) } },
      );
    }
  }

  private async requote(s: ShipmentDocument) {
    const q = await this.requestQuote({
      vendorId: s.vendorId.toString(),
      vendorName: s.vendorName,
      originCity: s.originCity,
      pudoId: s.pickupPoint.id,
      weightGrams: s.weightGrams,
      count: s.itemCount || 1,
    });
    if (q.feeXaf !== s.feeXaf) {
      this.logger.warn(`Fee for ${s.fulfilmentId} changed ${s.feeXaf} → ${q.feeXaf}; customer keeps the charged fee`);
    }
    s.quoteId = q.quoteId;
    s.quoteExpiresAt = new Date(q.expiresAt);
    if (q.serviceLevel) s.serviceLevel = q.serviceLevel;
    await s.save();
  }

  // ───────────────────────── seller readiness, cancel, returns ─────────────────────────

  /** Seller has packed the parcel. */
  async markSellerReady(fulfilmentId: string, user: AuthUser, note?: string) {
    const s = await this.shipmentModel.findOne({ fulfilmentId });
    if (!s) throw new NotFoundException('Parcel not found');
    if (user.role !== 'admin' && !(user.role === 'vendor' && s.vendorId.toString() === user.id)) {
      throw new ForbiddenException('Access denied');
    }
    if (!s.shipmentId) throw new BadRequestException('This parcel has not been booked yet');
    if (s.status === ShipmentStatus.SELLER_READY) return this.publicShipments([s.toObject()])[0];
    if (s.status !== ShipmentStatus.BOOKED) throw new BadRequestException('This parcel is already on its way');

    await this.call('confirmSellerReadiness', { shipmentId: s.shipmentId, note: note?.slice(0, 300) });
    await this.shipmentModel.updateOne(
      { _id: s._id, status: ShipmentStatus.BOOKED },
      { $set: { status: ShipmentStatus.SELLER_READY, sellerReadyAt: new Date() } },
    );
    const fresh = await this.shipmentModel.findById(s._id).lean();
    return this.publicShipments([fresh])[0];
  }

  /**
   * Cancel all parcels of an order. Unbooked parcels are cancelled locally.
   * Returns the parcels that could not be cancelled (already collected).
   */
  async cancelOrderShipments(orderId: string, reason?: string): Promise<string[]> {
    const shipments = await this.shipmentModel.find({
      orderId: new Types.ObjectId(orderId),
      status: { $nin: [ShipmentStatus.CANCELLED, ShipmentStatus.DELIVERED] },
    });
    const notCancelled: string[] = [];
    for (const s of shipments) {
      if (!s.shipmentId) {
        await this.shipmentModel.updateOne({ _id: s._id }, { $set: { status: ShipmentStatus.CANCELLED } });
        continue;
      }
      try {
        await callMarketplace('cancelShipment', {
          shipmentId: s.shipmentId,
          reason: (reason || 'Order cancelled').slice(0, 300),
        });
        await this.shipmentModel.updateOne({ _id: s._id }, { $set: { status: ShipmentStatus.CANCELLED } });
      } catch (err: any) {
        const code = err instanceof LogisticsError ? err.code : 'ERROR';
        this.logger.warn(`Cancel ${s.fulfilmentId} failed: ${code}`);
        await this.shipmentModel.updateOne({ _id: s._id }, { $set: { lastError: `CANCEL_${code}` } });
        notCancelled.push(s.trackingNumber || s.fulfilmentId);
      }
    }
    return notCancelled;
  }

  /** Whether any parcel of the order has left the seller (the order can then no longer be cancelled). */
  async orderHasMovingParcel(orderId: string): Promise<boolean> {
    return !!(await this.shipmentModel.exists({
      orderId: new Types.ObjectId(orderId),
      status: { $in: [...MOVING, ShipmentStatus.DELIVERED] },
    }));
  }

  /** A return was approved: book the return leg for that seller's delivered parcel. */
  async createReturnForReturn(ret: { _id: any; orderId: any; vendorId?: any; reason?: string }) {
    if (!logisticsConfigured()) return null;
    const s = await this.shipmentModel.findOne({
      orderId: ret.orderId,
      ...(ret.vendorId ? { vendorId: ret.vendorId } : {}),
      status: ShipmentStatus.DELIVERED,
      returnShipmentId: { $exists: false },
      environment: logisticsMode(),
    });
    if (!s) return null;
    try {
      const res = await callMarketplace('createReturnShipment', {
        shipmentId: s.shipmentId,
        reason: (ret.reason || 'Customer return').slice(0, 300),
      });
      const r = res.returnShipment || res.return || res;
      const returnShipmentId = r.returnShipmentId || r.shipmentId;
      await this.shipmentModel.updateOne(
        { _id: s._id },
        {
          $set: {
            returnId: ret._id,
            returnShipmentId,
            returnTrackingNumber: r.trackingNumber,
            returnStatus: 'created',
          },
        },
      );
      return { returnShipmentId, trackingNumber: r.trackingNumber };
    } catch (err: any) {
      const code = err instanceof LogisticsError ? err.code : 'ERROR';
      this.logger.warn(`Return shipment for ${s.fulfilmentId} failed: ${code}`);
      await this.shipmentModel.updateOne({ _id: s._id }, { $set: { lastError: `RETURN_${code}` } });
      return null;
    }
  }

  // ───────────────────────── webhooks ─────────────────────────

  /** Apply one verified webhook. Throws 503 so the sender retries when we can't apply it yet. */
  async acceptEvent(e: MarketplaceEvent) {
    if (typeof e?.eventId !== 'string' || !ID_RE.test(e.eventId) || typeof e.eventType !== 'string') {
      throw new BadRequestException('Invalid event');
    }
    if ((e.sandbox === true) !== (logisticsMode() === 'sandbox')) {
      this.logger.warn(`Ignoring ${e.eventId}: environment does not match ${logisticsMode()}`);
      return { ignored: 'environment' };
    }
    const fid = e.fulfilmentId || e.fulfillmentId;
    const or: any[] = [];
    if (fid) or.push({ fulfilmentId: fid });
    if (e.shipmentId) or.push({ shipmentId: e.shipmentId }, { returnShipmentId: e.shipmentId });
    if (e.returnShipmentId) or.push({ returnShipmentId: e.returnShipmentId });
    const row = or.length ? await this.shipmentModel.findOne({ $or: or }) : null;
    if (!row) throw new ServiceUnavailableException(); // not booked on our side yet: retry later
    if (
      e.eventType.startsWith('shipment.') &&
      row.trackingNumber &&
      e.trackingNumber &&
      e.trackingNumber !== row.trackingNumber
    ) {
      this.logger.error(`Tracking mismatch on ${e.eventId}`);
      throw new ServiceUnavailableException();
    }

    const occurredAt = e.occurredAt && Number.isFinite(Date.parse(e.occurredAt)) ? new Date(e.occurredAt) : new Date();
    const seq = Number.isSafeInteger(e.sequence) ? (e.sequence as number) : undefined;
    const pushed = await this.shipmentModel.updateOne(
      { _id: row._id, 'events.eventId': { $ne: e.eventId } },
      {
        $push: {
          events: {
            eventId: e.eventId,
            sequence: seq,
            type: e.eventType,
            status: typeof e.status === 'string' ? e.status.slice(0, 60) : undefined,
            occurredAt,
            receivedAt: new Date(),
          },
        },
        $set: { lastEventAt: new Date() },
      },
    );
    if (pushed.modifiedCount === 0) return { ignored: 'duplicate' };

    // Return leg
    if (RETURN_EVENTS.has(e.eventType)) {
      const returnStatus = e.eventType.slice('return.'.length);
      await this.shipmentModel.updateOne({ _id: row._id }, { $set: { returnStatus } });
      const next =
        returnStatus === 'in_transit' ? ReturnStatus.SHIPPED : returnStatus === 'completed' ? ReturnStatus.RECEIVED : null;
      if (row.returnId && next) {
        const allowedFrom =
          next === ReturnStatus.SHIPPED ? [ReturnStatus.APPROVED] : [ReturnStatus.APPROVED, ReturnStatus.SHIPPED];
        await this.returnModel.updateOne(
          { _id: row.returnId, status: { $in: allowedFrom } },
          {
            $set: { status: next },
            $push: { statusHistory: { status: next, timestamp: new Date(), note: `KmerCart Logistics: ${e.eventType}` } },
          },
        );
      }
      return { accepted: true };
    }

    // Outbound parcel. If our booking call timed out, the first webhook completes the booking.
    let adopted = false;
    if (
      e.eventType.startsWith('shipment.') &&
      !row.trackingNumber &&
      typeof e.shipmentId === 'string' &&
      ID_RE.test(e.shipmentId) &&
      typeof e.trackingNumber === 'string' &&
      ID_RE.test(e.trackingNumber)
    ) {
      const claim = await this.shipmentModel.updateOne(
        { _id: row._id, trackingNumber: null },
        {
          $set: {
            shipmentId: e.shipmentId,
            trackingNumber: e.trackingNumber,
            ...(typeof e.shipmentCode === 'string' ? { shipmentCode: e.shipmentCode } : {}),
            bookedAt: new Date(),
          },
          $unset: { lastError: 1 },
        },
      );
      adopted = claim.modifiedCount === 1;
      if (adopted) {
        await this.shipmentModel.updateOne(
          { _id: row._id, status: { $in: [ShipmentStatus.QUOTED, ShipmentStatus.BOOKING_FAILED] } },
          { $set: { status: ShipmentStatus.BOOKED } },
        );
        this.logger.log(`Booking ${row.fulfilmentId} completed by webhook ${e.eventId}`);
        await this.notifyVendorBooked(row, e.trackingNumber);
      }
    }

    // Only move forward (events can arrive out of order)
    const status = EVENT_STATUS[e.eventType];
    if (!status) {
      if (adopted) await this.finishOrderBooking(row.orderId);
      return { accepted: true, note: 'unknown event type recorded' };
    }
    const filter: any = { _id: row._id };
    if (seq !== undefined) filter.sequence = { $lt: seq };
    const set: any = { status };
    if (seq !== undefined) set.sequence = seq;
    if (!row.shipmentId && e.shipmentId) set.shipmentId = e.shipmentId;
    if (!row.trackingNumber && e.trackingNumber) set.trackingNumber = e.trackingNumber;
    if (!row.shipmentCode && e.shipmentCode) set.shipmentCode = e.shipmentCode;
    if (status === ShipmentStatus.SELLER_READY && !row.sellerReadyAt) set.sellerReadyAt = occurredAt;
    const update: any = { $set: set };
    if (status === ShipmentStatus.READY_FOR_PICKUP) {
      // A reissued code arrives as a newer ready_for_pickup event and replaces the old one.
      const code = typeof e.collectionCode === 'string' ? e.collectionCode.trim() : '';
      const expires = e.collectionCodeExpiresAt ? Date.parse(e.collectionCodeExpiresAt) : NaN;
      if (COLLECTION_CODE_RE.test(code)) {
        set.collectionCode = code;
        if (Number.isFinite(expires)) set.collectionCodeExpiresAt = new Date(expires);
        else update.$unset = { collectionCodeExpiresAt: 1 };
      } else {
        if (e.collectionCode !== undefined) this.logger.warn(`Invalid collection code format on ${e.eventId}`);
        update.$unset = { collectionCode: 1, collectionCodeExpiresAt: 1 };
      }
    } else if (CODE_FINISHED.has(status)) {
      update.$unset = { collectionCode: 1, collectionCodeExpiresAt: 1 };
    }
    if (row.lastError) update.$unset = { ...(update.$unset || {}), lastError: 1 };
    const moved = await this.shipmentModel.updateOne(filter, update);
    // Heals orders whose booking call timed out but whose parcel is booked (tracking + PROCESSING)
    if (adopted || moved.modifiedCount) {
      await this.finishOrderBooking(row.orderId).catch((err) =>
        this.logger.error(`Finishing booking after ${e.eventId} failed: ${err?.message}`),
      );
    }
    if (moved.modifiedCount) {
      await this.applyToOrder(row, status).catch((err) =>
        this.logger.error(`Order update after ${e.eventId} failed: ${err?.message}`),
      );
    }
    return { accepted: true };
  }

  private async applyToOrder(row: ShipmentDocument, status: ShipmentStatus) {
    const orderId = row.orderId;
    const order = await this.orderModel.findById(orderId).select('orderNumber customerId status').lean();
    if (!order) return;
    const link = `/orders/${orderId}`;
    const customerId = order.customerId.toString();
    const pudo = row.pickupPoint;
    const history = (s: OrderStatus, note: string) => ({ status: s, timestamp: new Date(), note });

    if (MOVING.has(status)) {
      const r = await this.orderModel.updateOne(
        { _id: orderId, status: { $in: [OrderStatus.CONFIRMED, OrderStatus.PROCESSING] } },
        {
          $set: { status: OrderStatus.SHIPPED },
          $push: { statusHistory: history(OrderStatus.SHIPPED, 'Parcel collected by KmerCart Logistics') },
        },
      );
      if (r.modifiedCount) {
        await this.notify(customerId, NotificationType.ORDER_SHIPPED, 'Your order is on its way',
          `Order ${order.orderNumber} was collected from the seller.`, link);
      }
    }
    if (status === ShipmentStatus.READY_FOR_PICKUP) {
      await this.notify(customerId, NotificationType.ORDER_SHIPPED, 'Ready for pickup',
        `A parcel from order ${order.orderNumber} is ready at ${pudo.name}${pudo.address ? `, ${pudo.address}` : ''}. Tracking ${row.trackingNumber}. Show the collection code from your order page at the counter.`,
        link);
    }
    if (status === ShipmentStatus.DELIVERED) {
      const open = await this.shipmentModel.countDocuments({
        orderId,
        status: { $nin: [ShipmentStatus.DELIVERED, ShipmentStatus.CANCELLED] },
      });
      if (open > 0) return;
      const r = await this.orderModel.updateOne(
        { _id: orderId, status: { $nin: [OrderStatus.DELIVERED, OrderStatus.CANCELLED, OrderStatus.REFUNDED] } },
        {
          $set: { status: OrderStatus.DELIVERED, deliveredAt: new Date() },
          $push: { statusHistory: history(OrderStatus.DELIVERED, 'Collected by the customer at the pickup point') },
        },
      );
      if (r.modifiedCount) {
        await this.notify(customerId, NotificationType.ORDER_DELIVERED, 'Order delivered',
          `Order ${order.orderNumber} has been collected. You can now review your items.`, link);
      }
    }
    if (status === ShipmentStatus.FAILED) {
      await this.orderModel.updateOne(
        { _id: orderId },
        { $push: { statusHistory: history(order.status as OrderStatus, `Delivery problem reported by KmerCart Logistics (${row.trackingNumber})`) } },
      );
      await this.notify(customerId, NotificationType.ORDER_SHIPPED, 'Delivery problem',
        `There is a problem with a parcel from order ${order.orderNumber}. Our team will contact you.`, link);
    }
    if (status === ShipmentStatus.CANCELLED) {
      await this.orderModel.updateOne(
        { _id: orderId },
        { $push: { statusHistory: history(order.status as OrderStatus, `Parcel ${row.trackingNumber || row.fulfilmentId} cancelled by KmerCart Logistics`) } },
      );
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
    // The collection code is for the customer only: never sellers or admins.
    const query = this.shipmentModel.find(filter).sort({ fulfilmentId: 1 });
    if (isOwner) query.select('+collectionCode');
    const shipments = await query.lean();
    const result: any[] = this.publicShipments(shipments, isOwner);

    if (live && logisticsConfigured()) {
      await Promise.all(
        result.map(async (s) => {
          if (!s.shipmentId || s.environment !== logisticsMode()) return;
          try {
            const t = await callMarketplace('getShipmentTracking', { shipmentId: s.shipmentId });
            s.live = {
              status: typeof t.shipment?.status === 'string' ? t.shipment.status : undefined,
              estimatedDeliveryDate:
                typeof t.shipment?.estimatedDeliveryDate === 'string' ? t.shipment.estimatedDeliveryDate : undefined,
              timeline: (Array.isArray(t.timeline) ? t.timeline : []).slice(0, 50).map((ev: any) => ({
                sequence: ev?.sequence,
                eventType: ev?.eventType,
                status: ev?.status,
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
      deliveryMethod: order.deliveryMethod || 'address',
      mode: logisticsMode(),
      canBook:
        user.role === 'admin' &&
        result.some((s) => s.status === 'quoted' || s.status === 'booking_failed') &&
        ![OrderStatus.PENDING, OrderStatus.CANCELLED, OrderStatus.REFUNDED].includes(order.status),
      shipments: result,
    };
  }

  private publicShipments(shipments: any[], includeCollectionCode = false) {
    const now = Date.now();
    return shipments.map((s) => ({
      fulfilmentId: s.fulfilmentId,
      vendorId: s.vendorId?.toString(),
      vendorName: s.vendorName,
      environment: s.environment,
      pickupPoint: s.pickupPoint,
      originCity: s.originCity,
      weightGrams: s.weightGrams,
      feeXaf: s.feeXaf,
      serviceLevel: s.serviceLevel,
      shipmentId: s.shipmentId,
      shipmentCode: s.shipmentCode,
      trackingNumber: s.trackingNumber,
      estimatedDeliveryDate: s.estimatedDeliveryDate,
      status: s.status,
      sequence: s.sequence,
      events: (s.events || []).map((e: any) => ({
        sequence: e.sequence,
        type: e.type,
        occurredAt: e.occurredAt,
        receivedAt: e.receivedAt,
      })),
      bookedAt: s.bookedAt,
      sellerReadyAt: s.sellerReadyAt,
      lastEventAt: s.lastEventAt,
      lastError: s.lastError,
      returnTrackingNumber: s.returnTrackingNumber,
      returnStatus: s.returnStatus,
      ...(includeCollectionCode &&
      s.status === ShipmentStatus.READY_FOR_PICKUP &&
      s.collectionCode &&
      !(s.collectionCodeExpiresAt && new Date(s.collectionCodeExpiresAt).getTime() <= now)
        ? { collectionCode: s.collectionCode, collectionCodeExpiresAt: s.collectionCodeExpiresAt }
        : {}),
    }));
  }

  private async loadOrder(orderId: string) {
    if (!Types.ObjectId.isValid(orderId)) throw new NotFoundException('Order not found');
    const order = await this.orderModel.findById(orderId).lean();
    if (!order) throw new NotFoundException('Order not found');
    return order as any;
  }

  /** Call the API and turn its errors into user-safe HTTP errors. */
  private async call(op: string, payload: Record<string, any>) {
    try {
      return await callMarketplace(op, payload);
    } catch (err) {
      if (!(err instanceof LogisticsError)) throw err;
      this.logger.warn(`Logistics ${op} failed: ${err.code} (${err.httpStatus})`);
      const msg: Record<string, string> = {
        TOWN_NOT_SERVED: 'KmerCart Logistics does not serve that city yet.',
        PUDO_NOT_FOUND: 'Pickup point not found.',
        PUDO_FULL: 'That pickup point is full. Please choose another.',
        SHIPMENT_NOT_CANCELLABLE: 'The parcel has already been collected and can no longer be cancelled.',
        RETURN_NOT_ALLOWED: 'A return cannot be created for this parcel.',
        VALIDATION: 'Delivery details were not accepted.',
      };
      if (msg[err.code]) throw new BadRequestException(msg[err.code]);
      throw new ServiceUnavailableException('Delivery service is unavailable. Please try again shortly.');
    }
  }
}
