import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  ConflictException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Review, ReviewDocument } from './schemas/review.schema';
import { Product } from '../products/schemas/product.schema';
import { Order } from '../orders/schemas/order.schema';
import { User, UserDocument } from '../users/schemas/user.schema';
import { CreateReviewDto } from './dto/create-review.dto';
import { UpdateReviewDto } from './dto/update-review.dto';
import { VendorResponseDto } from './dto/vendor-response.dto';
import { EmailService } from '../../common/email/email.service';
import { CacheService } from '../../common/cache/cache.service';

@Injectable()
export class ReviewsService {
  constructor(
    @InjectModel(Review.name) private reviewModel: Model<ReviewDocument>,
    @InjectModel(Product.name) private productModel: Model<Product>,
    @InjectModel(Order.name) private orderModel: Model<Order>,
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    private emailService: EmailService,
    private cacheService: CacheService,
  ) {}

  /**
   * Create a new review
   */
  async create(userId: string, createReviewDto: CreateReviewDto): Promise<ReviewDocument> {
    const { productId, orderId, ...reviewData } = createReviewDto;

    // Check if product exists
    const product = await this.productModel.findById(productId);
    if (!product) {
      throw new NotFoundException('Product not found');
    }

    if (product.vendorId?.toString() === userId) {
      throw new ForbiddenException('You cannot review your own product');
    }

    // Check if user already reviewed this product
    const existingReview = await this.reviewModel.findOne({
      productId: new Types.ObjectId(productId),
      userId: new Types.ObjectId(userId),
    });

    if (existingReview) {
      throw new ConflictException('You have already reviewed this product');
    }

    // Only buyers who received the product can review it
    const purchase = await this.findDeliveredPurchase(userId, productId, orderId);
    if (!purchase) {
      throw new ForbiddenException(
        orderId
          ? 'That order is not yours, does not include this product, or has not been delivered yet'
          : 'You can review this product once an order containing it has been delivered',
      );
    }
    const isVerifiedPurchase = true;

    // Create the review
    const review = await this.reviewModel.create({
      ...reviewData,
      productId: new Types.ObjectId(productId),
      userId: new Types.ObjectId(userId),
      orderId: purchase._id,
      isVerifiedPurchase,
      isApproved: true, // Auto-approve for now
    });

    // Update product rating
    await this.updateProductRating(productId);

    // ── Email: notify vendor of new review ──
    const reviewer = await this.userModel.findById(userId).lean();
    const vendor = await this.userModel.findById(product.vendorId).lean();

    if (vendor && reviewer) {
      this.emailService.sendNewReviewNotification(vendor.email, {
        vendorName: vendor.vendorProfile?.businessName || vendor.firstName,
        productName: product.name,
        reviewerName: `${reviewer.firstName} ${reviewer.lastName}`,
        rating: reviewData.rating,
        comment: reviewData.comment || '',
      });
    }

    return this.reviewModel
      .findById(review._id)
      .populate('userId', 'firstName lastName avatar')
      .exec();
  }

  /**
   * Delivered order of this user that contains the product (optionally a specific order)
   */
  private async findDeliveredPurchase(userId: string, productId: string, orderId?: string) {
    const filter: any = {
      customerId: new Types.ObjectId(userId),
      'items.productId': new Types.ObjectId(productId),
      status: 'delivered',
    };
    if (orderId) filter._id = new Types.ObjectId(orderId);
    return this.orderModel.findOne(filter, { _id: 1 }).sort({ createdAt: -1 }).lean().exec();
  }

  /**
   * Whether the current user may review a product, and their existing review if any
   */
  async getReviewEligibility(userId: string, productId: string) {
    if (!Types.ObjectId.isValid(productId)) {
      throw new BadRequestException('Invalid product ID');
    }
    const existing = await this.reviewModel
      .findOne({ productId: new Types.ObjectId(productId), userId: new Types.ObjectId(userId) })
      .lean()
      .exec();
    if (existing) {
      return { canReview: false, reason: 'already_reviewed', review: existing };
    }
    const product = await this.productModel.findById(productId, { vendorId: 1 }).lean().exec();
    if (!product) throw new NotFoundException('Product not found');
    if ((product as any).vendorId?.toString() === userId) {
      return { canReview: false, reason: 'own_product' };
    }
    const purchase = await this.findDeliveredPurchase(userId, productId);
    return purchase
      ? { canReview: true, orderId: purchase._id }
      : { canReview: false, reason: 'not_delivered' };
  }

  /**
   * Get reviews for a product
   */
  async getProductReviews(
    productId: string,
    page = 1,
    limit = 10,
    sortBy: 'recent' | 'helpful' | 'rating_high' | 'rating_low' = 'recent',
  ) {
    if (!Types.ObjectId.isValid(productId)) {
      throw new BadRequestException('Invalid product ID');
    }

    const filter = {
      productId: new Types.ObjectId(productId),
      isApproved: true,
    };

    const sortOptions: Record<string, any> = {
      recent: { createdAt: -1 },
      helpful: { helpfulCount: -1, createdAt: -1 },
      rating_high: { rating: -1, createdAt: -1 },
      rating_low: { rating: 1, createdAt: -1 },
    };

    page = Math.max(1, Number(page) || 1);
    limit = Math.min(50, Math.max(1, Number(limit) || 10));
    const skip = (page - 1) * limit;

    const [reviews, total, stats] = await Promise.all([
      this.reviewModel
        .find(filter)
        .populate('userId', 'firstName lastName avatar')
        .sort(sortOptions[sortBy])
        .skip(skip)
        .limit(limit)
        .lean()
        .exec(),
      this.reviewModel.countDocuments(filter),
      this.getProductReviewStats(productId),
    ]);

    return {
      reviews,
      stats,
      pagination: {
        total,
        page,
        limit,
        pages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Get review statistics for a product
   */
  async getProductReviewStats(productId: string) {
    const stats = await this.reviewModel.aggregate([
      {
        $match: {
          productId: new Types.ObjectId(productId),
          isApproved: true,
        },
      },
      {
        $group: {
          _id: null,
          averageRating: { $avg: '$rating' },
          totalReviews: { $sum: 1 },
          rating5: { $sum: { $cond: [{ $eq: ['$rating', 5] }, 1, 0] } },
          rating4: { $sum: { $cond: [{ $eq: ['$rating', 4] }, 1, 0] } },
          rating3: { $sum: { $cond: [{ $eq: ['$rating', 3] }, 1, 0] } },
          rating2: { $sum: { $cond: [{ $eq: ['$rating', 2] }, 1, 0] } },
          rating1: { $sum: { $cond: [{ $eq: ['$rating', 1] }, 1, 0] } },
          verifiedPurchases: { $sum: { $cond: ['$isVerifiedPurchase', 1, 0] } },
        },
      },
    ]);

    if (stats.length === 0) {
      return {
        averageRating: 0,
        totalReviews: 0,
        distribution: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 },
        verifiedPurchases: 0,
      };
    }

    const { averageRating, totalReviews, rating5, rating4, rating3, rating2, rating1, verifiedPurchases } = stats[0];

    return {
      averageRating: Math.round(averageRating * 10) / 10,
      totalReviews,
      distribution: {
        5: rating5,
        4: rating4,
        3: rating3,
        2: rating2,
        1: rating1,
      },
      verifiedPurchases,
    };
  }

  /**
   * Get user's reviews
   */
  async getUserReviews(userId: string, page = 1, limit = 10) {
    const filter = { userId: new Types.ObjectId(userId) };
    const skip = (page - 1) * limit;

    const [reviews, total] = await Promise.all([
      this.reviewModel
        .find(filter)
        .populate('productId', 'name slug mainImage price')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean()
        .exec(),
      this.reviewModel.countDocuments(filter),
    ]);

    return {
      reviews,
      pagination: {
        total,
        page,
        limit,
        pages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Get a single review
   */
  async getReview(reviewId: string): Promise<ReviewDocument> {
    if (!Types.ObjectId.isValid(reviewId)) {
      throw new BadRequestException('Invalid review ID');
    }

    const review = await this.reviewModel
      .findById(reviewId)
      .populate('userId', 'firstName lastName avatar')
      .populate('productId', 'name slug mainImage')
      .exec();

    if (!review) {
      throw new NotFoundException('Review not found');
    }

    return review;
  }

  /**
   * Update a review (owner only)
   */
  async update(
    reviewId: string,
    userId: string,
    updateReviewDto: UpdateReviewDto,
  ): Promise<ReviewDocument> {
    const review = await this.reviewModel.findById(reviewId);

    if (!review) {
      throw new NotFoundException('Review not found');
    }

    if (review.userId.toString() !== userId) {
      throw new ForbiddenException('You can only edit your own reviews');
    }

    const updatedReview = await this.reviewModel
      .findByIdAndUpdate(reviewId, updateReviewDto, { new: true })
      .populate('userId', 'firstName lastName avatar')
      .exec();

    // Update product rating if rating changed
    if (updateReviewDto.rating !== undefined) {
      await this.updateProductRating(review.productId.toString());
    }

    return updatedReview;
  }

  /**
   * Delete a review (owner only)
   */
  async delete(reviewId: string, userId: string): Promise<{ message: string }> {
    const review = await this.reviewModel.findById(reviewId);

    if (!review) {
      throw new NotFoundException('Review not found');
    }

    if (review.userId.toString() !== userId) {
      throw new ForbiddenException('You can only delete your own reviews');
    }

    const productId = review.productId.toString();
    await this.reviewModel.findByIdAndDelete(reviewId);

    // Update product rating
    await this.updateProductRating(productId);

    return { message: 'Review deleted successfully' };
  }

  /**
   * Mark review as helpful
   */
  async markHelpful(reviewId: string, userId: string): Promise<ReviewDocument> {
    const review = await this.reviewModel.findById(reviewId);

    if (!review) {
      throw new NotFoundException('Review not found');
    }

    if (review.userId.toString() === userId) {
      throw new BadRequestException('You cannot mark your own review as helpful');
    }

    const uid = new Types.ObjectId(userId);
    const updatedReview = await this.reviewModel
      .findOneAndUpdate(
        { _id: review._id, helpfulBy: { $ne: uid } },
        { $addToSet: { helpfulBy: uid }, $inc: { helpfulCount: 1 } },
        { new: true },
      )
      .populate('userId', 'firstName lastName avatar')
      .exec();

    if (!updatedReview) {
      throw new BadRequestException('You have already marked this review as helpful');
    }

    return updatedReview;
  }

  /**
   * Report a review
   */
  async reportReview(reviewId: string, userId: string): Promise<{ message: string }> {
    const review = await this.reviewModel.findById(reviewId);

    if (!review) {
      throw new NotFoundException('Review not found');
    }

    if (review.userId.toString() === userId) {
      throw new BadRequestException('You cannot report your own review');
    }

    const uid = new Types.ObjectId(userId);
    const reported = await this.reviewModel.findOneAndUpdate(
      { _id: review._id, reportedBy: { $ne: uid } },
      { $addToSet: { reportedBy: uid }, $inc: { reportCount: 1 } },
      { new: true },
    );

    if (!reported) {
      return { message: 'You have already reported this review' };
    }

    // Auto-hide if too many distinct users report it
    if (reported.reportCount >= 5 && reported.isApproved) {
      await this.reviewModel.findByIdAndUpdate(reviewId, { isApproved: false });
      await this.updateProductRating(review.productId.toString());
    }

    return { message: 'Review reported successfully' };
  }

  /**
   * Add vendor response to a review
   */
  async addVendorResponse(
    reviewId: string,
    vendorId: string,
    responseDto: VendorResponseDto,
  ): Promise<ReviewDocument> {
    const review = await this.reviewModel
      .findById(reviewId)
      .populate('productId', 'vendorId')
      .exec();

    if (!review) {
      throw new NotFoundException('Review not found');
    }

    const product = review.productId as any;
    if (product.vendorId.toString() !== vendorId) {
      throw new ForbiddenException('You can only respond to reviews on your own products');
    }

    if (review.vendorResponse) {
      throw new ConflictException('You have already responded to this review');
    }

    const updatedReview = await this.reviewModel
      .findByIdAndUpdate(
        reviewId,
        {
          vendorResponse: {
            comment: responseDto.comment,
            respondedAt: new Date(),
          },
        },
        { new: true },
      )
      .populate('userId', 'firstName lastName avatar')
      .exec();

    return updatedReview;
  }

  /**
   * Get reviews for vendor's products
   */
  async getVendorProductReviews(vendorId: string, page = 1, limit = 10) {
    // Get vendor's product IDs
    const products = await this.productModel.find(
      { vendorId: new Types.ObjectId(vendorId) },
      { _id: 1 },
    );
    const productIds = products.map((p) => p._id);

    const filter = { productId: { $in: productIds } };
    const skip = (page - 1) * limit;

    const [reviews, total] = await Promise.all([
      this.reviewModel
        .find(filter)
        .populate('userId', 'firstName lastName avatar')
        .populate('productId', 'name slug mainImage')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean()
        .exec(),
      this.reviewModel.countDocuments(filter),
    ]);

    return {
      reviews,
      pagination: {
        total,
        page,
        limit,
        pages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Update product rating based on reviews
   */
  private async updateProductRating(productId: string): Promise<void> {
    const stats = await this.reviewModel.aggregate([
      {
        $match: {
          productId: new Types.ObjectId(productId),
          isApproved: true,
        },
      },
      {
        $group: {
          _id: null,
          averageRating: { $avg: '$rating' },
          reviewCount: { $sum: 1 },
        },
      },
    ]);

    const rating = stats.length > 0 ? Math.round(stats[0].averageRating * 10) / 10 : 0;
    const reviewCount = stats.length > 0 ? stats[0].reviewCount : 0;

    await this.productModel.findByIdAndUpdate(productId, {
      rating,
      reviewCount,
    });

    // Product pages and listings are cached; drop them so the new rating shows
    await this.cacheService.invalidateProduct(productId);
    await this.cacheService.invalidateProductListings();
  }
}
