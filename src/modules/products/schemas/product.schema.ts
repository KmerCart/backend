import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { ApiProperty } from '@nestjs/swagger';
import { User } from '../../users/schemas/user.schema';

@Schema({ _id: false })
export class ProductAttribute {
  @ApiProperty()
  @Prop({ required: true })
  name: string;

  @ApiProperty()
  @Prop({ required: true })
  value: string;
}

@Schema({ _id: false })
export class ProductDimensions {
  @ApiProperty()
  @Prop()
  length: number;

  @ApiProperty()
  @Prop()
  width: number;

  @ApiProperty()
  @Prop()
  height: number;
}

@Schema({ _id: false })
export class ProductSEO {
  @ApiProperty()
  @Prop()
  metaTitle: string;

  @ApiProperty()
  @Prop()
  metaDescription: string;

  @ApiProperty({ type: [String] })
  @Prop({ type: [String] })
  keywords: string[];
}

@Schema({ _id: false })
export class VariantOption {
  @ApiProperty({ example: 'color' })
  @Prop({ required: true })
  name: string;

  @ApiProperty({ example: 'Red' })
  @Prop({ required: true })
  value: string;
}

@Schema()
export class ProductVariant {
  @ApiProperty({ type: String })
  _id: Types.ObjectId;

  @ApiProperty({ type: [VariantOption] })
  @Prop({ type: [VariantOption], required: true })
  options: VariantOption[];

  @ApiProperty({ example: 'SKU-RED-L' })
  @Prop({ required: true })
  sku: string;

  @ApiProperty({ description: 'Price override for this variant' })
  @Prop()
  price: number;

  @ApiProperty()
  @Prop({ required: true, min: 0, default: 0 })
  stock: number;

  @ApiProperty({ type: [String] })
  @Prop({ type: [String], default: [] })
  images: string[];

  @ApiProperty()
  @Prop({ default: true })
  isActive: boolean;

  @ApiProperty()
  @Prop({ min: 0 })
  weight: number;
}

export const ProductVariantSchema = SchemaFactory.createForClass(ProductVariant);

/**
 * Admin moderation state. Invariant: a product is only ever `isActive` once approved,
 * so every public query (which filters on isActive) automatically hides pending/rejected products.
 * Products without the field (created before moderation existed) count as approved.
 */
export enum ProductApprovalStatus {
  PENDING = 'pending',
  APPROVED = 'approved',
  REJECTED = 'rejected',
}

@Schema({ timestamps: true })
export class Product {
  @ApiProperty({ type: String })
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  vendorId: Types.ObjectId | User;

  @ApiProperty()
  @Prop({ required: true, trim: true })
  name: string;

  @ApiProperty()
  @Prop({ required: true, unique: true, lowercase: true })
  slug: string;

  @ApiProperty()
  @Prop({ required: true })
  description: string;

  @ApiProperty()
  @Prop()
  shortDescription: string;

  @ApiProperty()
  @Prop()
  brand: string;

  @ApiProperty({ type: String })
  @Prop({ type: String, required: true })
  categoryId: string;

  @ApiProperty({ type: String })
  @Prop({ type: String })
  subcategoryId: string;

  @ApiProperty()
  @Prop({ required: true, min: 0 })
  price: number;

  @ApiProperty()
  @Prop({ min: 0 })
  originalPrice: number;

  @ApiProperty()
  @Prop({ min: 0, max: 100, default: 0 })
  discount: number;

  @ApiProperty()
  @Prop({ default: 'CFA' })
  currency: string;

  @ApiProperty({ type: [String] })
  @Prop({ type: [String], default: [] })
  images: string[];

  @ApiProperty()
  @Prop()
  mainImage: string;

  @ApiProperty()
  @Prop({ required: true, unique: true })
  sku: string;

  @ApiProperty()
  @Prop({ required: true, min: 0, default: 0 })
  stock: number;

  @ApiProperty()
  @Prop({ default: 10 })
  lowStockThreshold: number;

  @ApiProperty({ type: [ProductAttribute] })
  @Prop({ type: [ProductAttribute], default: [] })
  attributes: ProductAttribute[];

  @ApiProperty({ type: [String] })
  @Prop({ type: [String], default: [] })
  tags: string[];

  @ApiProperty()
  @Prop({ default: false })
  isFeatured: boolean;

  @ApiProperty()
  @Prop({ default: true })
  isActive: boolean;

  @ApiProperty({ enum: ProductApprovalStatus })
  @Prop({
    type: String,
    enum: Object.values(ProductApprovalStatus),
    default: ProductApprovalStatus.APPROVED,
    index: true,
  })
  approvalStatus: ProductApprovalStatus;

  @ApiProperty({ required: false, description: 'Why the admin rejected the product' })
  @Prop()
  rejectionReason?: string;

  @ApiProperty({ required: false })
  @Prop()
  reviewedAt?: Date;

  @ApiProperty()
  @Prop({ default: 0, min: 0, max: 5 })
  rating: number;

  @ApiProperty()
  @Prop({ default: 0, min: 0 })
  reviewCount: number;

  @ApiProperty()
  @Prop({ default: 0, min: 0 })
  totalSales: number;

  @ApiProperty()
  @Prop({ min: 0 })
  weight: number;

  @ApiProperty({ type: ProductDimensions })
  @Prop({ type: ProductDimensions })
  dimensions: ProductDimensions;

  @ApiProperty({ type: ProductSEO })
  @Prop({ type: ProductSEO })
  seo: ProductSEO;

  @ApiProperty({ description: 'Whether this product has variants' })
  @Prop({ default: false })
  hasVariants: boolean;

  @ApiProperty({ type: [ProductVariant], description: 'Product variants (size, color, etc.)' })
  @Prop({ type: [ProductVariantSchema], default: [] })
  variants: ProductVariant[];

  @ApiProperty({ type: [String], description: 'Available variant options (e.g., ["size", "color"])' })
  @Prop({ type: [String], default: [] })
  variantOptions: string[];

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export type ProductDocument = Product & Document;
export const ProductSchema = SchemaFactory.createForClass(Product);

// Indexes (slug has unique: true in @Prop, so no duplicate index)
ProductSchema.index({ name: 'text', description: 'text', tags: 'text' });
ProductSchema.index({ vendorId: 1 });
ProductSchema.index({ categoryId: 1 });
ProductSchema.index({ price: 1 });
ProductSchema.index({ rating: -1 });
ProductSchema.index({ createdAt: -1 });
ProductSchema.index({ isFeatured: 1, isActive: 1 });

// Virtual for in stock
ProductSchema.virtual('inStock').get(function () {
  return this.stock > 0;
});

// Virtual for low stock
ProductSchema.virtual('isLowStock').get(function () {
  return this.stock > 0 && this.stock <= this.lowStockThreshold;
});

ProductSchema.set('toJSON', { virtuals: true });
ProductSchema.set('toObject', { virtuals: true });
