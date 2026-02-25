import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ScheduleModule } from '@nestjs/schedule';
import { Product, ProductSchema } from '../../modules/products/schemas/product.schema';
import { User, UserSchema } from '../../modules/users/schemas/user.schema';
import { EmailModule } from '../email/email.module';
import { LowStockCronService } from './low-stock.cron';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    MongooseModule.forFeature([
      { name: Product.name, schema: ProductSchema },
      { name: User.name, schema: UserSchema },
    ]),
    EmailModule,
  ],
  providers: [LowStockCronService],
})
export class CronModule {}
