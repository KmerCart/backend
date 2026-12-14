import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { NotificationsModule } from '../notifications/notifications.module';
import { Cart, CartSchema } from '../cart/schemas/cart.schema';
import { Order, OrderSchema } from '../orders/schemas/order.schema';
import { User, UserSchema } from '../users/schemas/user.schema';
import { Return, ReturnSchema } from '../returns/schemas/return.schema';
import { Shipment, ShipmentSchema } from './schemas/shipment.schema';
import { LogisticsController, LogisticsWebhookController } from './logistics.controller';
import { LogisticsService } from './logistics.service';

@Module({
  imports: [
    NotificationsModule,
    MongooseModule.forFeature([
      { name: Shipment.name, schema: ShipmentSchema },
      { name: Order.name, schema: OrderSchema },
      { name: Cart.name, schema: CartSchema },
      { name: User.name, schema: UserSchema },
      { name: Return.name, schema: ReturnSchema },
    ]),
  ],
  controllers: [LogisticsController, LogisticsWebhookController],
  providers: [LogisticsService],
  exports: [LogisticsService],
})
export class LogisticsModule {}
