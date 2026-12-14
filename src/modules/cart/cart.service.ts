import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Cart, CartItem } from './schemas/cart.schema';
import { Product } from '../products/schemas/product.schema';
import { PUBLIC_VENDOR_FIELDS } from '../../common/utils/public-vendor-fields';

@Injectable()
export class CartService {
  constructor(
    @InjectModel(Cart.name) private cartModel: Model<Cart>,
    @InjectModel(Product.name) private productModel: Model<Product>,
  ) {}

  /**
   * Get user's cart
   */
  async getCart(userId: string) {
    const cart = await this.cartModel
      .findOne({ userId: new Types.ObjectId(userId) })
      .populate({
        path: 'items.productId',
        select: 'name price mainImage images stock isActive vendorId',
        populate: { path: 'vendorId', select: PUBLIC_VENDOR_FIELDS },
      })
      .lean()
      .exec();

    if (!cart) {
      // Create empty cart if doesn't exist
      const newCart = await this.cartModel.create({
        userId: new Types.ObjectId(userId),
        items: [],
      });
      return newCart;
    }

    // Filter out inactive products or out of stock items
    const validItems = cart.items.filter((item: any) => {
      const product = item.productId as any;
      return product && product.isActive && product.stock > 0;
    });

    // Update cart if items were filtered
    if (validItems.length !== cart.items.length) {
      await this.cartModel.updateOne(
        { userId: new Types.ObjectId(userId) },
        { items: validItems },
      );
    }

    return {
      ...cart,
      items: validItems,
    };
  }

  /**
   * Add item to cart
   */
  async addItem(userId: string, productId: string, quantity: number = 1) {
    // Validate product
    const product = await this.productModel.findById(productId);
    if (!product || !product.isActive) {
      throw new NotFoundException('Product not found or inactive');
    }

    if (product.stock < quantity) {
      throw new BadRequestException(
        `Only ${product.stock} items available in stock`,
      );
    }

    const userOid = new Types.ObjectId(userId);
    const productOid = new Types.ObjectId(productId);

    // Atomic writes only: concurrent "add to cart" requests for the same product
    // used to each read the cart, see no line for it, and push duplicate lines.
    await this.ensureCart(userOid);

    for (let attempt = 0; attempt < 3; attempt++) {
      // 1. Product already in cart (and stock allows it): bump that line.
      const incremented = await this.cartModel.updateOne(
        {
          userId: userOid,
          items: {
            $elemMatch: {
              productId: productOid,
              quantity: { $lte: product.stock - quantity },
            },
          },
        },
        {
          $inc: { 'items.$.quantity': quantity },
          $set: { 'items.$.price': product.price },
        },
      );
      if (incremented.matchedCount > 0) return this.getCart(userId);

      // 2. Product not in cart yet: add a single line for it.
      const pushed = await this.cartModel.updateOne(
        { userId: userOid, 'items.productId': { $ne: productOid } },
        {
          $push: {
            items: {
              productId: productOid,
              quantity,
              price: product.price,
              addedAt: new Date(),
            },
          },
        },
      );
      if (pushed.matchedCount > 0) return this.getCart(userId);

      // 3. The line exists but could not be incremented: either stock would be
      //    exceeded, or another request added the line in between (retry).
      const existing = await this.cartModel
        .findOne(
          { userId: userOid, 'items.productId': productOid },
          { 'items.$': 1 },
        )
        .lean();
      const currentQty = existing?.items?.[0]?.quantity ?? 0;
      if (currentQty + quantity > product.stock) {
        throw new BadRequestException(
          `Only ${product.stock} items available in stock`,
        );
      }
    }

    throw new ConflictException('Cart was updated concurrently, please try again');
  }

  /** Create the user's (empty) cart if it does not exist yet, safely under concurrency. */
  private async ensureCart(userOid: Types.ObjectId): Promise<void> {
    try {
      await this.cartModel.updateOne(
        { userId: userOid },
        { $setOnInsert: { userId: userOid, items: [] } },
        { upsert: true },
      );
    } catch (error: any) {
      // Two simultaneous upserts can race on the unique userId index; the cart exists either way.
      if (error?.code !== 11000) throw error;
    }
  }

  /**
   * Update item quantity
   */
  async updateItemQuantity(
    userId: string,
    productId: string,
    quantity: number,
  ) {
    if (quantity < 1) {
      return this.removeItem(userId, productId);
    }

    const cart = await this.cartModel.findOne({
      userId: new Types.ObjectId(userId),
    });

    if (!cart) {
      throw new NotFoundException('Cart not found');
    }

    const itemIndex = cart.items.findIndex(
      (item) => item.productId.toString() === productId,
    );

    if (itemIndex === -1) {
      throw new NotFoundException('Item not found in cart');
    }

    // Check stock
    const product = await this.productModel.findById(productId);
    if (!product || !product.isActive) {
      throw new NotFoundException('Product not found or inactive');
    }

    if (product.stock < quantity) {
      throw new BadRequestException(
        `Only ${product.stock} items available in stock`,
      );
    }

    cart.items[itemIndex].quantity = quantity;
    cart.items[itemIndex].price = product.price;
    await cart.save();

    return this.getCart(userId);
  }

  /**
   * Remove item from cart
   */
  async removeItem(userId: string, productId: string) {
    const cart = await this.cartModel.findOne({
      userId: new Types.ObjectId(userId),
    });

    if (!cart) {
      throw new NotFoundException('Cart not found');
    }

    cart.items = cart.items.filter(
      (item) => item.productId.toString() !== productId,
    );

    await cart.save();
    return this.getCart(userId);
  }

  /**
   * Clear cart
   */
  async clearCart(userId: string) {
    await this.cartModel.updateOne(
      { userId: new Types.ObjectId(userId) },
      { items: [] },
    );

    return { message: 'Cart cleared successfully' };
  }

  /**
   * Sync cart from frontend (merge guest cart with user cart)
   */
  async syncCart(userId: string, guestCartItems: any[]) {
    const userCart = await this.cartModel.findOne({
      userId: new Types.ObjectId(userId),
    });

    if (!userCart) {
      // Create cart from guest items
      const validItems = await this.validateCartItems(guestCartItems);
      await this.cartModel.create({
        userId: new Types.ObjectId(userId),
        items: validItems,
      });
    } else {
      // Merge guest cart with user cart
      for (const guestItem of guestCartItems) {
        const product = await this.productModel.findById(guestItem.productId);
        if (!product || !product.isActive || product.stock < 1) {
          continue;
        }

        const existingItemIndex = userCart.items.findIndex(
          (item) => item.productId.toString() === guestItem.productId,
        );

        if (existingItemIndex > -1) {
          // Merge quantities
          const newQuantity =
            userCart.items[existingItemIndex].quantity + guestItem.quantity;
          userCart.items[existingItemIndex].quantity = Math.min(
            newQuantity,
            product.stock,
          );
          userCart.items[existingItemIndex].price = product.price;
        } else {
          // Add guest item
          userCart.items.push({
            productId: new Types.ObjectId(guestItem.productId),
            quantity: Math.min(guestItem.quantity, product.stock),
            price: product.price,
            addedAt: new Date(),
          } as CartItem);
        }
      }

      await userCart.save();
    }

    return this.getCart(userId);
  }

  /**
   * Validate cart items
   */
  private async validateCartItems(items: any[]): Promise<CartItem[]> {
    const validItems: CartItem[] = [];

    for (const item of items) {
      const product = await this.productModel.findById(item.productId);
      if (product && product.isActive && product.stock > 0) {
        validItems.push({
          productId: new Types.ObjectId(item.productId),
          quantity: Math.min(item.quantity, product.stock),
          price: product.price,
          addedAt: new Date(),
        } as CartItem);
      }
    }

    return validItems;
  }

  /**
   * Get cart total
   */
  async getCartTotal(userId: string) {
    const cart = await this.getCart(userId);

    let subtotal = 0;
    let totalItems = 0;

    for (const item of cart.items) {
      const product = item.productId as any;
      if (product) {
        subtotal += item.quantity * item.price;
        totalItems += item.quantity;
      }
    }

    return {
      subtotal,
      totalItems,
      items: cart.items.length,
    };
  }
}
