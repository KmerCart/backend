import { INestApplicationContext } from '@nestjs/common';
import { Model } from 'mongoose';
import { getModelToken } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { Product } from '../modules/products/schemas/product.schema';
import { Category } from '../modules/categories/schemas/category.schema';
import { User } from '../modules/users/schemas/user.schema';
import { UserRole } from '../modules/users/schemas/user.schema';
import { productsSeedData } from './products-data';

const PLACEHOLDER_IMG = 'https://placehold.co/400x400?text=Product';

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export async function seedProducts(app: INestApplicationContext): Promise<void> {
  const productModel = app.get<Model<Product>>(getModelToken(Product.name));
  const categoryModel = app.get<Model<Category>>(getModelToken(Category.name));
  const userModel = app.get<Model<User>>(getModelToken(User.name));

  const categories = await categoryModel.find({}).lean();
  const slugToCategory = new Map<string, { _id: Types.ObjectId; parentId: Types.ObjectId | null }>();
  for (const c of categories) {
    slugToCategory.set((c as any).slug, {
      _id: (c as any)._id,
      parentId: (c as any).parentId ?? null,
    });
  }

  const vendors = await userModel.find({ role: UserRole.VENDOR }).select('_id').lean();
  if (vendors.length === 0) {
    console.log('   ⚠️  No vendors found. Run users seed first.');
    return;
  }

  const existingCount = await productModel.countDocuments();
  if (existingCount > 0) {
    console.log(`   Found ${existingCount} existing products. Clearing to re-seed...`);
    await productModel.deleteMany({});
  }

  let created = 0;
  let skipped = 0;

  for (let i = 0; i < productsSeedData.length; i++) {
    const p = productsSeedData[i];
    const subCat = slugToCategory.get(p.subcategorySlug);
    if (!subCat) {
      console.log(`   ⚠️  Subcategory not found: ${p.subcategorySlug}`);
      skipped++;
      continue;
    }
    const categoryId = (subCat.parentId ?? subCat._id).toString();
    const subcategoryId = subCat._id.toString();
    const vendorId = vendors[i % vendors.length]._id as Types.ObjectId;

    const baseSlug = slugify(p.name);
    const slug = `${baseSlug}-${i}`;
    const sku = `SKU-${String(i + 1).padStart(4, '0')}`;

    const mainImage = PLACEHOLDER_IMG;
    const images = [mainImage, PLACEHOLDER_IMG, PLACEHOLDER_IMG];

    await productModel.create({
      vendorId,
      name: p.name,
      slug,
      description: p.description,
      shortDescription: p.shortDescription,
      brand: p.brand,
      categoryId,
      subcategoryId,
      price: p.price,
      originalPrice: p.originalPrice ?? p.price,
      discount: p.discount ?? 0,
      currency: 'CFA',
      images,
      mainImage,
      sku,
      stock: p.stock,
      lowStockThreshold: p.lowStockThreshold ?? 10,
      tags: p.tags,
      isFeatured: p.isFeatured,
      isActive: true,
      rating: p.rating,
      reviewCount: p.reviewCount,
      totalSales: 0,
      weight: p.weight,
      hasVariants: false,
      variants: [],
      variantOptions: [],
    });
    created++;
    if ((i + 1) % 15 === 0) console.log(`   ... ${i + 1}/${productsSeedData.length} products`);
  }

  console.log(`\n   Products seed: ${created} created, ${skipped} skipped.`);
  console.log('   You can test filters: category, subcategory, minPrice, maxPrice, inStock, featured, minRating, sortBy.\n');
}
