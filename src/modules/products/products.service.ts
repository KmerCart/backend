import { Injectable, NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Product, ProductVariant } from './schemas/product.schema';
import { Category } from '../categories/schemas/category.schema';
import { CreateVariantDto, UpdateVariantDto } from './dto/variant.dto';
import { CacheService } from '../../common/cache/cache.service';
import { escapeRegex } from '../../common/utils/escape-regex';

/** Maximum items per page to prevent heavy queries */
const MAX_PAGE_LIMIT = 100;

export interface SearchFilters {
  page?: number;
  limit?: number;
  search?: string;
  category?: string;
  subcategory?: string;
  minPrice?: number;
  maxPrice?: number;
  minRating?: number;
  inStock?: boolean;
  vendor?: string;
  tags?: string[];
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  featured?: boolean;
}

/** Only these fields may be used for sorting (user input picks one) */
const SORTABLE_FIELDS = ['createdAt', 'price', 'rating', 'totalSales', 'name', 'reviewCount', 'updatedAt'];

@Injectable()
export class ProductsService {
  constructor(
    @InjectModel(Product.name) private productModel: Model<Product>,
    @InjectModel(Category.name) private categoryModel: Model<Category>,
    private readonly cacheService: CacheService,
  ) {}

  /**
   * Get all active products with advanced filtering
   */
  async getAllProducts(query: SearchFilters) {
    const {
      page = 1,
      limit: rawLimit = 20,
      search,
      category,
      subcategory,
      minPrice,
      maxPrice,
      minRating,
      inStock,
      vendor,
      tags,
      sortBy = 'createdAt',
      sortOrder = 'desc',
      featured,
    } = query;
    const limit = Math.min(MAX_PAGE_LIMIT, Math.max(1, rawLimit));

    const filter: any = { isActive: true };

    // Search filter
    if (search) {
      filter.$or = [
        { name: { $regex: escapeRegex(search), $options: 'i' } },
        { description: { $regex: escapeRegex(search), $options: 'i' } },
        { tags: { $in: [new RegExp(escapeRegex(search), 'i')] } },
      ];
    }

    // Category filter
    if (category) {
      filter.categoryId = category;
    }

    // Subcategory filter
    if (subcategory) {
      filter.subcategoryId = subcategory;
    }

    // Price range filter
    if (minPrice !== undefined || maxPrice !== undefined) {
      filter.price = {};
      if (minPrice !== undefined) filter.price.$gte = minPrice;
      if (maxPrice !== undefined) filter.price.$lte = maxPrice;
    }

    // Rating filter
    if (minRating !== undefined) {
      filter.rating = { $gte: minRating };
    }

    // In stock filter
    if (inStock === true) {
      filter.stock = { $gt: 0 };
    }

    // Vendor filter
    if (vendor) {
      filter.vendorId = new Types.ObjectId(vendor);
    }

    // Tags filter
    if (tags && tags.length > 0) {
      filter.tags = { $in: tags };
    }

    // Featured filter
    if (featured !== undefined) {
      filter.isFeatured = featured;
    }

    // Calculate pagination
    const skip = (page - 1) * limit;

    // Sort options
    const sort: any = {};
    sort[SORTABLE_FIELDS.includes(sortBy) ? sortBy : 'createdAt'] = sortOrder === 'asc' ? 1 : -1;

    // Execute query
    const [products, total] = await Promise.all([
      this.productModel
        .find(filter)
        .populate('vendorId', 'firstName lastName vendorProfile')
        .sort(sort)
        .skip(skip)
        .limit(limit)
        .lean()
        .exec(),
      this.productModel.countDocuments(filter),
    ]);

    return {
      products,
      pagination: {
        total,
        page,
        limit,
        pages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Advanced search with faceted filters
   */
  async searchWithFacets(query: SearchFilters) {
    const baseFilter: any = { isActive: true };

    // Apply search filter
    if (query.search) {
      baseFilter.$or = [
        { name: { $regex: escapeRegex(query.search), $options: 'i' } },
        { description: { $regex: escapeRegex(query.search), $options: 'i' } },
        { tags: { $in: [new RegExp(escapeRegex(query.search), 'i')] } },
      ];
    }

    // Get products with all filters applied
    const products = await this.getAllProducts(query);

    // Get facets (available filters based on base search)
    const facets = await this.productModel.aggregate([
      { $match: baseFilter },
      {
        $facet: {
          categories: [
            { $group: { _id: '$categoryId', count: { $sum: 1 } } },
            { $sort: { count: -1 } },
            { $limit: 20 },
          ],
          priceRange: [
            {
              $group: {
                _id: null,
                minPrice: { $min: '$price' },
                maxPrice: { $max: '$price' },
                avgPrice: { $avg: '$price' },
              },
            },
          ],
          ratings: [
            {
              $bucket: {
                groupBy: '$rating',
                boundaries: [0, 1, 2, 3, 4, 5],
                default: 5,
                output: { count: { $sum: 1 } },
              },
            },
          ],
          tags: [
            { $unwind: '$tags' },
            { $group: { _id: '$tags', count: { $sum: 1 } } },
            { $sort: { count: -1 } },
            { $limit: 20 },
          ],
          vendors: [
            { $group: { _id: '$vendorId', count: { $sum: 1 } } },
            { $sort: { count: -1 } },
            { $limit: 10 },
          ],
          stockStatus: [
            {
              $group: {
                _id: { $cond: [{ $gt: ['$stock', 0] }, 'in_stock', 'out_of_stock'] },
                count: { $sum: 1 },
              },
            },
          ],
        },
      },
    ]);

    // Populate category names
    const categoryIds = facets[0]?.categories.map((c: any) => c._id) || [];
    const categories = await this.categoryModel
      .find({ _id: { $in: categoryIds } })
      .select('name slug')
      .lean();

    const categoryMap = new Map(categories.map((c: any) => [c._id.toString(), c]));

    const enrichedCategories = facets[0]?.categories.map((c: any) => ({
      ...c,
      category: categoryMap.get(c._id?.toString()),
    })) || [];

    return {
      ...products,
      facets: {
        categories: enrichedCategories,
        priceRange: facets[0]?.priceRange[0] || { minPrice: 0, maxPrice: 0 },
        ratings: facets[0]?.ratings || [],
        tags: facets[0]?.tags || [],
        vendors: facets[0]?.vendors || [],
        stockStatus: facets[0]?.stockStatus || [],
      },
    };
  }

  /**
   * Get a single product by ID (cached)
   */
  async getProductById(id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Invalid product ID');
    }

    const product = await this.cacheService.getOrSet(
      `product:${id}`,
      async () => {
        const p = await this.productModel
          .findOne({ _id: id, isActive: true })
          .populate('vendorId', 'businessName rating businessDescription')
          .lean()
          .exec();
        if (!p) throw new NotFoundException('Product not found');
        return p;
      },
      1800,
    );
    return product;
  }

  /**
   * Get a single product by slug (cached)
   */
  async getProductBySlug(slug: string) {
    const product = await this.cacheService.getOrSet(
      `product:slug:${slug}`,
      async () => {
        const p = await this.productModel
          .findOne({ slug, isActive: true })
          .populate('vendorId', 'businessName rating businessDescription')
          .lean()
          .exec();
        if (!p) throw new NotFoundException('Product not found');
        return p;
      },
      1800,
    );
    return product;
  }

  /**
   * Get featured products for homepage (cached)
   */
  async getFeaturedProducts(limit: number = 8) {
    return this.cacheService.getOrSet(
      `products:featured:${limit}`,
      async () => {
        return this.productModel
          .find({ isActive: true, isFeatured: true })
          .populate('vendorId', 'businessName rating')
          .sort({ createdAt: -1 })
          .limit(limit)
          .lean()
          .exec();
      },
      600,
    );
  }

  /**
   * Get products by category
   */
  async getProductsByCategory(
    categoryId: string,
    options: {
      page?: number;
      limit?: number;
      sortBy?: string;
      sortOrder?: 'asc' | 'desc';
    } = {},
  ) {
    const { page = 1, limit: rawLimit = 20, sortBy = 'createdAt', sortOrder = 'desc' } = options;
    const limit = Math.min(MAX_PAGE_LIMIT, Math.max(1, rawLimit));

    const filter = {
      categoryId: categoryId,
      isActive: true,
    };

    const skip = (page - 1) * limit;
    const sort: any = {};
    sort[SORTABLE_FIELDS.includes(sortBy) ? sortBy : 'createdAt'] = sortOrder === 'asc' ? 1 : -1;

    const [products, total] = await Promise.all([
      this.productModel
        .find(filter)
        .populate('vendorId', 'businessName rating')
        .sort(sort)
        .skip(skip)
        .limit(limit)
        .lean()
        .exec(),
      this.productModel.countDocuments(filter),
    ]);

    return {
      products,
      pagination: {
        total,
        page,
        limit,
        pages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Get related products (same category, excluding current product)
   */
  async getRelatedProducts(productId: string, limit: number = 4) {
    if (!Types.ObjectId.isValid(productId)) {
      throw new NotFoundException('Invalid product ID');
    }

    const product = await this.productModel.findById(productId);
    if (!product) {
      throw new NotFoundException('Product not found');
    }

    const relatedProducts = await this.productModel
      .find({
        categoryId: product.categoryId,
        _id: { $ne: productId },
        isActive: true,
      })
      .populate('vendorId', 'businessName rating')
      .sort({ totalSales: -1, rating: -1 })
      .limit(limit)
      .lean()
      .exec();

    return relatedProducts;
  }

  /**
   * Search products with autocomplete
   */
  async searchProducts(searchTerm: string, limit: number = 10) {
    const products = await this.productModel
      .find(
        {
          $text: { $search: searchTerm },
          isActive: true,
        },
        { score: { $meta: 'textScore' } },
      )
      .sort({ score: { $meta: 'textScore' } })
      .limit(limit)
      .select('name slug mainImage price')
      .lean()
      .exec();

    return products;
  }

  /**
   * Get search suggestions (autocomplete)
   */
  async getSearchSuggestions(query: string, limit: number = 8) {
    if (!query || query.length < 2) {
      return { products: [], categories: [], tags: [] };
    }

    const searchRegex = new RegExp(escapeRegex(query), 'i');

    // Get matching products
    const products = await this.productModel
      .find({
        name: searchRegex,
        isActive: true,
      })
      .select('name slug mainImage price')
      .limit(limit)
      .lean()
      .exec();

    // Get matching categories
    const categories = await this.categoryModel
      .find({
        name: searchRegex,
        isActive: true,
      })
      .select('name slug image')
      .limit(5)
      .lean()
      .exec();

    // Get matching tags from products
    const tagResults = await this.productModel.aggregate([
      { $match: { isActive: true } },
      { $unwind: '$tags' },
      { $match: { tags: searchRegex } },
      { $group: { _id: '$tags', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 5 },
    ]);

    const tags = tagResults.map((t) => t._id);

    return {
      products,
      categories,
      tags,
    };
  }

  /**
   * Get popular/trending products
   */
  async getTrendingProducts(limit: number = 10) {
    const products = await this.productModel
      .find({ isActive: true, stock: { $gt: 0 } })
      .populate('vendorId', 'firstName lastName vendorProfile')
      .sort({ totalSales: -1, rating: -1 })
      .limit(limit)
      .lean()
      .exec();

    return products;
  }

  /**
   * Get new arrivals
   */
  async getNewArrivals(limit: number = 10) {
    const products = await this.productModel
      .find({ isActive: true, stock: { $gt: 0 } })
      .populate('vendorId', 'firstName lastName vendorProfile')
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean()
      .exec();

    return products;
  }

  /**
   * Get products on sale (with discount)
   */
  async getProductsOnSale(page: number = 1, limit: number = 20) {
    const skip = (page - 1) * limit;

    const filter = {
      isActive: true,
      discount: { $gt: 0 },
      stock: { $gt: 0 },
    };

    const [products, total] = await Promise.all([
      this.productModel
        .find(filter)
        .populate('vendorId', 'firstName lastName vendorProfile')
        .sort({ discount: -1 })
        .skip(skip)
        .limit(limit)
        .lean()
        .exec(),
      this.productModel.countDocuments(filter),
    ]);

    return {
      products,
      pagination: {
        total,
        page,
        limit,
        pages: Math.ceil(total / limit),
      },
    };
  }

  // ==================== VARIANT MANAGEMENT ====================

  /**
   * Only the product's own vendor or an admin may change its variants
   */
  async assertCanManageProduct(productId: string, user: { id: string; role: string }): Promise<void> {
    if (!Types.ObjectId.isValid(productId)) {
      throw new NotFoundException('Product not found');
    }
    const product = await this.productModel.findById(productId).select('vendorId').lean();
    if (!product) {
      throw new NotFoundException('Product not found');
    }
    if (user?.role === 'admin') return;
    if (user?.role !== 'vendor' || product.vendorId?.toString() !== user.id) {
      throw new ForbiddenException('You can only manage variants of your own products');
    }
  }

  /**
   * Add a variant to a product
   */
  async addVariant(productId: string, variantDto: CreateVariantDto): Promise<Product> {
    const product = await this.productModel.findById(productId);
    if (!product) {
      throw new NotFoundException('Product not found');
    }

    // Check for duplicate SKU
    const skuExists = product.variants?.some((v) => v.sku === variantDto.sku);
    if (skuExists) {
      throw new BadRequestException('Variant with this SKU already exists');
    }

    // Extract unique option names for variantOptions
    const optionNames = variantDto.options.map((o) => o.name);
    const existingOptions = product.variantOptions || [];
    const newOptions = [...new Set([...existingOptions, ...optionNames])];

    const variant = {
      _id: new Types.ObjectId(),
      ...variantDto,
      isActive: true,
    };

    const updated = await this.productModel.findByIdAndUpdate(
      productId,
      {
        $push: { variants: variant },
        $set: {
          hasVariants: true,
          variantOptions: newOptions,
        },
      },
      { new: true },
    );

    await this.cacheService.invalidateProduct(productId);
    await this.cacheService.invalidateProductListings();
    return updated;
  }

  /**
   * Add multiple variants to a product at once
   */
  async bulkCreateVariants(productId: string, variants: CreateVariantDto[]): Promise<Product> {
    const product = await this.productModel.findById(productId);
    if (!product) {
      throw new NotFoundException('Product not found');
    }

    // Check for duplicate SKUs within the request
    const skus = variants.map((v) => v.sku);
    if (new Set(skus).size !== skus.length) {
      throw new BadRequestException('Duplicate SKUs in request');
    }

    // Check for existing SKUs
    const existingSkus = product.variants?.map((v) => v.sku) || [];
    const conflictingSku = skus.find((sku) => existingSkus.includes(sku));
    if (conflictingSku) {
      throw new BadRequestException(`SKU ${conflictingSku} already exists`);
    }

    // Extract all unique option names
    const allOptionNames = variants.flatMap((v) => v.options.map((o) => o.name));
    const existingOptions = product.variantOptions || [];
    const newOptions = [...new Set([...existingOptions, ...allOptionNames])];

    const newVariants = variants.map((v) => ({
      _id: new Types.ObjectId(),
      ...v,
      isActive: true,
    }));

    const updated = await this.productModel.findByIdAndUpdate(
      productId,
      {
        $push: { variants: { $each: newVariants } },
        $set: {
          hasVariants: true,
          variantOptions: newOptions,
        },
      },
      { new: true },
    );

    await this.cacheService.invalidateProduct(productId);
    await this.cacheService.invalidateProductListings();
    return updated;
  }

  /**
   * Update a specific variant
   */
  async updateVariant(
    productId: string,
    variantId: string,
    updateDto: UpdateVariantDto,
  ): Promise<Product> {
    const product = await this.productModel.findById(productId);
    if (!product) {
      throw new NotFoundException('Product not found');
    }

    const variantIndex = product.variants?.findIndex(
      (v) => v._id.toString() === variantId,
    );

    if (variantIndex === undefined || variantIndex === -1) {
      throw new NotFoundException('Variant not found');
    }

    // Check for SKU conflict if updating SKU
    if (updateDto.sku) {
      const skuConflict = product.variants?.some(
        (v) => v.sku === updateDto.sku && v._id.toString() !== variantId,
      );
      if (skuConflict) {
        throw new BadRequestException('Another variant with this SKU already exists');
      }
    }

    // Build update object
    const updateFields: any = {};
    Object.keys(updateDto).forEach((key) => {
      updateFields[`variants.${variantIndex}.${key}`] = updateDto[key];
    });

    const updated = await this.productModel.findByIdAndUpdate(
      productId,
      { $set: updateFields },
      { new: true },
    );

    await this.cacheService.invalidateProduct(productId);
    await this.cacheService.invalidateProductListings();
    return updated;
  }

  /**
   * Delete a variant from a product
   */
  async deleteVariant(productId: string, variantId: string): Promise<Product> {
    const product = await this.productModel.findById(productId);
    if (!product) {
      throw new NotFoundException('Product not found');
    }

    const updated = await this.productModel.findByIdAndUpdate(
      productId,
      {
        $pull: { variants: { _id: new Types.ObjectId(variantId) } },
      },
      { new: true },
    );

    // If no variants left, update hasVariants flag
    if (updated.variants?.length === 0) {
      await this.productModel.findByIdAndUpdate(productId, {
        $set: { hasVariants: false, variantOptions: [] },
      });
    }

    await this.cacheService.invalidateProduct(productId);
    await this.cacheService.invalidateProductListings();
    return updated;
  }

  /**
   * Get variant by ID
   */
  async getVariant(productId: string, variantId: string): Promise<ProductVariant> {
    const product = await this.productModel.findById(productId);
    if (!product) {
      throw new NotFoundException('Product not found');
    }

    const variant = product.variants?.find((v) => v._id.toString() === variantId);
    if (!variant) {
      throw new NotFoundException('Variant not found');
    }

    return variant;
  }

  /**
   * Update variant stock (atomic operation)
   */
  async updateVariantStock(
    productId: string,
    variantId: string,
    quantity: number,
  ): Promise<ProductVariant | null> {
    const result = await this.productModel.findOneAndUpdate(
      {
        _id: productId,
        'variants._id': new Types.ObjectId(variantId),
        'variants.stock': { $gte: -quantity }, // Prevent negative stock
      },
      {
        $inc: { 'variants.$.stock': quantity },
      },
      { new: true },
    );

    if (!result) {
      return null;
    }

    return result.variants?.find((v) => v._id.toString() === variantId);
  }

  /**
   * Reserve variant stock (for checkout)
   */
  async reserveVariantStock(
    productId: string,
    variantId: string,
    quantity: number,
  ): Promise<boolean> {
    const result = await this.productModel.findOneAndUpdate(
      {
        _id: productId,
        'variants._id': new Types.ObjectId(variantId),
        'variants.stock': { $gte: quantity },
        'variants.isActive': true,
      },
      {
        $inc: { 'variants.$.stock': -quantity },
      },
      { new: true },
    );

    return !!result;
  }

  /**
   * Release variant stock (for failed checkout)
   */
  async releaseVariantStock(
    productId: string,
    variantId: string,
    quantity: number,
  ): Promise<void> {
    await this.productModel.findOneAndUpdate(
      {
        _id: productId,
        'variants._id': new Types.ObjectId(variantId),
      },
      {
        $inc: { 'variants.$.stock': quantity },
      },
    );
  }

  /**
   * Get total stock across all variants for a product
   */
  async getTotalVariantStock(productId: string): Promise<number> {
    const product = await this.productModel.findById(productId);
    if (!product) {
      throw new NotFoundException('Product not found');
    }

    if (!product.hasVariants || !product.variants?.length) {
      return product.stock;
    }

    return product.variants.reduce((total, v) => total + (v.stock || 0), 0);
  }

  /**
   * Find variant by options (e.g., find size=L, color=Red)
   */
  async findVariantByOptions(
    productId: string,
    options: { name: string; value: string }[],
  ): Promise<ProductVariant | null> {
    const product = await this.productModel.findById(productId);
    if (!product) {
      throw new NotFoundException('Product not found');
    }

    const variant = product.variants?.find((v) => {
      return options.every((opt) =>
        v.options.some((vo) => vo.name === opt.name && vo.value === opt.value),
      );
    });

    return variant || null;
  }
}
