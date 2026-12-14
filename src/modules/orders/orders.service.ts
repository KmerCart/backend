import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Order, OrderStatus, PaymentStatus } from './schemas/order.schema';
import { Cart } from '../cart/schemas/cart.schema';
import { Product } from '../products/schemas/product.schema';
import { User, UserDocument } from '../users/schemas/user.schema';
import { CreateOrderDto } from './dto/create-order.dto';
import { EmailService } from '../../common/email/email.service';
import { SettingsService } from '../settings/settings.service';
import { CouponsService, CouponEvaluation } from '../coupons/coupons.service';
import { LogisticsService, CartQuote } from '../logistics/logistics.service';

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    @InjectModel(Order.name) private orderModel: Model<Order>,
    @InjectModel(Cart.name) private cartModel: Model<Cart>,
    @InjectModel(Product.name) private productModel: Model<Product>,
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    private emailService: EmailService,
    private settingsService: SettingsService,
    private couponsService: CouponsService,
    private logisticsService: LogisticsService,
  ) {}

  /**
   * Generate unique order number
   */
  private async generateOrderNumber(): Promise<string> {
    const date = new Date();
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');

    const count = await this.orderModel.countDocuments();
    const orderNum = String(count + 1).padStart(6, '0');

    return `ORD${year}${month}${day}${orderNum}`;
  }

  /**
   * Reserve stock atomically for a product
   */
  private async reserveStock(
    productId: Types.ObjectId,
    quantity: number,
  ): Promise<Product | null> {
    const result = await this.productModel.findOneAndUpdate(
      {
        _id: productId,
        stock: { $gte: quantity },
        isActive: true,
      },
      {
        $inc: { stock: -quantity },
      },
      { new: true },
    );

    return result;
  }

  /**
   * Release reserved stock (rollback on failure)
   */
  private async releaseStock(
    productId: Types.ObjectId,
    quantity: number,
  ): Promise<void> {
    await this.productModel.updateOne(
      { _id: productId },
      { $inc: { stock: quantity } },
    );
  }

  /**
   * Create order from cart with atomic stock reservation
   */
  async createOrder(userId: string, createOrderDto: CreateOrderDto, user?: { id: string; email?: string; role: string }) {
    // Get user's cart
    const cart = await this.cartModel
      .findOne({ userId: new Types.ObjectId(userId) })
      .populate('items.productId')
      .exec();

    if (!cart || cart.items.length === 0) {
      throw new BadRequestException('Cart is empty');
    }

    // Prepare order items and track reserved stock for rollback
    const orderItems = [];
    const reservedItems: { productId: Types.ObjectId; quantity: number }[] = [];
    const couponLines: { productId: string; categoryId?: string; total: number }[] = [];
    let subtotal = 0;
    let appliedCoupon: CouponEvaluation | null = null;
    let couponReserved = false;

    // Pickup-point delivery: price each seller's parcel before touching stock
    let pickupQuote: CartQuote | null = null;
    if (createOrderDto.pickupPointId) {
      pickupQuote = await this.logisticsService.quoteCart(
        user ?? { id: userId, role: 'customer' },
        createOrderDto.pickupCity || 'Douala',
        createOrderDto.pickupPointId,
      );
    }

    try {
      // Reserve stock atomically for each item
      for (const cartItem of cart.items) {
        const product = cartItem.productId as any;

        if (!product || !product.isActive) {
          throw new BadRequestException(
            `Product ${product?.name || 'unknown'} is no longer available`,
          );
        }

        // Attempt atomic stock reservation
        const reservedProduct = await this.reserveStock(
          product._id,
          cartItem.quantity,
        );

        if (!reservedProduct) {
          const currentProduct = await this.productModel.findById(product._id);
          const availableStock = currentProduct?.stock || 0;
          throw new BadRequestException(
            `Insufficient stock for ${product.name}. Only ${availableStock} available`,
          );
        }

        reservedItems.push({
          productId: product._id,
          quantity: cartItem.quantity,
        });

        // Charge the product's current price, not the price saved when it was added to the cart
        const unitPrice = reservedProduct.price;
        const itemTotal = cartItem.quantity * unitPrice;
        subtotal += itemTotal;
        couponLines.push({
          productId: product._id.toString(),
          categoryId: reservedProduct.categoryId?.toString(),
          total: itemTotal,
        });

        orderItems.push({
          productId: product._id,
          vendorId: product.vendorId,
          name: product.name,
          image: product.mainImage || product.images[0],
          quantity: cartItem.quantity,
          price: unitPrice,
          discount: product.discount || 0,
          total: itemTotal,
        });
      }

      // Discount comes only from a server-validated coupon, never from the client
      let discount = 0;
      if (createOrderDto.couponCode?.trim()) {
        appliedCoupon = await this.couponsService.evaluate(
          createOrderDto.couponCode,
          userId,
          couponLines,
        );
        couponReserved = await this.couponsService.reserveUsage(appliedCoupon.couponId);
        if (!couponReserved) {
          throw new BadRequestException('Coupon usage limit reached');
        }
        discount = appliedCoupon.discount;
      }

      // Calculate totals (tax on the discounted amount)
      const taxRate = 0.08;
      const tax = (subtotal - discount) * taxRate;
      // Home delivery is free; pickup-point delivery costs the server-side logistics quote.
      // Never trust a client-supplied shipping cost.
      const shippingCost = pickupQuote ? pickupQuote.totalFee : 0;
      const total = subtotal - discount + tax + shippingCost;

      // Generate order number
      const orderNumber = await this.generateOrderNumber();
      const { code: currency } = await this.settingsService.getCurrency();

      // Create order
      const order = await this.orderModel.create({
        orderNumber,
        customerId: new Types.ObjectId(userId),
        items: orderItems,
        subtotal,
        tax,
        taxRate,
        shippingCost,
        discount,
        couponCode: appliedCoupon?.code,
        total,
        currency,
        status: OrderStatus.PENDING,
        paymentStatus: PaymentStatus.PENDING,
        paymentMethod: createOrderDto.paymentMethod,
        shippingAddress: createOrderDto.shippingAddress,
        billingAddress:
          createOrderDto.billingAddress || createOrderDto.shippingAddress,
        notes: createOrderDto.notes,
        deliveryMethod: pickupQuote ? 'pickup' : 'address',
        pickupPoint: pickupQuote?.pickupPoint,
        statusHistory: [
          {
            status: OrderStatus.PENDING,
            timestamp: new Date(),
            note: 'Order placed',
          },
        ],
      });

      if (pickupQuote) {
        await this.logisticsService.attachShipments(order, pickupQuote);
        await this.logisticsService.forgetQuote(userId);
      }

      // Update total sales for all products
      for (const item of orderItems) {
        await this.productModel.updateOne(
          { _id: item.productId },
          { $inc: { totalSales: item.quantity } },
        );
      }

      // Clear cart
      await this.cartModel.updateOne(
        { userId: new Types.ObjectId(userId) },
        { items: [] },
      );

      // ── Send email notifications (non-blocking) ──

      // Get customer info
      const customer = await this.userModel.findById(userId).lean();
      if (customer) {
        this.emailService.sendOrderConfirmation(customer.email, {
          firstName: customer.firstName,
          orderNumber,
          orderDate: order.createdAt || new Date(),
          items: orderItems.map((i) => ({
            name: i.name,
            quantity: i.quantity,
            price: i.price,
            total: i.total,
            image: i.image,
          })),
          subtotal,
          tax,
          shippingCost,
          discount,
          total,
          shippingAddress: createOrderDto.shippingAddress,
          paymentMethod: createOrderDto.paymentMethod,
        });
      }

      // Notify each unique vendor
      const vendorIds = [...new Set(orderItems.map((i) => i.vendorId.toString()))];
      for (const vid of vendorIds) {
        const vendor = await this.userModel.findById(vid).lean();
        if (!vendor) continue;

        const vendorItems = orderItems.filter(
          (i) => i.vendorId.toString() === vid,
        );
        const vendorTotal = vendorItems.reduce((s, i) => s + i.total, 0);

        this.emailService.sendVendorNewOrder(vendor.email, {
          vendorName: vendor.vendorProfile?.businessName || vendor.firstName,
          orderNumber,
          customerName: customer
            ? `${customer.firstName} ${customer.lastName}`
            : 'Customer',
          items: vendorItems.map((i) => ({
            name: i.name,
            quantity: i.quantity,
            price: i.price,
            total: i.total,
            image: i.image,
          })),
          vendorTotal,
          orderDate: order.createdAt || new Date(),
        });
      }

      return this.orderModel
        .findById(order._id)
        .populate('customerId', 'firstName lastName email')
        .populate('items.productId', 'name slug mainImage')
        .populate('items.vendorId', 'businessName')
        .exec();
    } catch (error) {
      // Rollback: Release all reserved stock
      for (const reserved of reservedItems) {
        await this.releaseStock(reserved.productId, reserved.quantity);
      }
      if (couponReserved && appliedCoupon) {
        await this.couponsService.releaseUsage(appliedCoupon.code);
      }
      throw error;
    }
  }

  /**
   * Get customer orders
   */
  async getCustomerOrders(
    userId: string,
    page: number = 1,
    limit: number = 10,
    status?: OrderStatus,
  ) {
    const filter: any = { customerId: new Types.ObjectId(userId) };
    if (status) {
      filter.status = status;
    }

    const skip = (page - 1) * limit;

    const [orders, total] = await Promise.all([
      this.orderModel
        .find(filter)
        .populate('items.vendorId', 'businessName')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean()
        .exec(),
      this.orderModel.countDocuments(filter),
    ]);

    return {
      orders,
      pagination: {
        total,
        page,
        limit,
        pages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Get vendor orders
   */
  async getVendorOrders(
    vendorId: string,
    page: number = 1,
    limit: number = 10,
    status?: OrderStatus,
  ) {
    const filter: any = {
      'items.vendorId': new Types.ObjectId(vendorId),
    };

    if (status) {
      filter.status = status;
    }

    const skip = (page - 1) * limit;

    const [orders, total] = await Promise.all([
      this.orderModel
        .find(filter)
        .populate('customerId', 'firstName lastName email phone')
        .populate('items.productId', 'name slug mainImage')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean()
        .exec(),
      this.orderModel.countDocuments(filter),
    ]);

    const filteredOrders = orders.map((order: any) => ({
      ...order,
      items: order.items.filter(
        (item: any) => item.vendorId.toString() === vendorId,
      ),
    }));

    return {
      orders: filteredOrders,
      pagination: {
        total,
        page,
        limit,
        pages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Get single order
   */
  async getOrder(orderId: string, userId: string, role: string) {
    const order = await this.orderModel
      .findById(orderId)
      .populate('customerId', 'firstName lastName email phone')
      .populate('items.productId', 'name slug mainImage')
      .populate('items.vendorId', 'businessName')
      .exec();

    if (!order) {
      throw new NotFoundException('Order not found');
    }

    if (role === 'admin') {
      return order;
    }

    // customerId is populated above, so compare its _id (toString() on the populated doc isn't the id)
    const customerId = (order.customerId as any)?._id ?? order.customerId;
    if (role === 'customer' && customerId?.toString() !== userId) {
      throw new ForbiddenException('Access denied');
    }

    if (role === 'vendor') {
      const hasVendorProduct = order.items.some(
        (item: any) => item.vendorId._id?.toString() === userId || item.vendorId?.toString() === userId,
      );
      if (!hasVendorProduct) {
        throw new ForbiddenException('Access denied');
      }
    }

    return order;
  }

  /**
   * Update order status (vendor or admin)
   */
  async updateOrderStatus(
    orderId: string,
    userId: string,
    role: string,
    status: OrderStatus,
    note?: string,
    trackingNumber?: string,
  ) {
    const order = await this.orderModel.findById(orderId);

    if (!order) {
      throw new NotFoundException('Order not found');
    }

    if (role !== 'admin') {
      const hasVendorProduct = order.items.some(
        (item: any) => item.vendorId?.toString() === userId,
      );
      if (!hasVendorProduct) {
        throw new ForbiddenException('Access denied');
      }
    }

    const previousStatus = order.status;
    const isPickup = order.deliveryMethod === 'pickup';
    if (isPickup && status !== previousStatus) {
      // Delivery progress on pickup-point orders comes from KmerCart Logistics
      if (role !== 'admin' && [OrderStatus.SHIPPED, OrderStatus.DELIVERED].includes(status)) {
        throw new ForbiddenException(
          'Delivery status for pickup-point orders is updated by KmerCart Logistics',
        );
      }
      if (
        status === OrderStatus.CANCELLED &&
        (await this.logisticsService.orderHasMovingParcel(orderId))
      ) {
        throw new BadRequestException(
          'A parcel of this order has already been collected; it can no longer be cancelled',
        );
      }
    }

    order.status = status;
    if (trackingNumber !== undefined && trackingNumber !== '') {
      order.trackingNumber = trackingNumber;
    }
    order.statusHistory.push({
      status,
      timestamp: new Date(),
      note: note || `Status updated to ${status}`,
    } as any);

    if (status === OrderStatus.DELIVERED) {
      order.deliveredAt = new Date();
    }

    await order.save();

    if (
      status === OrderStatus.CANCELLED &&
      previousStatus !== OrderStatus.CANCELLED &&
      order.couponCode
    ) {
      await this.couponsService.releaseUsage(order.couponCode);
    }

    if (isPickup && status !== previousStatus) {
      if (status === OrderStatus.CANCELLED) {
        const stuck = await this.logisticsService.cancelOrderShipments(orderId, note);
        if (stuck.length) {
          this.logger.warn(`Order ${order.orderNumber}: parcels not cancelled: ${stuck.join(', ')}`);
        }
      } else if (role === 'admin' && status === OrderStatus.CONFIRMED) {
        // Admin confirmation books the parcels with KmerCart Logistics.
        // Failures are kept on the shipment (booking_failed) and can be retried from the admin page.
        await this.logisticsService.bookOrder(orderId).catch((err) =>
          this.logger.warn(`Booking for ${order.orderNumber} failed: ${err?.message}`),
        );
      }
    }

    // ── Email: notify customer of status change (respect email preferences) ──
    const customer = await this.userModel
      .findById(order.customerId)
      .select('email firstName emailOrderUpdates')
      .lean();

    if (customer && customer.emailOrderUpdates !== false) {
      this.emailService.sendOrderStatusUpdate(customer.email, {
        firstName: customer.firstName,
        orderNumber: order.orderNumber,
        status: status.toUpperCase(),
        note,
        trackingNumber: order.trackingNumber,
      });
    }

    return this.getOrder(orderId, userId, role);
  }

  /**
   * Cancel order (customer only, before processing)
   */
  async cancelOrder(orderId: string, userId: string, reason?: string) {
    const order = await this.orderModel.findById(orderId);

    if (!order) {
      throw new NotFoundException('Order not found');
    }

    if (order.customerId.toString() !== userId) {
      throw new ForbiddenException('Access denied');
    }

    if (
      order.status !== OrderStatus.PENDING &&
      order.status !== OrderStatus.CONFIRMED
    ) {
      throw new BadRequestException(
        'Order cannot be cancelled at this stage',
      );
    }

    const isPickup = order.deliveryMethod === 'pickup';
    if (isPickup && (await this.logisticsService.orderHasMovingParcel(orderId))) {
      throw new BadRequestException('Order cannot be cancelled at this stage');
    }

    // Restore stock
    for (const item of order.items) {
      await this.productModel.updateOne(
        { _id: item.productId },
        { $inc: { stock: item.quantity, totalSales: -item.quantity } },
      );
    }

    order.status = OrderStatus.CANCELLED;
    order.statusHistory.push({
      status: OrderStatus.CANCELLED,
      timestamp: new Date(),
      note: reason || 'Cancelled by customer',
    } as any);

    await order.save();

    // Give the coupon use back
    if (order.couponCode) {
      await this.couponsService.releaseUsage(order.couponCode);
    }

    if (isPickup) {
      await this.logisticsService.cancelOrderShipments(orderId, reason || 'Cancelled by customer');
    }

    // ── Email: notify customer of cancellation ──
    const customer = await this.userModel.findById(userId).lean();
    if (customer) {
      this.emailService.sendOrderCancelled(customer.email, {
        firstName: customer.firstName,
        orderNumber: order.orderNumber,
        reason,
        total: order.total,
      });
    }

    // ── Email: notify vendors of cancellation ──
    const vendorIds = [
      ...new Set(order.items.map((i: any) => i.vendorId.toString())),
    ];
    for (const vid of vendorIds) {
      const vendor = await this.userModel.findById(vid).lean();
      if (vendor) {
        this.emailService.sendOrderStatusUpdate(vendor.email, {
          firstName: vendor.vendorProfile?.businessName || vendor.firstName,
          orderNumber: order.orderNumber,
          status: 'CANCELLED',
          note: reason || 'Cancelled by customer',
        });
      }
    }

    return order;
  }

  /**
   * Get order statistics for vendor
   */
  async getVendorOrderStats(vendorId: string) {
    const orders = await this.orderModel
      .find({ 'items.vendorId': new Types.ObjectId(vendorId) })
      .lean()
      .exec();

    let totalRevenue = 0;
    let pending = 0;
    let processing = 0;
    let shipped = 0;
    let delivered = 0;

    for (const order of orders) {
      const vendorItems = (order.items as any[]).filter(
        (item) => item.vendorId.toString() === vendorId,
      );
      const vendorRevenue = vendorItems.reduce(
        (sum, item) => sum + item.total,
        0,
      );
      totalRevenue += vendorRevenue;

      if (order.status === OrderStatus.PENDING) pending++;
      else if (order.status === OrderStatus.PROCESSING) processing++;
      else if (order.status === OrderStatus.SHIPPED) shipped++;
      else if (order.status === OrderStatus.DELIVERED) delivered++;
    }

    return {
      totalOrders: orders.length,
      totalRevenue,
      pending,
      processing,
      shipped,
      delivered,
    };
  }
}
