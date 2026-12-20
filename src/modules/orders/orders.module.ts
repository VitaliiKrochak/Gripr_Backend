import { Module } from '@nestjs/common';
import { CartModule } from '../cart/cart.module';
import { CustomersModule } from '../customers/customers.module';
import { AdminOrdersController } from './admin/orders.controller';
import { OrderClaimService } from './order.claim.service';
import { OrdersService } from './orders.service';
import { PrivateOrderClaimController } from './private/order.claim.controller';
import { PrivateOrdersController } from './private/orders.controller';

@Module({
  imports: [CartModule, CustomersModule],
  controllers: [
    PrivateOrdersController,
    PrivateOrderClaimController,
    AdminOrdersController,
  ],
  providers: [OrdersService, OrderClaimService],
  exports: [OrdersService],
})
export class OrdersModule {}
