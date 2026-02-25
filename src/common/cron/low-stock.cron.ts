import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Product, ProductDocument } from '../../modules/products/schemas/product.schema';
import { User, UserDocument } from '../../modules/users/schemas/user.schema';
import { EmailService } from '../email/email.service';

@Injectable()
export class LowStockCronService {
  private readonly logger = new Logger(LowStockCronService.name);

  constructor(
    @InjectModel(Product.name) private productModel: Model<ProductDocument>,
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    private emailService: EmailService,
  ) {}

  @Cron('0 8 * * *')
  async sendLowStockAlerts() {
    try {
      const lowStockProducts = await this.productModel
        .find({
          isActive: true,
          $expr: { $lte: ['$stock', { $ifNull: ['$lowStockThreshold', 0] }] },
        })
        .select('name stock lowStockThreshold vendorId')
        .lean()
        .exec();

      if (lowStockProducts.length === 0) return;

      const byVendor = new Map<string, { name: string; stock: number; threshold: number }[]>();
      for (const p of lowStockProducts) {
        const vendorId = (p as any).vendorId?.toString();
        if (!vendorId) continue;
        if (!byVendor.has(vendorId)) byVendor.set(vendorId, []);
        byVendor.get(vendorId)!.push({
          name: p.name,
          stock: p.stock || 0,
          threshold: p.lowStockThreshold ?? 0,
        });
      }

      for (const [vendorId, products] of byVendor) {
        if (products.length === 0) continue;
        const vendor = await this.userModel.findById(vendorId).select('email firstName vendorProfile').lean();
        if (!vendor || !vendor.email) continue;
        const vendorName = (vendor as any).vendorProfile?.businessName || (vendor as any).firstName || 'Vendor';
        this.emailService.sendLowStockAlert(vendor.email, {
          vendorName,
          products,
        });
        this.logger.log(`Low stock alert sent to vendor ${vendorId} for ${products.length} product(s)`);
      }
    } catch (error) {
      this.logger.error(`Low stock cron failed: ${error.message}`);
    }
  }
}
