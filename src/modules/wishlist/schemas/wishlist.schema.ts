import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { ApiProperty } from '@nestjs/swagger';

@Schema({ timestamps: true })
export class WishlistItem {
  @ApiProperty({ type: String })
  @Prop({ type: Types.ObjectId, ref: 'Product', required: true })
  productId: Types.ObjectId;

  @ApiProperty()
  @Prop()
  variantId?: string;

  @ApiProperty()
  @Prop()
  addedAt: Date;

  @ApiProperty()
  @Prop()
  note?: string;
}

export const WishlistItemSchema = SchemaFactory.createForClass(WishlistItem);

@Schema({ timestamps: true })
export class Wishlist {
  @ApiProperty({ type: String })
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, unique: true })
  userId: Types.ObjectId;

  @ApiProperty({ type: [WishlistItem] })
  @Prop({ type: [WishlistItemSchema], default: [] })
  items: WishlistItem[];

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export type WishlistDocument = Wishlist & Document;
export const WishlistSchema = SchemaFactory.createForClass(Wishlist);

// Index for fast user lookup
WishlistSchema.index({ userId: 1 });
// Compound index to prevent duplicate products per user
WishlistSchema.index({ userId: 1, 'items.productId': 1 });
