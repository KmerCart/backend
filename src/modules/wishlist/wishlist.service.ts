import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Wishlist, WishlistDocument } from './schemas/wishlist.schema';
import { Product } from '../products/schemas/product.schema';
import { AddToWishlistDto, UpdateWishlistItemDto } from './dto/wishlist.dto';
import { PUBLIC_VENDOR_FIELDS } from '../../common/utils/public-vendor-fields';

@Injectable()
export class WishlistService {
  constructor(
    @InjectModel(Wishlist.name) private wishlistModel: Model<WishlistDocument>,
    @InjectModel(Product.name) private productModel: Model<Product>,
  ) {}

  /**
   * Get user's wishlist with populated product details
   */
  async getWishlist(userId: string) {
    let wishlist = await this.wishlistModel
      .findOne({ userId: new Types.ObjectId(userId) })
      .populate({
        path: 'items.productId',
        select: 'name slug price originalPrice discount mainImage stock isActive hasVariants variants vendorId',
        populate: { path: 'vendorId', select: PUBLIC_VENDOR_FIELDS },
      })
      .lean()
      .exec();

    if (!wishlist) {
      // Return empty wishlist structure
      return {
        userId,
        items: [],
        totalItems: 0,
      };
    }

    // Filter out items where product is no longer active or deleted
    const activeItems = wishlist.items.filter(
      (item: any) => item.productId && item.productId.isActive,
    );

    // Add stock status and price info to each item
    const enrichedItems = activeItems.map((item: any) => {
      const product = item.productId;
      let inStock = product.stock > 0;
      let currentPrice = product.price;

      // If variant is specified, check variant stock
      if (item.variantId && product.hasVariants && product.variants) {
        const variant = product.variants.find(
          (v: any) => v._id.toString() === item.variantId,
        );
        if (variant) {
          inStock = variant.stock > 0 && variant.isActive;
          if (variant.price) {
            currentPrice = variant.price;
          }
        }
      }

      return {
        ...item,
        inStock,
        currentPrice,
        hasDiscount: product.discount > 0,
        discountPercent: product.discount,
      };
    });

    return {
      userId,
      items: enrichedItems,
      totalItems: enrichedItems.length,
    };
  }

  /**
   * Add item to wishlist
   */
  async addToWishlist(userId: string, dto: AddToWishlistDto) {
    // Verify product exists and is active
    const product = await this.productModel.findOne({
      _id: dto.productId,
      isActive: true,
    });

    if (!product) {
      throw new NotFoundException('Product not found or unavailable');
    }

    // Verify variant if specified
    if (dto.variantId && product.hasVariants) {
      const variant = product.variants?.find(
        (v) => v._id.toString() === dto.variantId,
      );
      if (!variant) {
        throw new NotFoundException('Variant not found');
      }
    }

    // Find or create wishlist
    let wishlist = await this.wishlistModel.findOne({
      userId: new Types.ObjectId(userId),
    });

    if (!wishlist) {
      wishlist = new this.wishlistModel({
        userId: new Types.ObjectId(userId),
        items: [],
      });
    }

    // Check if product (and variant) already in wishlist
    const existingItem = wishlist.items.find((item) => {
      const sameProduct = item.productId.toString() === dto.productId;
      if (dto.variantId) {
        return sameProduct && item.variantId === dto.variantId;
      }
      return sameProduct && !item.variantId;
    });

    if (existingItem) {
      throw new BadRequestException('Item already in wishlist');
    }

    // Add new item
    wishlist.items.push({
      productId: new Types.ObjectId(dto.productId),
      variantId: dto.variantId,
      addedAt: new Date(),
      note: dto.note,
    });

    await wishlist.save();

    return {
      success: true,
      message: 'Item added to wishlist',
      totalItems: wishlist.items.length,
    };
  }

  /**
   * Remove item from wishlist
   */
  async removeFromWishlist(userId: string, productId: string, variantId?: string) {
    const wishlist = await this.wishlistModel.findOne({
      userId: new Types.ObjectId(userId),
    });

    if (!wishlist) {
      throw new NotFoundException('Wishlist not found');
    }

    const itemIndex = wishlist.items.findIndex((item) => {
      const sameProduct = item.productId.toString() === productId;
      if (variantId) {
        return sameProduct && item.variantId === variantId;
      }
      return sameProduct && !item.variantId;
    });

    if (itemIndex === -1) {
      throw new NotFoundException('Item not found in wishlist');
    }

    wishlist.items.splice(itemIndex, 1);
    await wishlist.save();

    return {
      success: true,
      message: 'Item removed from wishlist',
      totalItems: wishlist.items.length,
    };
  }

  /**
   * Update wishlist item (e.g., note)
   */
  async updateWishlistItem(
    userId: string,
    productId: string,
    dto: UpdateWishlistItemDto,
    variantId?: string,
  ) {
    const wishlist = await this.wishlistModel.findOne({
      userId: new Types.ObjectId(userId),
    });

    if (!wishlist) {
      throw new NotFoundException('Wishlist not found');
    }

    const item = wishlist.items.find((item) => {
      const sameProduct = item.productId.toString() === productId;
      if (variantId) {
        return sameProduct && item.variantId === variantId;
      }
      return sameProduct && !item.variantId;
    });

    if (!item) {
      throw new NotFoundException('Item not found in wishlist');
    }

    if (dto.note !== undefined) {
      item.note = dto.note;
    }

    await wishlist.save();

    return {
      success: true,
      message: 'Wishlist item updated',
    };
  }

  /**
   * Check if product is in user's wishlist
   */
  async isInWishlist(userId: string, productId: string, variantId?: string): Promise<boolean> {
    const wishlist = await this.wishlistModel.findOne({
      userId: new Types.ObjectId(userId),
    });

    if (!wishlist) {
      return false;
    }

    return wishlist.items.some((item) => {
      const sameProduct = item.productId.toString() === productId;
      if (variantId) {
        return sameProduct && item.variantId === variantId;
      }
      return sameProduct;
    });
  }

  /**
   * Clear entire wishlist
   */
  async clearWishlist(userId: string) {
    await this.wishlistModel.updateOne(
      { userId: new Types.ObjectId(userId) },
      { $set: { items: [] } },
    );

    return {
      success: true,
      message: 'Wishlist cleared',
    };
  }

  /**
   * Get wishlist count
   */
  async getWishlistCount(userId: string): Promise<number> {
    const wishlist = await this.wishlistModel
      .findOne({ userId: new Types.ObjectId(userId) })
      .select('items')
      .lean();

    return wishlist?.items?.length || 0;
  }

  /**
   * Check multiple products at once (for product listings)
   */
  async checkMultipleInWishlist(
    userId: string,
    productIds: string[],
  ): Promise<Record<string, boolean>> {
    const wishlist = await this.wishlistModel
      .findOne({ userId: new Types.ObjectId(userId) })
      .select('items.productId')
      .lean();

    if (!wishlist) {
      return productIds.reduce((acc, id) => ({ ...acc, [id]: false }), {});
    }

    const wishlistProductIds = new Set(
      wishlist.items.map((item: any) => item.productId.toString()),
    );

    return productIds.reduce(
      (acc, id) => ({ ...acc, [id]: wishlistProductIds.has(id) }),
      {},
    );
  }

  /**
   * Get wishlist items that are now on sale
   */
  async getWishlistSaleItems(userId: string) {
    const wishlist = await this.getWishlist(userId);

    const saleItems = wishlist.items.filter((item: any) => item.hasDiscount);

    return {
      userId,
      saleItems,
      totalOnSale: saleItems.length,
    };
  }

  /**
   * Get wishlist items that are back in stock
   */
  async getBackInStockItems(userId: string) {
    const wishlist = await this.getWishlist(userId);

    const inStockItems = wishlist.items.filter((item: any) => item.inStock);

    return {
      userId,
      inStockItems,
      totalInStock: inStockItems.length,
    };
  }
}
