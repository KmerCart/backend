import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Payout, PayoutDocument, PayoutStatus } from './schemas/payout.schema';
import { Order, OrderStatus } from '../orders/schemas/order.schema';
import { User, UserDocument } from '../users/schemas/user.schema';
import { EmailService } from '../../common/email/email.service';
import { SettingsService } from '../settings/settings.service';

@Injectable()
export class PayoutsService {
  constructor(
    @InjectModel(Payout.name) private payoutModel: Model<PayoutDocument>,
    @InjectModel(Order.name) private orderModel: Model<Order>,
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    private emailService: EmailService,
    private settingsService: SettingsService,
  ) {}

  /**
   * Get vendor's payout history
   */
  async getVendorPayouts(vendorId: string, page = 1, limit = 10) {
    const skip = (page - 1) * limit;
    const filter = { vendorId: new Types.ObjectId(vendorId) };

    const [payouts, total] = await Promise.all([
      this.payoutModel
        .find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      this.payoutModel.countDocuments(filter),
    ]);

    return {
      payouts,
      pagination: { total, page, limit, pages: Math.ceil(total / limit) },
    };
  }

  /**
   * Get vendor's pending earnings (delivered orders not yet paid out)
   */
  async getVendorEarnings(vendorId: string) {
    const vendorOid = new Types.ObjectId(vendorId);

    // Get IDs of orders already included in payouts
    const existingPayouts = await this.payoutModel.find(
      { vendorId: vendorOid, status: { $ne: PayoutStatus.FAILED } },
      { orders: 1 },
    ).lean();

    const paidOrderIds = existingPayouts.flatMap((p) =>
      (p.orders as any[]).map((o) => o.toString()),
    );

    // Find delivered orders with vendor items not yet paid
    const deliveredOrders = await this.orderModel
      .find({
        'items.vendorId': vendorOid,
        status: OrderStatus.DELIVERED,
        ...(paidOrderIds.length > 0
          ? { _id: { $nin: paidOrderIds.map((id) => new Types.ObjectId(id)) } }
          : {}),
      })
      .lean();

    let pendingAmount = 0;
    const orderIds: string[] = [];

    for (const order of deliveredOrders) {
      const vendorItems = (order.items as any[]).filter(
        (item) => item.vendorId.toString() === vendorId,
      );
      const vendorRevenue = vendorItems.reduce((sum, item) => sum + item.total, 0);
      pendingAmount += vendorRevenue;
      orderIds.push((order as any)._id.toString());
    }

    // Get vendor's commission rate
    const vendor = await this.userModel.findById(vendorId).lean();
    const commissionRate = vendor?.vendorProfile?.commissionRate || 0.15;
    const commission = pendingAmount * commissionRate;
    const netAmount = pendingAmount - commission;

    // Paid out (completed) and requested-but-not-yet-paid (pending/processing) payouts
    const payoutTotals = await this.payoutModel.aggregate([
      {
        $match: {
          vendorId: vendorOid,
          status: { $in: [PayoutStatus.COMPLETED, PayoutStatus.PENDING, PayoutStatus.PROCESSING] },
        },
      },
      { $group: { _id: '$status', total: { $sum: '$amount' } } },
    ]);
    const sumFor = (...statuses: PayoutStatus[]) =>
      payoutTotals
        .filter((t) => statuses.includes(t._id))
        .reduce((sum, t) => sum + t.total, 0);

    const totalPaidOut = sumFor(PayoutStatus.COMPLETED);
    const pendingPayoutAmount = sumFor(PayoutStatus.PENDING, PayoutStatus.PROCESSING);
    const availableBalance = Math.round(netAmount);

    return {
      pendingAmount: Math.round(pendingAmount),
      commission: Math.round(commission),
      commissionRate,
      netAmount: availableBalance,
      pendingOrderCount: orderIds.length,
      totalPaidOut,
      // Amount the vendor can request now (delivered, unpaid orders minus commission)
      availableBalance,
      // Already requested, awaiting admin processing
      pendingPayoutAmount,
      // Lifetime net earnings: paid out + requested + still available
      totalEarnings: totalPaidOut + pendingPayoutAmount + availableBalance,
    };
  }

  /**
   * Request a payout (vendor)
   */
  async requestPayout(vendorId: string) {
    const vendor = await this.userModel.findById(vendorId);
    if (!vendor) throw new NotFoundException('Vendor not found');

    if (!vendor.vendorProfile?.bankAccount?.accountNumber) {
      throw new BadRequestException(
        'Please add your bank account details before requesting a payout',
      );
    }

    const earnings = await this.getVendorEarnings(vendorId);

    if (earnings.netAmount <= 0) {
      throw new BadRequestException('No pending earnings to pay out');
    }

    // Get the order IDs to link
    const vendorOid = new Types.ObjectId(vendorId);
    const existingPayouts = await this.payoutModel
      .find(
        { vendorId: vendorOid, status: { $ne: PayoutStatus.FAILED } },
        { orders: 1 },
      )
      .lean();

    const paidOrderIds = existingPayouts.flatMap((p) =>
      (p.orders as any[]).map((o) => o.toString()),
    );

    const eligibleOrders = await this.orderModel
      .find({
        'items.vendorId': vendorOid,
        status: OrderStatus.DELIVERED,
        ...(paidOrderIds.length > 0
          ? { _id: { $nin: paidOrderIds.map((id) => new Types.ObjectId(id)) } }
          : {}),
      })
      .select('_id')
      .lean();

    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    const { code: currency } = await this.settingsService.getCurrency();

    const payout = await this.payoutModel.create({
      vendorId: vendorOid,
      amount: earnings.netAmount,
      currency,
      status: PayoutStatus.PENDING,
      paymentMethod: 'bank_transfer',
      orders: eligibleOrders.map((o) => (o as any)._id),
      period: {
        startDate: thirtyDaysAgo,
        endDate: now,
      },
      bankAccount: {
        accountNumber: vendor.vendorProfile.bankAccount.accountNumber,
        accountHolderName: vendor.vendorProfile.bankAccount.accountHolderName,
      },
    });

    return {
      message: 'Payout request submitted',
      payout,
    };
  }

  // ─── Admin methods ────────────────────────────────────────────────

  /**
   * List all payouts (admin)
   */
  async getAllPayouts(page = 1, limit = 20, status?: string) {
    const skip = (page - 1) * limit;
    const filter: any = {};
    if (status) filter.status = status;

    const [payouts, total] = await Promise.all([
      this.payoutModel
        .find(filter)
        .populate('vendorId', 'firstName lastName email vendorProfile.businessName')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      this.payoutModel.countDocuments(filter),
    ]);

    return {
      payouts,
      pagination: { total, page, limit, pages: Math.ceil(total / limit) },
    };
  }

  /**
   * Process a payout (admin marks as completed)
   */
  async processPayout(payoutId: string, transactionId?: string) {
    const payout = await this.payoutModel.findById(payoutId);
    if (!payout) throw new NotFoundException('Payout not found');

    if (payout.status !== PayoutStatus.PENDING) {
      throw new BadRequestException('Payout is not in pending status');
    }

    payout.status = PayoutStatus.COMPLETED;
    payout.processedAt = new Date();
    if (transactionId) payout.transactionId = transactionId;
    await payout.save();

    // Notify vendor
    const vendor = await this.userModel.findById(payout.vendorId).lean();
    if (vendor) {
      this.emailService.sendPayoutNotification(vendor.email, {
        vendorName: vendor.vendorProfile?.businessName || vendor.firstName,
        amount: payout.amount,
        currency: payout.currency,
        payoutDate: payout.processedAt,
        period: payout.period,
        transactionId: payout.transactionId,
      });
    }

    return { message: 'Payout processed', payout };
  }

  /**
   * Reject a payout (admin)
   */
  async rejectPayout(payoutId: string, notes?: string) {
    const payout = await this.payoutModel.findById(payoutId);
    if (!payout) throw new NotFoundException('Payout not found');

    if (payout.status !== PayoutStatus.PENDING) {
      throw new BadRequestException('Payout is not in pending status');
    }

    payout.status = PayoutStatus.FAILED;
    if (notes) payout.notes = notes;
    await payout.save();

    return { message: 'Payout rejected', payout };
  }
}
