import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import slugify from 'slugify';
import { Category, CategoryDocument } from './schemas/category.schema';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';
import { CacheService } from '../../common/cache/cache.service';

@Injectable()
export class CategoriesService {
  constructor(
    @InjectModel(Category.name) private categoryModel: Model<CategoryDocument>,
    private readonly cacheService: CacheService,
  ) {}

  async create(createCategoryDto: CreateCategoryDto): Promise<CategoryDocument> {
    const { name, parentId, ...rest } = createCategoryDto;

    // Generate slug
    const baseSlug = slugify(name, { lower: true, strict: true });
    let slug = baseSlug;
    let counter = 1;

    // Ensure unique slug
    while (await this.categoryModel.findOne({ slug })) {
      slug = `${baseSlug}-${counter}`;
      counter++;
    }

    // Validate parent category if provided
    if (parentId) {
      const parentCategory = await this.categoryModel.findById(parentId);
      if (!parentCategory) {
        throw new NotFoundException('Parent category not found');
      }
    }

    const category = await this.categoryModel.create({
      name,
      slug,
      parentId: parentId ? new Types.ObjectId(parentId) : null,
      ...rest,
    });

    await this.cacheService.invalidateCategories();
    return category;
  }

  async findAll(includeInactive = false): Promise<CategoryDocument[]> {
    const filter = includeInactive ? {} : { isActive: true };
    return this.categoryModel
      .find(filter)
      .populate('parentId', 'name slug')
      .sort({ order: 1, name: 1 })
      .exec();
  }

  async findRootCategories(): Promise<CategoryDocument[]> {
    return this.categoryModel
      .find({ parentId: null, isActive: true })
      .sort({ order: 1, name: 1 })
      .exec();
  }

  async findBySlug(slug: string): Promise<CategoryDocument> {
    const category = await this.categoryModel
      .findOne({ slug, isActive: true })
      .populate('parentId', 'name slug')
      .exec();

    if (!category) {
      throw new NotFoundException('Category not found');
    }

    return category;
  }

  async findById(id: string): Promise<CategoryDocument> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid category ID');
    }

    const category = await this.categoryModel
      .findById(id)
      .populate('parentId', 'name slug')
      .exec();

    if (!category) {
      throw new NotFoundException('Category not found');
    }

    return category;
  }

  async findSubcategories(parentId: string): Promise<CategoryDocument[]> {
    if (!Types.ObjectId.isValid(parentId)) {
      throw new BadRequestException('Invalid category ID');
    }

    return this.categoryModel
      .find({ parentId: new Types.ObjectId(parentId), isActive: true })
      .sort({ order: 1, name: 1 })
      .exec();
  }

  async getCategoryTree(): Promise<any[]> {
    return this.cacheService.getOrSet(
      'categories:tree',
      async () => {
        const categories = await this.categoryModel
          .find({ isActive: true })
          .sort({ order: 1, name: 1 })
          .lean()
          .exec();
        return this.buildTree(categories);
      },
      3600,
    );
  }

  private buildTree(categories: any[], parentId: string | null = null): any[] {
    const tree: any[] = [];

    for (const category of categories) {
      const catParentId = category.parentId?.toString() || null;
      if (catParentId === parentId) {
        const children = this.buildTree(categories, category._id.toString());
        tree.push({
          ...category,
          children: children.length > 0 ? children : undefined,
        });
      }
    }

    return tree;
  }

  async update(
    id: string,
    updateCategoryDto: UpdateCategoryDto,
  ): Promise<CategoryDocument> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid category ID');
    }

    const category = await this.categoryModel.findById(id);
    if (!category) {
      throw new NotFoundException('Category not found');
    }

    const { name, parentId, ...rest } = updateCategoryDto;

    const updateData: any = { ...rest };

    // Update slug if name changed
    if (name && name !== category.name) {
      const baseSlug = slugify(name, { lower: true, strict: true });
      let slug = baseSlug;
      let counter = 1;

      while (await this.categoryModel.findOne({ slug, _id: { $ne: id } })) {
        slug = `${baseSlug}-${counter}`;
        counter++;
      }

      updateData.name = name;
      updateData.slug = slug;
    }

    // Validate and update parent category
    if (parentId !== undefined) {
      if (parentId === id) {
        throw new BadRequestException('Category cannot be its own parent');
      }

      if (parentId) {
        const parentCategory = await this.categoryModel.findById(parentId);
        if (!parentCategory) {
          throw new NotFoundException('Parent category not found');
        }

        // Check for circular reference
        let currentParent = parentCategory;
        while (currentParent.parentId) {
          if (currentParent.parentId.toString() === id) {
            throw new BadRequestException('Circular category reference detected');
          }
          currentParent = await this.categoryModel.findById(currentParent.parentId);
          if (!currentParent) break;
        }

        updateData.parentId = new Types.ObjectId(parentId);
      } else {
        updateData.parentId = null;
      }
    }

    const updatedCategory = await this.categoryModel
      .findByIdAndUpdate(id, updateData, { new: true })
      .populate('parentId', 'name slug')
      .exec();

    await this.cacheService.invalidateCategories();
    return updatedCategory;
  }

  async remove(id: string): Promise<{ message: string }> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid category ID');
    }

    const category = await this.categoryModel.findById(id);
    if (!category) {
      throw new NotFoundException('Category not found');
    }

    // Check if category has subcategories
    const hasSubcategories = await this.categoryModel.exists({
      parentId: new Types.ObjectId(id),
    });

    if (hasSubcategories) {
      throw new ConflictException(
        'Cannot delete category with subcategories. Delete subcategories first or reassign them.',
      );
    }

    // Check if category has products (would need to inject ProductModel for this)
    // For now, we'll soft delete by setting isActive to false
    await this.categoryModel.findByIdAndUpdate(id, { isActive: false });
    await this.cacheService.invalidateCategories();

    return { message: 'Category deactivated successfully' };
  }

  async updateProductCount(categoryId: string, increment: number): Promise<void> {
    await this.categoryModel.findByIdAndUpdate(categoryId, {
      $inc: { productCount: increment },
    });
  }
}
