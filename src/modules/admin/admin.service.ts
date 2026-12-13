import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { User, UserDocument, UserRole } from '../users/schemas/user.schema';
import { Order } from '../orders/schemas/order.schema';
import { Product, ProductApprovalStatus } from '../products/schemas/product.schema';
import { Category } from '../categories/schemas/category.schema';
import { EmailService } from '../../common/email/email.service';
import { CacheService } from '../../common/cache/cache.service';
import { escapeRegex } from '../../common/utils/escape-regex';

@Injectable()
export class AdminService {
  constructor(
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    @InjectModel(Order.name) private orderModel: Model<Order>,
    @InjectModel(Product.name) private productModel: Model<Product>,
    @InjectModel(Category.name) private categoryModel: Model<Category>,
    private emailService: EmailService,
    private cacheService: CacheService,
  ) {}

  // ─── Dashboard stats ─────────────────────────────────────────────

  async getDashboardStats() {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    const [
      totalUsers,
      totalCustomers,
      totalVendors,
      totalOrders,
      totalProducts,
      outOfStockProducts,
      featuredProducts,
      revenueAgg,
      pendingVendorCount,
      pendingOrders,
      recentOrders,
      pendingVendors,
      newUsersToday,
      newUsers7d,
      ordersToday,
      revenue7d,
      revenue30d,
      revenueByDay,
      ordersByStatus,
      usersByRole,
      topProducts,
    ] = await Promise.all([
      this.userModel.countDocuments({ isActive: true }),
      this.userModel.countDocuments({ role: UserRole.CUSTOMER, isActive: true }),
      this.userModel.countDocuments({ role: UserRole.VENDOR, isActive: true }),
      this.orderModel.countDocuments(),
      this.productModel.countDocuments({ isActive: true }),
      this.productModel.countDocuments({ isActive: true, stock: 0 }),
      this.productModel.countDocuments({ isActive: true, isFeatured: true }),
      this.orderModel.aggregate([
        { $match: { status: { $ne: 'cancelled' } } },
        { $group: { _id: null, total: { $sum: '$total' } } },
      ]),
      this.userModel.countDocuments({ role: UserRole.VENDOR, 'vendorProfile.isApproved': false }),
      this.orderModel.countDocuments({ status: 'pending' }),
      this.orderModel.find().populate('customerId', 'firstName lastName email').sort({ createdAt: -1 }).limit(10).lean(),
      this.userModel.find({ role: UserRole.VENDOR, 'vendorProfile.isApproved': false }).select('firstName lastName email vendorProfile.businessName createdAt').limit(5).lean(),
      this.userModel.countDocuments({ createdAt: { $gte: todayStart } }),
      this.userModel.countDocuments({ createdAt: { $gte: sevenDaysAgo } }),
      this.orderModel.countDocuments({ createdAt: { $gte: todayStart } }),
      this.orderModel.aggregate([
        { $match: { status: { $nin: ['cancelled'] }, createdAt: { $gte: sevenDaysAgo } } },
        { $group: { _id: null, total: { $sum: '$total' }, count: { $sum: 1 } } },
      ]).then((r) => r[0] || { total: 0, count: 0 }),
      this.orderModel.aggregate([
        { $match: { status: { $nin: ['cancelled'] }, createdAt: { $gte: thirtyDaysAgo } } },
        { $group: { _id: null, total: { $sum: '$total' }, count: { $sum: 1 } } },
      ]).then((r) => r[0] || { total: 0, count: 0 }),
      this.orderModel.aggregate([
        { $match: { createdAt: { $gte: thirtyDaysAgo }, status: { $nin: ['cancelled'] } } },
        { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, revenue: { $sum: '$total' }, orders: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ]),
      this.orderModel.aggregate([
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      this.userModel.aggregate([
        { $group: { _id: '$role', count: { $sum: 1 } } },
      ]),
      this.productModel.find({ isActive: true }).sort({ totalSales: -1 }).limit(5).select('name mainImage price totalSales rating').lean(),
    ]);

    return {
      totalUsers,
      totalCustomers,
      totalVendors,
      totalOrders,
      totalProducts,
      outOfStockProducts,
      featuredProducts,
      totalRevenue: revenueAgg[0]?.total || 0,
      pendingVendorApprovals: pendingVendorCount,
      pendingOrders,
      newUsersToday,
      newUsers7d,
      ordersToday,
      revenueLast7Days: revenue7d.total,
      orderCountLast7Days: revenue7d.count,
      revenueLast30Days: revenue30d.total,
      orderCountLast30Days: revenue30d.count,
      revenueByDay,
      ordersByStatus: ordersByStatus.reduce((acc: any, s: any) => ({ ...acc, [s._id]: s.count }), {}),
      usersByRole: usersByRole.reduce((acc: any, r: any) => ({ ...acc, [r._id]: r.count }), {}),
      topProducts,
      recentOrders,
      pendingVendors,
    };
  }

  // ─── Vendor management ────────────────────────────────────────────

  async getPendingVendors(page = 1, limit = 20) {
    const skip = (page - 1) * limit;

    const filter = {
      role: UserRole.VENDOR,
      'vendorProfile.isApproved': false,
    };

    const [vendors, total] = await Promise.all([
      this.userModel
        .find(filter)
        .select('-password -refreshToken')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      this.userModel.countDocuments(filter),
    ]);

    return {
      vendors,
      pagination: { total, page, limit, pages: Math.ceil(total / limit) },
    };
  }

  async getAllVendors(page = 1, limit = 20, status?: 'approved' | 'pending' | 'all') {
    const skip = (page - 1) * limit;

    const filter: any = { role: UserRole.VENDOR };
    if (status === 'approved') filter['vendorProfile.isApproved'] = true;
    if (status === 'pending') filter['vendorProfile.isApproved'] = false;

    const [vendors, total] = await Promise.all([
      this.userModel
        .find(filter)
        .select('-password -refreshToken')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      this.userModel.countDocuments(filter),
    ]);

    return {
      vendors,
      pagination: { total, page, limit, pages: Math.ceil(total / limit) },
    };
  }

  async approveVendor(vendorId: string) {
    const vendor = await this.userModel.findOne({
      _id: vendorId,
      role: UserRole.VENDOR,
    });

    if (!vendor) {
      throw new NotFoundException('Vendor not found');
    }

    if (!vendor.vendorProfile) {
      vendor.vendorProfile = {} as any;
    }

    vendor.vendorProfile.isApproved = true;
    vendor.markModified('vendorProfile');
    await vendor.save();

    // Send approval email
    this.emailService.sendVendorApproved(vendor.email, {
      firstName: vendor.firstName,
      businessName: vendor.vendorProfile.businessName || 'Your business',
    });

    return {
      message: 'Vendor approved successfully',
      vendor: await this.userModel.findById(vendorId).select('-password -refreshToken'),
    };
  }

  async rejectVendor(vendorId: string, reason?: string) {
    const vendor = await this.userModel.findOne({
      _id: vendorId,
      role: UserRole.VENDOR,
    });

    if (!vendor) {
      throw new NotFoundException('Vendor not found');
    }

    if (!vendor.vendorProfile) {
      vendor.vendorProfile = {} as any;
    }

    vendor.vendorProfile.isApproved = false;
    vendor.markModified('vendorProfile');
    await vendor.save();

    // Send rejection email
    this.emailService.sendVendorRejected(vendor.email, {
      firstName: vendor.firstName,
      businessName: vendor.vendorProfile.businessName || 'Your business',
      reason,
    });

    return { message: 'Vendor application rejected' };
  }

  // ─── User management ─────────────────────────────────────────────

  async getAllUsers(page = 1, limit = 20, role?: string, search?: string) {
    const skip = (page - 1) * limit;
    const filter: any = {};

    if (role) filter.role = role;
    if (search) {
      filter.$or = [
        { email: { $regex: escapeRegex(search), $options: 'i' } },
        { firstName: { $regex: escapeRegex(search), $options: 'i' } },
        { lastName: { $regex: escapeRegex(search), $options: 'i' } },
      ];
    }

    const [users, total] = await Promise.all([
      this.userModel
        .find(filter)
        .select('-password -refreshToken')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      this.userModel.countDocuments(filter),
    ]);

    return {
      users,
      pagination: { total, page, limit, pages: Math.ceil(total / limit) },
    };
  }

  async toggleUserActive(userId: string) {
    const user = await this.userModel.findById(userId);
    if (!user) throw new NotFoundException('User not found');

    user.isActive = !user.isActive;
    await user.save();

    return {
      message: user.isActive ? 'User activated' : 'User deactivated',
      isActive: user.isActive,
    };
  }

  // ─── Order management ─────────────────────────────────────────────

  async getAllOrders(page = 1, limit = 20, status?: string) {
    const skip = (page - 1) * limit;
    const filter: any = {};
    if (status) filter.status = status;

    const [orders, total] = await Promise.all([
      this.orderModel
        .find(filter)
        .populate('customerId', 'firstName lastName email')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      this.orderModel.countDocuments(filter),
    ]);

    return {
      orders,
      pagination: { total, page, limit, pages: Math.ceil(total / limit) },
    };
  }

  // ─── Analytics ─────────────────────────────────────────────────────

  async getAnalytics() {
    const now = new Date();
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    const [revenue7d, revenue30d, topProducts, topVendors] = await Promise.all([
      this.orderModel
        .aggregate([
          { $match: { status: { $nin: ['cancelled'] }, createdAt: { $gte: sevenDaysAgo } } },
          { $group: { _id: null, total: { $sum: '$total' }, count: { $sum: 1 } } },
        ])
        .then((r) => r[0] || { total: 0, count: 0 }),
      this.orderModel
        .aggregate([
          { $match: { status: { $nin: ['cancelled'] }, createdAt: { $gte: thirtyDaysAgo } } },
          { $group: { _id: null, total: { $sum: '$total' }, count: { $sum: 1 } } },
        ])
        .then((r) => r[0] || { total: 0, count: 0 }),
      this.orderModel
        .aggregate([
          { $match: { status: { $nin: ['cancelled'] } } },
          { $unwind: '$items' },
          { $group: { _id: '$items.productId', totalQty: { $sum: '$items.quantity' }, name: { $first: '$items.name' } } },
          { $sort: { totalQty: -1 } },
          { $limit: 5 },
        ]),
      this.orderModel
        .aggregate([
          { $match: { status: { $nin: ['cancelled'] } } },
          { $unwind: '$items' },
          { $group: { _id: '$items.vendorId', orderCount: { $sum: 1 }, total: { $sum: '$items.total' } } },
          { $sort: { orderCount: -1 } },
          { $limit: 5 },
          {
            $lookup: {
              from: 'users',
              localField: '_id',
              foreignField: '_id',
              as: 'vendor',
            },
          },
          { $unwind: { path: '$vendor', preserveNullAndEmptyArrays: true } },
          {
            $project: {
              _id: 1,
              orderCount: 1,
              total: 1,
              businessName: '$vendor.vendorProfile.businessName',
              firstName: '$vendor.firstName',
            },
          },
        ]),
    ]);

    return {
      revenueLast7Days: revenue7d.total,
      orderCountLast7Days: revenue7d.count,
      revenueLast30Days: revenue30d.total,
      orderCountLast30Days: revenue30d.count,
      topProducts: topProducts.map((p: any) => ({
        productId: p._id,
        name: p.name,
        totalQuantitySold: p.totalQty,
      })),
      topVendors: topVendors.map((v: any) => ({
        vendorId: v._id,
        businessName: v.businessName || v.firstName || 'Vendor',
        orderCount: v.orderCount,
        total: v.total,
      })),
    };
  }

  // ─── Product management ─────────────────────────────────────────────

  async getAllProducts(
    page = 1,
    limit = 20,
    search?: string,
    featured?: boolean,
    approvalStatus?: string,
  ) {
    const skip = (page - 1) * limit;
    const filter: any = {};
    if (search) {
      filter.$or = [
        { name: { $regex: escapeRegex(search), $options: 'i' } },
        { sku: { $regex: escapeRegex(search), $options: 'i' } },
        { brand: { $regex: escapeRegex(search), $options: 'i' } },
      ];
    }
    if (featured !== undefined) filter.isFeatured = featured;
    if (
      approvalStatus === ProductApprovalStatus.PENDING ||
      approvalStatus === ProductApprovalStatus.REJECTED
    ) {
      filter.approvalStatus = approvalStatus;
    } else if (approvalStatus === ProductApprovalStatus.APPROVED) {
      // Products created before moderation existed have no approvalStatus and count as approved
      filter.approvalStatus = {
        $nin: [ProductApprovalStatus.PENDING, ProductApprovalStatus.REJECTED],
      };
    }

    const [products, total, pendingCount] = await Promise.all([
      this.productModel.find(filter)
        .populate('vendorId', 'firstName lastName vendorProfile.businessName')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      this.productModel.countDocuments(filter),
      this.productModel.countDocuments({ approvalStatus: ProductApprovalStatus.PENDING }),
    ]);

    return {
      products,
      pagination: { total, page, limit, pages: Math.ceil(total / limit) },
      pendingCount,
    };
  }

  /**
   * Approve a pending vendor product: it becomes visible in the store.
   */
  async approveProduct(productId: string) {
    const product = await this.findPendingProduct(productId);
    product.approvalStatus = ProductApprovalStatus.APPROVED;
    product.isActive = true;
    product.rejectionReason = undefined;
    product.reviewedAt = new Date();
    await product.save();

    await this.cacheService.invalidateProduct(productId);
    await this.cacheService.invalidateProductListings();
    return { message: 'Product approved', product };
  }

  /**
   * Reject a pending vendor product. It stays hidden; the vendor sees the reason
   * and editing the product resubmits it for review.
   */
  async rejectProduct(productId: string, reason: string) {
    const product = await this.findPendingProduct(productId);
    product.approvalStatus = ProductApprovalStatus.REJECTED;
    product.isActive = false;
    product.rejectionReason = reason.trim();
    product.reviewedAt = new Date();
    await product.save();

    await this.cacheService.invalidateProduct(productId);
    await this.cacheService.invalidateProductListings();
    return { message: 'Product rejected', product };
  }

  private async findPendingProduct(productId: string) {
    if (!Types.ObjectId.isValid(productId)) {
      throw new NotFoundException('Product not found');
    }
    const product = await this.productModel.findById(productId);
    if (!product) {
      throw new NotFoundException('Product not found');
    }
    if (product.approvalStatus !== ProductApprovalStatus.PENDING) {
      throw new BadRequestException('Only products pending approval can be approved or rejected');
    }
    return product;
  }

  async syncCategoryProductCounts() {
    const counts = await this.productModel.aggregate([
      { $match: { isActive: true } },
      { $group: { _id: '$categoryId', count: { $sum: 1 } } },
    ]);
    const subCounts = await this.productModel.aggregate([
      { $match: { isActive: true, subcategoryId: { $ne: null } } },
      { $group: { _id: '$subcategoryId', count: { $sum: 1 } } },
    ]);
    let updated = 0;
    for (const { _id, count } of [...counts, ...subCounts]) {
      if (_id) {
        await this.categoryModel.updateOne({ _id }, { productCount: count });
        updated++;
      }
    }
    await this.cacheService.invalidateCategories();
    return { message: `Updated product counts for ${updated} categories` };
  }

  async setProductFeatured(productId: string, isFeatured: boolean) {
    if (!Types.ObjectId.isValid(productId)) {
      throw new NotFoundException('Product not found');
    }
    const product = await this.productModel.findByIdAndUpdate(
      productId,
      { isFeatured },
      { new: true },
    );
    if (!product) {
      throw new NotFoundException('Product not found');
    }
    await this.cacheService.invalidateProductListings();
    return product;
  }
}
