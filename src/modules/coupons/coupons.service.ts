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

@Injectable()
export class CouponsService {
  constructor(
    @InjectModel(Coupon.name) private couponModel: Model<CouponDocument>,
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

  async validate(dto: ApplyCouponDto, userId: string) {
    const coupon = await this.couponModel.findOne({
      code: dto.code.toUpperCase(),
      isActive: true,
    });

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

    if (coupon.minimumOrderAmount && dto.orderTotal < coupon.minimumOrderAmount) {
      throw new BadRequestException(
        `Minimum order amount of ${await this.settingsService.formatAmount(coupon.minimumOrderAmount)} required`,
      );
    }

    // Check category applicability
    if (coupon.applicableCategories?.length > 0 && dto.categoryIds?.length) {
      const hasMatch = dto.categoryIds.some((c) =>
        coupon.applicableCategories.includes(c),
      );
      if (!hasMatch) {
        throw new BadRequestException('Coupon not applicable to items in cart');
      }
    }

    // Calculate discount
    let discount = 0;
    switch (coupon.type) {
      case CouponType.PERCENTAGE:
        discount = (dto.orderTotal * coupon.value) / 100;
        if (coupon.maximumDiscount && discount > coupon.maximumDiscount) {
          discount = coupon.maximumDiscount;
        }
        break;
      case CouponType.FIXED:
        discount = Math.min(coupon.value, dto.orderTotal);
        break;
      case CouponType.FREE_SHIPPING:
        discount = 0; // handled at checkout
        break;
    }

    return {
      valid: true,
      coupon: {
        code: coupon.code,
        type: coupon.type,
        value: coupon.value,
        description: coupon.description,
      },
      discount: Math.round(discount * 100) / 100,
      freeShipping: coupon.type === CouponType.FREE_SHIPPING,
    };
  }

  async incrementUsage(code: string): Promise<void> {
    await this.couponModel.updateOne(
      { code: code.toUpperCase() },
      { $inc: { usedCount: 1 } },
    );
  }
}
