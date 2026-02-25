import { INestApplicationContext } from '@nestjs/common';
import { Model } from 'mongoose';
import { getModelToken } from '@nestjs/mongoose';
import { Category } from '../modules/categories/schemas/category.schema';
import { Types } from 'mongoose';

interface SubcategoryInput {
  name: string;
  slug: string;
  description: string;
  order: number;
}

interface CategoryInput {
  name: string;
  slug: string;
  icon: string;
  description: string;
  order: number;
  subcategories: SubcategoryInput[];
}

const categoriesData: CategoryInput[] = [
  {
    name: 'Electronics',
    slug: 'electronics',
    icon: 'Smartphone',
    description: 'Electronic devices, gadgets, and accessories',
    order: 0,
    subcategories: [
      { name: 'Smartphones', slug: 'smartphones', description: 'Mobile phones and accessories', order: 0 },
      { name: 'Laptops & Computers', slug: 'laptops-computers', description: 'Laptops, desktops, and peripherals', order: 1 },
      { name: 'TVs & Monitors', slug: 'tvs-monitors', description: 'Televisions, monitors, and displays', order: 2 },
      { name: 'Audio & Headphones', slug: 'audio-headphones', description: 'Speakers, headphones, and sound systems', order: 3 },
      { name: 'Gaming', slug: 'gaming', description: 'Consoles, games, and gaming accessories', order: 4 },
      { name: 'Cameras & Photography', slug: 'cameras-photography', description: 'Cameras, lenses, and photo accessories', order: 5 },
      { name: 'Tablets & E-Readers', slug: 'tablets-ereaders', description: 'Tablets and e-readers', order: 6 },
      { name: 'Wearable Tech', slug: 'wearable-tech', description: 'Smartwatches, fitness trackers, and VR', order: 7 },
      { name: 'Computer Accessories', slug: 'computer-accessories', description: 'Keyboards, mice, cables, and adapters', order: 8 },
      { name: 'Networking', slug: 'networking', description: 'Routers, modems, and networking equipment', order: 9 },
    ],
  },
  {
    name: 'Fashion',
    slug: 'fashion',
    icon: 'ShirtIcon',
    description: 'Clothing, shoes, and accessories for all',
    order: 1,
    subcategories: [
      { name: "Women's Clothing", slug: 'womens-clothing', description: 'Dresses, tops, pants, and more', order: 0 },
      { name: "Men's Clothing", slug: 'mens-clothing', description: 'Shirts, pants, suits, and more', order: 1 },
      { name: "Kids' Clothing", slug: 'kids-clothing', description: 'Clothing for children and babies', order: 2 },
      { name: 'Shoes', slug: 'shoes', description: 'Footwear for men, women, and kids', order: 3 },
      { name: 'Bags & Luggage', slug: 'bags-luggage', description: 'Handbags, backpacks, and travel bags', order: 4 },
      { name: 'Jewelry', slug: 'jewelry', description: 'Necklaces, rings, bracelets, and earrings', order: 5 },
      { name: 'Watches', slug: 'watches', description: 'Men and women watches', order: 6 },
      { name: 'Sunglasses & Eyewear', slug: 'sunglasses-eyewear', description: 'Sunglasses and optical frames', order: 7 },
      { name: 'Traditional Wear', slug: 'traditional-wear', description: 'African and cultural traditional clothing', order: 8 },
    ],
  },
  {
    name: 'Home & Garden',
    slug: 'home-garden',
    icon: 'Home',
    description: 'Furniture, decor, and garden essentials',
    order: 2,
    subcategories: [
      { name: 'Furniture', slug: 'furniture', description: 'Living room, bedroom, and office furniture', order: 0 },
      { name: 'Kitchen & Dining', slug: 'kitchen-dining', description: 'Cookware, utensils, and tableware', order: 1 },
      { name: 'Bedding & Bath', slug: 'bedding-bath', description: 'Sheets, towels, and bathroom essentials', order: 2 },
      { name: 'Home Decor', slug: 'home-decor', description: 'Art, lighting, and decorative items', order: 3 },
      { name: 'Garden & Outdoor', slug: 'garden-outdoor', description: 'Garden tools, plants, and outdoor furniture', order: 4 },
      { name: 'Lighting', slug: 'lighting', description: 'Ceiling lights, lamps, and smart lighting', order: 5 },
      { name: 'Storage & Organization', slug: 'storage-organization', description: 'Shelves, bins, and organization solutions', order: 6 },
      { name: 'Home Appliances', slug: 'home-appliances', description: 'Refrigerators, washers, and small appliances', order: 7 },
      { name: 'Cleaning Supplies', slug: 'cleaning-supplies', description: 'Detergents, mops, and cleaning tools', order: 8 },
    ],
  },
  {
    name: 'Automotive',
    slug: 'automotive',
    icon: 'Car',
    description: 'Car parts, accessories, and vehicle care',
    order: 3,
    subcategories: [
      { name: 'Car Parts', slug: 'car-parts', description: 'Engine parts, brakes, and filters', order: 0 },
      { name: 'Car Accessories', slug: 'car-accessories', description: 'Seat covers, floor mats, and organizers', order: 1 },
      { name: 'Car Electronics', slug: 'car-electronics', description: 'GPS, dash cams, and car audio', order: 2 },
      { name: 'Tires & Wheels', slug: 'tires-wheels', description: 'Tires, rims, and wheel accessories', order: 3 },
      { name: 'Motorcycle Parts', slug: 'motorcycle-parts', description: 'Motorcycle parts and accessories', order: 4 },
      { name: 'Car Care', slug: 'car-care', description: 'Cleaning, wax, and maintenance products', order: 5 },
      { name: 'Tools & Equipment', slug: 'auto-tools-equipment', description: 'Automotive tools and diagnostic equipment', order: 6 },
    ],
  },
  {
    name: 'Sports & Outdoors',
    slug: 'sports-outdoors',
    icon: 'Dumbbell',
    description: 'Sports equipment, fitness gear, and outdoor adventures',
    order: 4,
    subcategories: [
      { name: 'Fitness & Gym', slug: 'fitness-gym', description: 'Weights, machines, and workout accessories', order: 0 },
      { name: 'Outdoor Recreation', slug: 'outdoor-recreation', description: 'Camping, hiking, and outdoor gear', order: 1 },
      { name: 'Team Sports', slug: 'team-sports', description: 'Football, basketball, and team equipment', order: 2 },
      { name: 'Cycling', slug: 'cycling', description: 'Bicycles, parts, and cycling gear', order: 3 },
      { name: 'Water Sports', slug: 'water-sports', description: 'Swimming, surfing, and water gear', order: 4 },
      { name: 'Sportswear', slug: 'sportswear', description: 'Athletic clothing and footwear', order: 5 },
      { name: 'Yoga & Wellness', slug: 'yoga-wellness', description: 'Yoga mats, blocks, and wellness items', order: 6 },
    ],
  },
  {
    name: 'Books & Media',
    slug: 'books-media',
    icon: 'Book',
    description: 'Books, movies, music, and educational content',
    order: 5,
    subcategories: [
      { name: 'Books', slug: 'books', description: 'Fiction, non-fiction, and educational books', order: 0 },
      { name: 'E-Books', slug: 'ebooks', description: 'Digital books and publications', order: 1 },
      { name: 'Movies & TV', slug: 'movies-tv', description: 'DVDs, Blu-rays, and streaming', order: 2 },
      { name: 'Music', slug: 'music', description: 'CDs, vinyl, and instruments', order: 3 },
      { name: 'Stationery', slug: 'stationery', description: 'Pens, notebooks, and office supplies', order: 4 },
      { name: 'Educational', slug: 'educational', description: 'Textbooks, courses, and learning materials', order: 5 },
    ],
  },
  {
    name: 'Health & Beauty',
    slug: 'health-beauty',
    icon: 'Grid3X3',
    description: 'Skincare, makeup, health products, and personal care',
    order: 6,
    subcategories: [
      { name: 'Skincare', slug: 'skincare', description: 'Cleansers, moisturizers, and treatments', order: 0 },
      { name: 'Makeup', slug: 'makeup', description: 'Foundation, lipstick, and cosmetics', order: 1 },
      { name: 'Hair Care', slug: 'hair-care', description: 'Shampoo, conditioner, and styling', order: 2 },
      { name: 'Fragrance', slug: 'fragrance', description: 'Perfumes and colognes', order: 3 },
      { name: 'Personal Care', slug: 'personal-care', description: 'Hygiene and grooming essentials', order: 4 },
      { name: 'Health & Wellness', slug: 'health-wellness', description: 'Vitamins, supplements, and medical devices', order: 5 },
      { name: 'Natural & Organic', slug: 'natural-organic', description: 'Natural and organic beauty products', order: 6 },
    ],
  },
  {
    name: 'Baby & Kids',
    slug: 'baby-kids',
    icon: 'Grid3X3',
    description: 'Everything for babies, toddlers, and children',
    order: 7,
    subcategories: [
      { name: 'Baby Gear', slug: 'baby-gear', description: 'Strollers, car seats, and carriers', order: 0 },
      { name: 'Diapers & Feeding', slug: 'diapers-feeding', description: 'Diapers, bottles, and baby food', order: 1 },
      { name: 'Toys & Games', slug: 'toys-games', description: 'Toys, puzzles, and board games', order: 2 },
      { name: 'Kids Furniture', slug: 'kids-furniture', description: 'Cribs, beds, and kids room furniture', order: 3 },
      { name: 'School Supplies', slug: 'school-supplies', description: 'Backpacks, books, and school essentials', order: 4 },
    ],
  },
  {
    name: 'Groceries & Food',
    slug: 'groceries-food',
    icon: 'Grid3X3',
    description: 'Fresh produce, packaged foods, and beverages',
    order: 8,
    subcategories: [
      { name: 'Fresh Produce', slug: 'fresh-produce', description: 'Fruits, vegetables, and herbs', order: 0 },
      { name: 'Packaged Foods', slug: 'packaged-foods', description: 'Canned goods, snacks, and cereals', order: 1 },
      { name: 'Beverages', slug: 'beverages', description: 'Water, juices, sodas, and tea', order: 2 },
      { name: 'Dairy & Eggs', slug: 'dairy-eggs', description: 'Milk, cheese, yogurt, and eggs', order: 3 },
      { name: 'Meat & Seafood', slug: 'meat-seafood', description: 'Fresh and frozen meats and fish', order: 4 },
      { name: 'African Spices & Condiments', slug: 'african-spices-condiments', description: 'Local spices, sauces, and condiments', order: 5 },
    ],
  },
  {
    name: 'Phones & Accessories',
    slug: 'phones-accessories',
    icon: 'Smartphone',
    description: 'Phone cases, chargers, and mobile accessories',
    order: 9,
    subcategories: [
      { name: 'Phone Cases', slug: 'phone-cases', description: 'Protective cases and covers', order: 0 },
      { name: 'Chargers & Cables', slug: 'chargers-cables', description: 'Charging cables, adapters, and power banks', order: 1 },
      { name: 'Screen Protectors', slug: 'screen-protectors', description: 'Tempered glass and screen films', order: 2 },
      { name: 'Phone Holders', slug: 'phone-holders', description: 'Car mounts, stands, and grips', order: 3 },
      { name: 'Bluetooth Devices', slug: 'bluetooth-devices', description: 'Earbuds, speakers, and Bluetooth accessories', order: 4 },
    ],
  },
];

export async function seedCategories(app: INestApplicationContext): Promise<void> {
  const categoryModel = app.get<Model<Category>>(getModelToken(Category.name));

  const existingCount = await categoryModel.countDocuments();
  if (existingCount > 0) {
    console.log(`   Found ${existingCount} categories. Clearing to re-seed...`);
    await categoryModel.deleteMany({});
  }

  let totalCreated = 0;

  for (const catData of categoriesData) {
    const root = await categoryModel.create({
      name: catData.name,
      slug: catData.slug,
      description: catData.description,
      icon: catData.icon,
      order: catData.order,
      parentId: null,
      isActive: true,
      productCount: 0,
    });
    totalCreated++;
    console.log(`   ✅ ${catData.name} (root)`);

    for (const sub of catData.subcategories) {
      await categoryModel.create({
        name: sub.name,
        slug: sub.slug,
        description: sub.description,
        parentId: root._id as Types.ObjectId,
        order: sub.order,
        isActive: true,
        productCount: 0,
      });
      totalCreated++;
      console.log(`      └─ ${sub.name}`);
    }
  }

  console.log(`\n   Categories seed: ${totalCreated} created (${categoriesData.length} roots + subcategories).\n`);
}
