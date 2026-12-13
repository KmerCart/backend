import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Return, ReturnDocument, ReturnStatus } from './schemas/return.schema';
import { Order, OrderStatus } from '../orders/schemas/order.schema';
import { CreateReturnDto, UpdateReturnStatusDto } from './dto/return.dto';
import { EmailService } from '../../common/email/email.service';
import { User } from '../users/schemas/user.schema';

@Injectable()
export class ReturnsService {
  constructor(
    @InjectModel(Return.name) private returnModel: Model<ReturnDocument>,
    @InjectModel(Order.name) private orderModel: Model<Order>,
    @InjectModel(User.name) private userModel: Model<User>,
    private emailService: EmailService,
  ) {}

  private generateReturnNumber(): string {
    const timestamp = Date.now().toString(36).toUpperCase();
    const random = Math.random().toString(36).substring(2, 6).toUpperCase();
    return `RET-${timestamp}-${random}`;
  }

  async create(customerId: string, dto: CreateReturnDto): Promise<ReturnDocument> {
    const order = await this.orderModel.findById(dto.orderId);
    if (!order) throw new NotFoundException('Order not found');

    if (order.customerId.toString() !== customerId) {
      throw new ForbiddenException('Not your order');
    }

    if (![OrderStatus.DELIVERED, OrderStatus.SHIPPED].includes(order.status)) {
      throw new BadRequestException('Can only return delivered or shipped orders');
    }

    // Check 30-day return window
    const deliveredDate = order.deliveredAt || order.updatedAt;
    const daysSinceDelivery =
      (Date.now() - new Date(deliveredDate).getTime()) / (1000 * 60 * 60 * 24);
    if (daysSinceDelivery > 30) {
      throw new BadRequestException('Return window has expired (30 days)');
    }

    // Get first vendor from items
    const vendorId = order.items[0]?.vendorId;

    // Price and quantity come from the order itself, never from the client
    const items = dto.items.map((item) => {
      const ordered = order.items.find((i: any) => i.productId?.toString() === item.productId);
      if (!ordered) {
        throw new BadRequestException(`Product ${item.productId} is not part of this order`);
      }
      if (item.quantity < 1 || item.quantity > ordered.quantity) {
        throw new BadRequestException(`Invalid return quantity for ${ordered.name}`);
      }
      return { ...item, productName: ordered.name, price: ordered.price };
    });

    const refundAmount = items.reduce(
      (sum, item) => sum + item.price * item.quantity,
      0,
    );

    const returnRequest = await this.returnModel.create({
      returnNumber: this.generateReturnNumber(),
      orderId: new Types.ObjectId(dto.orderId),
      orderNumber: order.orderNumber,
      customerId: new Types.ObjectId(customerId),
      vendorId: vendorId,
      items: items.map((item) => ({
        ...item,
        productId: new Types.ObjectId(item.productId),
      })),
      reason: dto.reason,
      reasonDetail: dto.reasonDetail,
      images: dto.images || [],
      refundMethod: dto.refundMethod,
      refundAmount,
      statusHistory: [
        { status: ReturnStatus.PENDING, timestamp: new Date(), note: 'Return request submitted' },
      ],
    });

    return returnRequest;
  }

  async findByCustomer(customerId: string, query: { page?: number; limit?: number; status?: string }) {
    const { page = 1, limit = 20, status } = query;
    const filter: any = { customerId: new Types.ObjectId(customerId) };
    if (status) filter.status = status;

    const skip = (page - 1) * limit;
    const [returns, total] = await Promise.all([
      this.returnModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      this.returnModel.countDocuments(filter),
    ]);

    return {
      returns,
      pagination: { total, page, limit, pages: Math.ceil(total / limit) },
    };
  }

  async findByVendor(vendorId: string, query: { page?: number; limit?: number; status?: string }) {
    const { page = 1, limit = 20, status } = query;
    const filter: any = { vendorId: new Types.ObjectId(vendorId) };
    if (status) filter.status = status;

    const skip = (page - 1) * limit;
    const [returns, total] = await Promise.all([
      this.returnModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      this.returnModel.countDocuments(filter),
    ]);

    return {
      returns,
      pagination: { total, page, limit, pages: Math.ceil(total / limit) },
    };
  }

  async findAll(query: { page?: number; limit?: number; status?: string }) {
    const { page = 1, limit = 20, status } = query;
    const filter: any = {};
    if (status) filter.status = status;

    const skip = (page - 1) * limit;
    const [returns, total] = await Promise.all([
      this.returnModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      this.returnModel.countDocuments(filter),
    ]);

    return {
      returns,
      pagination: { total, page, limit, pages: Math.ceil(total / limit) },
    };
  }

  async findById(id: string, user?: { id: string; role: string }): Promise<ReturnDocument> {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException('Return request not found');
    const ret = await this.returnModel.findById(id);
    if (!ret) throw new NotFoundException('Return request not found');
    if (user && user.role !== 'admin') {
      const isCustomer = ret.customerId?.toString() === user.id;
      const isVendor = user.role === 'vendor' && ret.vendorId?.toString() === user.id;
      if (!isCustomer && !isVendor) throw new ForbiddenException('Access denied');
    }
    return ret;
  }

  async updateStatus(
    id: string,
    dto: UpdateReturnStatusDto,
    updatedBy: string,
  ): Promise<ReturnDocument> {
    const ret = await this.returnModel.findById(id);
    if (!ret) throw new NotFoundException('Return request not found');

    ret.status = dto.status;
    if (dto.refundAmount !== undefined) ret.refundAmount = dto.refundAmount;
    if (dto.note) ret.adminNote = dto.note;

    ret.statusHistory.push({
      status: dto.status,
      timestamp: new Date(),
      note: dto.note || `Status updated to ${dto.status}`,
      updatedBy,
    } as any);

    await ret.save();

    // Send email to customer
    try {
      const customer = await this.userModel.findById(ret.customerId);
      if (customer) {
        this.emailService.sendOrderStatusUpdate(customer.email, {
          firstName: customer.firstName,
          orderNumber: ret.orderNumber,
          status: `RETURN_${dto.status.toUpperCase()}`,
          note: dto.note,
        });
      }
    } catch (e) {
      // fire and forget
    }

    return ret;
  }
}
