/**
 * Product definitions for seeding. categorySlug + subcategorySlug are resolved to IDs at seed time.
 * Varied price, stock, rating, and featured to test all filters.
 */
export interface ProductSeedInput {
  categorySlug: string;
  subcategorySlug: string;
  name: string;
  description: string;
  shortDescription: string;
  brand: string;
  price: number;
  originalPrice?: number;
  discount?: number;
  stock: number;
  lowStockThreshold?: number;
  tags: string[];
  isFeatured: boolean;
  rating: number;
  reviewCount: number;
  weight?: number;
}

const PLACEHOLDER_IMG = 'https://placehold.co/400x400?text=Product';

function p(
  categorySlug: string,
  subcategorySlug: string,
  name: string,
  description: string,
  shortDescription: string,
  brand: string,
  price: number,
  stock: number,
  tags: string[],
  isFeatured: boolean,
  rating: number,
  reviewCount: number,
  overrides: Partial<ProductSeedInput> = {},
): ProductSeedInput {
  return {
    categorySlug,
    subcategorySlug,
    name,
    description,
    shortDescription,
    brand,
    price,
    originalPrice: price * 1.2,
    discount: 15,
    stock,
    lowStockThreshold: 10,
    tags,
    isFeatured,
    rating,
    reviewCount,
    weight: 0.5,
    ...overrides,
  };
}

export const productsSeedData: ProductSeedInput[] = [
  // ─── Electronics ─────────────────────────────────────────────────────────
  p('electronics', 'smartphones', 'Smartphone X Pro 128GB', 'High-end smartphone with 128GB storage, 5G, and triple camera.', 'Flagship phone, 128GB', 'TechBrand', 249000, 50, ['smartphone', '5g', 'android'], true, 4.8, 120),
  p('electronics', 'smartphones', 'Budget Phone A1', 'Affordable smartphone for everyday use.', 'Budget phone', 'ValueMobile', 45000, 200, ['budget', 'android'], false, 4.0, 89),
  p('electronics', 'smartphones', 'Smartphone X Pro 256GB', 'Same as Pro 128GB with 256GB storage.', 'Flagship 256GB', 'TechBrand', 299000, 0, ['smartphone', '5g'], false, 4.9, 45),
  p('electronics', 'laptops-computers', 'Ultrabook Pro 14"', 'Thin and light laptop, 14" FHD, 16GB RAM, 512GB SSD.', '14" laptop', 'TechBrand', 890000, 30, ['laptop', 'ultrabook'], true, 4.7, 210),
  p('electronics', 'laptops-computers', 'Gaming Laptop 15"', 'Gaming laptop with dedicated GPU, 144Hz display.', 'Gaming laptop', 'GameTech', 1200000, 15, ['gaming', 'laptop'], true, 4.5, 78),
  p('electronics', 'laptops-computers', 'Chromebook Edu', 'Affordable Chromebook for students.', 'Chromebook', 'ValueMobile', 180000, 80, ['chromebook', 'education'], false, 4.2, 156),
  p('electronics', 'tvs-monitors', '32" Smart TV', 'Full HD Smart TV with streaming apps.', '32" FHD Smart TV', 'ScreenCo', 185000, 40, ['tv', 'smart-tv'], false, 4.4, 92),
  p('electronics', 'tvs-monitors', '27" 4K Monitor', '27-inch 4K UHD monitor for work and design.', '27" 4K', 'ScreenCo', 320000, 25, ['monitor', '4k'], true, 4.8, 67),
  p('electronics', 'audio-headphones', 'Wireless Headphones Pro', 'Noise-cancelling over-ear headphones.', 'Noise-cancelling', 'SoundMax', 95000, 60, ['headphones', 'wireless'], true, 4.6, 134),
  p('electronics', 'audio-headphones', 'Bluetooth Speaker Mini', 'Portable Bluetooth speaker, waterproof.', 'Portable speaker', 'SoundMax', 35000, 120, ['speaker', 'bluetooth'], false, 4.3, 201),
  p('electronics', 'gaming', 'Game Console X', 'Latest game console with 1TB storage.', 'Console 1TB', 'GameTech', 450000, 20, ['console', 'gaming'], true, 4.9, 312),
  p('electronics', 'gaming', 'Wireless Gaming Mouse', 'RGB gaming mouse, 16000 DPI.', 'Gaming mouse', 'GameTech', 25000, 0, ['mouse', 'gaming'], false, 4.1, 88),
  p('electronics', 'computer-accessories', 'Mechanical Keyboard', 'RGB mechanical keyboard, Cherry MX style.', 'Mechanical KB', 'TechBrand', 55000, 45, ['keyboard', 'mechanical'], false, 4.5, 167),
  p('electronics', 'computer-accessories', 'USB-C Hub 7-in-1', '7-in-1 USB-C hub with HDMI and card reader.', 'USB-C Hub', 'TechBrand', 28000, 90, ['usb', 'adapter'], false, 4.0, 94),
  p('electronics', 'networking', 'Wi-Fi 6 Router', 'Dual-band Wi-Fi 6 router, gigabit ports.', 'Wi-Fi 6 Router', 'NetGear', 75000, 35, ['router', 'wifi'], true, 4.6, 56),
  // ─── Fashion ────────────────────────────────────────────────────────────
  p('fashion', 'womens-clothing', 'Summer Floral Dress', 'Light cotton dress with floral print.', 'Floral dress', 'FashionHub', 25000, 70, ['dress', 'summer'], true, 4.5, 89),
  p('fashion', 'womens-clothing', 'Classic Blazer', 'Office blazer in navy blue.', 'Navy blazer', 'FashionHub', 45000, 30, ['blazer', 'office'], false, 4.7, 45),
  p('fashion', 'mens-clothing', 'Cotton Polo Shirt', 'Breathable cotton polo, multiple colors.', 'Polo shirt', 'FashionHub', 15000, 150, ['polo', 'casual'], false, 4.3, 178),
  p('fashion', 'mens-clothing', 'Slim Fit Chinos', 'Slim fit chinos, durable cotton.', 'Chinos', 'FashionHub', 22000, 0, ['chinos', 'pants'], false, 4.2, 67),
  p('fashion', 'shoes', 'Running Shoes Lite', 'Lightweight running shoes for daily jogging.', 'Running shoes', 'SportStep', 65000, 40, ['shoes', 'running'], true, 4.6, 234),
  p('fashion', 'shoes', 'Leather Formal Shoes', 'Classic leather formal shoes for men.', 'Formal shoes', 'FashionHub', 48000, 25, ['shoes', 'formal'], false, 4.4, 89),
  p('fashion', 'bags-luggage', 'Travel Backpack 30L', 'Water-resistant travel backpack with laptop sleeve.', 'Travel backpack', 'TravelGear', 42000, 55, ['backpack', 'travel'], false, 4.5, 112),
  p('fashion', 'jewelry', 'Silver Pendant Necklace', 'Elegant silver pendant on chain.', 'Pendant necklace', 'FashionHub', 18000, 80, ['necklace', 'silver'], false, 4.8, 45),
  p('fashion', 'watches', 'Classic Analog Watch', 'Minimalist analog watch, leather strap.', 'Analog watch', 'TimeCo', 75000, 20, ['watch', 'analog'], true, 4.7, 78),
  // ─── Home & Garden ───────────────────────────────────────────────────────
  p('home-garden', 'furniture', 'Office Desk 120cm', 'Sturdy wooden desk with cable management.', 'Office desk', 'HomeCo', 125000, 15, ['desk', 'office'], false, 4.4, 34),
  p('home-garden', 'furniture', 'Bookshelf 5-Tier', '5-tier bookshelf in white.', 'Bookshelf', 'HomeCo', 85000, 25, ['bookshelf', 'storage'], false, 4.2, 56),
  p('home-garden', 'kitchen-dining', 'Non-Stick Frying Pan Set', 'Set of 3 non-stick pans.', 'Pan set', 'KitchenPro', 35000, 60, ['kitchen', 'pans'], false, 4.5, 123),
  p('home-garden', 'kitchen-dining', 'Ceramic Dinner Set 20pc', '20-piece ceramic dinner set.', 'Dinner set', 'HomeCo', 55000, 40, ['dinner', 'ceramic'], true, 4.6, 67),
  p('home-garden', 'bedding-bath', 'Cotton Sheet Set Queen', '100% cotton queen sheet set.', 'Sheet set', 'HomeCo', 28000, 70, ['sheets', 'cotton'], false, 4.3, 89),
  p('home-garden', 'home-decor', 'Wall Art Canvas Set', 'Set of 3 abstract canvas prints.', 'Wall art', 'DecorArt', 45000, 30, ['decor', 'canvas'], false, 4.1, 23),
  p('home-garden', 'lighting', 'LED Desk Lamp', 'Adjustable LED desk lamp with USB port.', 'Desk lamp', 'LightPro', 22000, 80, ['lamp', 'led'], false, 4.4, 145),
  p('home-garden', 'home-appliances', 'Blender 800W', '800W blender for smoothies and soups.', 'Blender', 'KitchenPro', 42000, 35, ['blender', 'appliance'], true, 4.5, 98),
  p('home-garden', 'cleaning-supplies', 'Mop and Bucket Set', 'Spinning mop with bucket.', 'Mop set', 'CleanHome', 15000, 100, ['mop', 'cleaning'], false, 4.0, 67),
  // ─── Automotive ─────────────────────────────────────────────────────────
  p('automotive', 'car-parts', 'Air Filter Universal', 'Universal replacement air filter.', 'Air filter', 'AutoParts', 12000, 200, ['filter', 'car'], false, 4.2, 156),
  p('automotive', 'car-accessories', 'Car Seat Cover Set', 'Universal front seat covers, black.', 'Seat covers', 'AutoParts', 25000, 45, ['seat', 'cover'], false, 4.3, 78),
  p('automotive', 'car-electronics', 'Dash Cam 1080p', 'Full HD dash cam with night vision.', 'Dash cam', 'AutoTech', 45000, 30, ['dashcam', 'camera'], true, 4.6, 112),
  p('automotive', 'car-care', 'Car Wax 500ml', 'Premium car wax for shine and protection.', 'Car wax', 'AutoCare', 8500, 120, ['wax', 'car-care'], false, 4.4, 89),
  // ─── Sports & Outdoors ──────────────────────────────────────────────────
  p('sports-outdoors', 'fitness-gym', 'Dumbbell Set 2x5kg', 'Pair of 5kg rubber dumbbells.', 'Dumbbells 5kg', 'SportPro', 35000, 40, ['dumbbell', 'gym'], false, 4.5, 134),
  p('sports-outdoors', 'fitness-gym', 'Yoga Mat 6mm', 'Non-slip yoga mat, 6mm thick.', 'Yoga mat', 'SportPro', 12000, 90, ['yoga', 'mat'], false, 4.6, 267),
  p('sports-outdoors', 'outdoor-recreation', 'Camping Tent 2-Person', 'Lightweight 2-person camping tent.', '2P tent', 'OutdoorGear', 95000, 20, ['tent', 'camping'], true, 4.4, 78),
  p('sports-outdoors', 'team-sports', 'Football Size 5', 'Official size 5 football.', 'Football', 'SportPro', 15000, 80, ['football', 'soccer'], false, 4.7, 234),
  p('sports-outdoors', 'sportswear', 'Running Shorts Men', 'Lightweight running shorts with pocket.', 'Running shorts', 'SportPro', 18000, 60, ['shorts', 'running'], false, 4.3, 89),
  // ─── Books & Media ──────────────────────────────────────────────────────
  p('books-media', 'books', 'Programming Guide 2024', 'Comprehensive programming guide book.', 'Programming book', 'BookHaven', 25000, 50, ['book', 'programming'], false, 4.8, 45),
  p('books-media', 'books', 'Fiction Novel Bestseller', 'Bestselling fiction novel, paperback.', 'Fiction novel', 'BookHaven', 12000, 0, ['fiction', 'novel'], false, 4.2, 178),
  p('books-media', 'stationery', 'Notebook Set 3pk', 'Set of 3 A5 ruled notebooks.', 'Notebooks', 'BookHaven', 5000, 200, ['notebook', 'stationery'], false, 4.4, 312),
  p('books-media', 'stationery', 'Ballpoint Pen Pack 10', 'Pack of 10 blue ballpoint pens.', 'Pens', 'BookHaven', 3000, 500, ['pens', 'stationery'], false, 4.0, 456),
  // ─── Health & Beauty ────────────────────────────────────────────────────
  p('health-beauty', 'skincare', 'Moisturizing Face Cream', 'Daily face cream for all skin types.', 'Face cream', 'GlowBeauty', 18000, 80, ['skincare', 'moisturizer'], true, 4.6, 189),
  p('health-beauty', 'skincare', 'Cleansing Foam 150ml', 'Gentle cleansing foam for face.', 'Cleanser', 'GlowBeauty', 12000, 100, ['skincare', 'cleanser'], false, 4.5, 234),
  p('health-beauty', 'makeup', 'Lipstick Set 5 Shades', 'Set of 5 long-lasting lipstick shades.', 'Lipstick set', 'GlowBeauty', 22000, 45, ['makeup', 'lipstick'], false, 4.4, 78),
  p('health-beauty', 'hair-care', 'Shampoo & Conditioner Set', 'Hydrating shampoo and conditioner 400ml each.', 'Hair set', 'GlowBeauty', 15000, 70, ['hair', 'shampoo'], false, 4.3, 167),
  p('health-beauty', 'fragrance', 'Eau de Toilette 50ml', 'Fresh fragrance for daily wear.', 'Fragrance', 'GlowBeauty', 45000, 30, ['fragrance', 'perfume'], true, 4.7, 56),
  p('health-beauty', 'health-wellness', 'Multivitamin 90 Tablets', 'Daily multivitamin for adults.', 'Multivitamin', 'GlowBeauty', 18000, 60, ['vitamin', 'health'], false, 4.5, 134),
  // ─── Baby & Kids ─────────────────────────────────────────────────────────
  p('baby-kids', 'baby-gear', 'Stroller Compact', 'Lightweight compact stroller for travel.', 'Stroller', 'BabyCare', 185000, 15, ['stroller', 'baby'], true, 4.6, 67),
  p('baby-kids', 'toys-games', 'Building Blocks Set 100pc', '100-piece building blocks for kids 3+.', 'Building blocks', 'BabyCare', 25000, 50, ['toys', 'blocks'], false, 4.7, 123),
  p('baby-kids', 'school-supplies', 'Kids Backpack', 'Durable kids backpack with water bottle pocket.', 'Kids backpack', 'BabyCare', 18000, 80, ['backpack', 'school'], false, 4.4, 89),
  // ─── Groceries & Food ────────────────────────────────────────────────────
  p('groceries-food', 'packaged-foods', 'Organic Granola 500g', 'Organic granola with nuts and honey.', 'Granola', 'FreshFood', 5500, 120, ['granola', 'organic'], false, 4.5, 78),
  p('groceries-food', 'beverages', 'Green Tea Bags 50pc', '50 bags of green tea.', 'Green tea', 'FreshFood', 3500, 200, ['tea', 'beverage'], false, 4.3, 156),
  p('groceries-food', 'african-spices-condiments', 'Spice Mix Pack 5', 'Pack of 5 African spice blends.', 'Spice pack', 'FreshFood', 8000, 60, ['spices', 'african'], true, 4.8, 45),
  // ─── Phones & Accessories ────────────────────────────────────────────────
  p('phones-accessories', 'phone-cases', 'Silicone Phone Case Universal', 'Soft silicone case, multiple colors.', 'Phone case', 'GadgetWorld', 8000, 150, ['case', 'phone'], false, 4.2, 267),
  p('phones-accessories', 'chargers-cables', 'USB-C Cable 2m', 'Durable USB-C to USB-A cable, 2 meters.', 'USB-C cable', 'GadgetWorld', 5000, 300, ['cable', 'usb'], false, 4.0, 412),
  p('phones-accessories', 'chargers-cables', 'Power Bank 10000mAh', 'Compact 10000mAh power bank with fast charge.', 'Power bank', 'GadgetWorld', 25000, 45, ['power-bank', 'charger'], true, 4.6, 189),
  p('phones-accessories', 'screen-protectors', 'Tempered Glass 2pk', 'Pack of 2 tempered glass screen protectors.', 'Screen protector', 'GadgetWorld', 6000, 120, ['screen', 'protector'], false, 4.3, 98),
  p('phones-accessories', 'bluetooth-devices', 'Wireless Earbuds', 'True wireless earbuds with charging case.', 'Wireless earbuds', 'GadgetWorld', 35000, 0, ['earbuds', 'bluetooth'], false, 4.4, 167),
];
