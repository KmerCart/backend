import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Coupon, CouponDocument, CouponType } from './schemas/coupon.schema';
import { CreateCouponDto, UpdateCouponDto, ApplyCouponDto } from './dto/coupon.dto';
import { SettingsService } from '../settings/settings.service';
import { Cart } from '../cart/schemas/cart.schema';
import { Order, OrderStatus } from '../orders/schemas/order.schema';

/** One priced line of a cart or order, as computed by the server */
export interface CouponLine {
  productId: string;
  categoryId?: string;
  total: number;
}

export interface CouponEvaluation {
  couponId: Types.ObjectId;
  code: string;
  discount: number;
  freeShipping: boolean;
  coupon: { code: string; type: CouponType; value: number; description: string };
}

@Injectable()
export class CouponsService {
  constructor(
    @InjectModel(Coupon.name) private couponModel: Model<CouponDocument>,
    @InjectModel(Cart.name) private cartModel: Model<Cart>,
    @InjectModel(Order.name) private orderModel: Model<Order>,
    private settingsService: SettingsService,
  ) {}

  async create(dto: CreateCouponDto, vendorId?: string): Promise<CouponDocument> {
    const existing = await this.couponModel.findOne({ code: dto.code.toUpperCase() });
    if (existing) {
      throw new ConflictException('Coupon code already exists');
    }

    if (new Date(dto.endDate) <= new Date(dto.startDate)) {
      throw new BadRequestException('End date must be after start date');
    }

    if (dto.type === CouponType.PERCENTAGE && dto.value > 100) {
      throw new BadRequestException('Percentage discount cannot exceed 100%');
    }

    return this.couponModel.create({
      ...dto,
      code: dto.code.toUpperCase(),
      vendorId: vendorId ? new Types.ObjectId(vendorId) : undefined,
    });
  }

  async findAll(query: { page?: number; limit?: number; active?: boolean }) {
    const { page = 1, limit = 20, active } = query;
    const filter: any = {};
    if (active !== undefined) filter.isActive = active;

    const skip = (page - 1) * limit;
    const [coupons, total] = await Promise.all([
      this.couponModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      this.couponModel.countDocuments(filter),
    ]);

    return {
      coupons,
      pagination: { total, page, limit, pages: Math.ceil(total / limit) },
    };
  }

  async findById(id: string): Promise<CouponDocument> {
    const coupon = await this.couponModel.findById(id);
    if (!coupon) throw new NotFoundException('Coupon not found');
    return coupon;
  }

  async update(id: string, dto: UpdateCouponDto): Promise<CouponDocument> {
    const coupon = await this.couponModel.findByIdAndUpdate(id, dto, { new: true });
    if (!coupon) throw new NotFoundException('Coupon not found');
    return coupon;
  }

  async remove(id: string): Promise<{ message: string }> {
    const coupon = await this.couponModel.findByIdAndDelete(id);
    if (!coupon) throw new NotFoundException('Coupon not found');
    return { message: 'Coupon deleted successfully' };
  }

  /**
   * Checkout preview: prices the coupon against the user's current cart.
   * Client-sent totals are ignored.
   */
  async validate(dto: ApplyCouponDto, userId: string) {
    const cart = await this.cartModel
      .findOne({ userId: new Types.ObjectId(userId) })
      .populate('items.productId', 'price categoryId isActive')
      .lean()
      .exec();

    const lines: CouponLine[] = (cart?.items || [])
      .filter((i: any) => i.productId && i.productId.isActive)
      .map((i: any) => ({
        productId: i.productId._id.toString(),
        categoryId: i.productId.categoryId?.toString(),
        total: i.productId.price * i.quantity,
      }));

    if (lines.length === 0) {
      throw new BadRequestException('Your cart is empty');
    }

    const result = await this.evaluate(dto.code, userId, lines);
    return {
      valid: true,
      coupon: result.coupon,
      discount: result.discount,
      freeShipping: result.freeShipping,
    };
  }

  /**
   * Validates a coupon for this user and these server-priced lines, and computes the discount.
   * Throws a 400/404 with a customer-facing message when the coupon can't be used.
   */
  async evaluate(code: string, userId: string, lines: CouponLine[]): Promise<CouponEvaluation> {
    const normalized = (code || '').trim().toUpperCase();
    if (!normalized) throw new BadRequestException('Enter a coupon code');

    const coupon = await this.couponModel.findOne({ code: normalized, isActive: true });
    if (!coupon) {
      throw new NotFoundException('Invalid coupon code');
    }

    const now = new Date();
    if (now < coupon.startDate || now > coupon.endDate) {
      throw new BadRequestException('Coupon has expired or is not yet active');
    }

    if (coupon.usageLimit && coupon.usedCount >= coupon.usageLimit) {
      throw new BadRequestException('Coupon usage limit reached');
    }

    if (coupon.usageLimitPerUser) {
      const usedByUser = await this.orderModel.countDocuments({
        customerId: new Types.ObjectId(userId),
        couponCode: coupon.code,
        status: { $ne: OrderStatus.CANCELLED },
      });
      if (usedByUser >= coupon.usageLimitPerUser) {
        throw new BadRequestException('You have already used this coupon');
      }
    }

    const subtotal = lines.reduce((sum, l) => sum + l.total, 0);
    if (coupon.minimumOrderAmount && subtotal < coupon.minimumOrderAmount) {
      throw new BadRequestException(
        `Minimum order amount of ${await this.settingsService.formatAmount(coupon.minimumOrderAmount)} required`,
      );
    }

    // A restricted coupon only discounts the matching items
    const products = (coupon.applicableProducts || []).map((id) => id.toString());
    const categories = (coupon.applicableCategories || []).map((id) => id.toString());
    const restricted = products.length > 0 || categories.length > 0;
    const eligible = restricted
      ? lines.filter(
          (l) =>
            products.includes(l.productId) ||
            (l.categoryId !== undefined && categories.includes(l.categoryId)),
        )
      : lines;
    const eligibleTotal = eligible.reduce((sum, l) => sum + l.total, 0);

    if (restricted && eligibleTotal === 0) {
      throw new BadRequestException('Coupon not applicable to items in cart');
    }

    let discount = 0;
    switch (coupon.type) {
      case CouponType.PERCENTAGE:
        discount = (eligibleTotal * coupon.value) / 100;
        if (coupon.maximumDiscount && discount > coupon.maximumDiscount) {
          discount = coupon.maximumDiscount;
        }
        break;
      case CouponType.FIXED:
        discount = Math.min(coupon.value, eligibleTotal);
        break;
      case CouponType.FREE_SHIPPING:
        discount = 0; // shipping is already free
        break;
    }

    discount = Math.min(Math.round(discount * 100) / 100, subtotal);

    return {
      couponId: coupon._id as Types.ObjectId,
      code: coupon.code,
      discount,
      freeShipping: coupon.type === CouponType.FREE_SHIPPING,
      coupon: {
        code: coupon.code,
        type: coupon.type,
        value: coupon.value,
        description: coupon.description,
      },
    };
  }

  /**
   * Atomically counts one use, refusing if the global limit was reached meanwhile.
   */
  async reserveUsage(couponId: Types.ObjectId): Promise<boolean> {
    const res = await this.couponModel.updateOne(
      {
        _id: couponId,
        $or: [
          { usageLimit: null },
          { usageLimit: 0 },
          { $expr: { $lt: ['$usedCount', '$usageLimit'] } },
        ],
      },
      { $inc: { usedCount: 1 } },
    );
    return res.modifiedCount === 1;
  }

  /** Gives back a use (order failed or was cancelled). */
  async releaseUsage(code: string): Promise<void> {
    await this.couponModel.updateOne(
      { code: code.toUpperCase(), usedCount: { $gt: 0 } },
      { $inc: { usedCount: -1 } },
    );
  }

  async incrementUsage(code: string): Promise<void> {
    await this.couponModel.updateOne(
      { code: code.toUpperCase() },
      { $inc: { usedCount: 1 } },
    );
  }
}
