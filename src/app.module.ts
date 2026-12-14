import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { ThrottlerModule } from '@nestjs/throttler';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { ProductsModule } from './modules/products/products.module';
import { CategoriesModule } from './modules/categories/categories.module';
import { CartModule } from './modules/cart/cart.module';
import { OrdersModule } from './modules/orders/orders.module';
import { ReviewsModule } from './modules/reviews/reviews.module';
import { WishlistModule } from './modules/wishlist/wishlist.module';
import { ShippingModule } from './modules/shipping/shipping.module';
import { VendorsModule } from './modules/vendors/vendors.module';
import { UploadModule } from './modules/upload/upload.module';
import { AdminModule } from './modules/admin/admin.module';
import { PayoutsModule } from './modules/payouts/payouts.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { CouponsModule } from './modules/coupons/coupons.module';
import { ReturnsModule } from './modules/returns/returns.module';
import { SettingsModule } from './modules/settings/settings.module';
import { LogisticsModule } from './modules/logistics/logistics.module';
import { LoggerModule } from './common/logger/logger.module';
import { EmailModule } from './common/email/email.module';
import { CacheModule } from './common/cache/cache.module';
import { CronModule } from './common/cron/cron.module';
import { HealthController } from './health.controller';

@Module({
  imports: [
    // Configuration
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),

    // Database
    MongooseModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: async (configService: ConfigService) => ({
        uri: configService.get<string>('MONGODB_URI'),
        retryWrites: true,
        w: 'majority',
      }),
      inject: [ConfigService],
    }),

    // Rate limiting
    ThrottlerModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => [
        {
          ttl: configService.get('THROTTLE_TTL') || 60,
          limit: configService.get('THROTTLE_LIMIT') || 100,
        },
      ],
      inject: [ConfigService],
    }),

    // Global modules
    LoggerModule,
    EmailModule,
    CacheModule,
    SettingsModule,
    LogisticsModule,

    // Feature modules
    AuthModule,
    UsersModule,
    AdminModule,
    VendorsModule,
    UploadModule,
    ProductsModule,
    CartModule,
    OrdersModule,
    CategoriesModule,
    ReviewsModule,
    WishlistModule,
    ShippingModule,
    PayoutsModule,
    NotificationsModule,
    CouponsModule,
    ReturnsModule,
    CronModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
