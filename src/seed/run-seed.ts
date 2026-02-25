import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { seedUsers } from './seed-users';
import { seedCategories } from './seed-categories';
import { seedProducts } from './seed-products';

async function bootstrap() {
  console.log('\n🌱 Kmercart seed — starting (users → categories → products)\n');

  const app = await NestFactory.createApplicationContext(AppModule);

  try {
    console.log('1️⃣  Seeding users (admin, vendors, customers)...');
    await seedUsers(app);

    console.log('2️⃣  Seeding categories (roots + subcategories)...');
    await seedCategories(app);

    console.log('3️⃣  Seeding products (with full info for filter testing)...');
    await seedProducts(app);

    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('🎉 Seed completed successfully.');
    console.log('   Test filters: category, subcategory, minPrice, maxPrice, inStock, featured, minRating, sortBy.');
    console.log('   All user passwords: Password123!');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');
  } catch (error) {
    console.error('❌ Seed failed:', error);
    throw error;
  } finally {
    await app.close();
  }

  process.exit(0);
}

bootstrap().catch((err) => {
  console.error(err);
  process.exit(1);
});
