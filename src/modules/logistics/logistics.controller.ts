import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  Request,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiExcludeController, ApiTags } from '@nestjs/swagger';
import { IsString, Matches, MaxLength } from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AdminGuard } from '../../common/guards/admin.guard';
import { LogisticsService } from './logistics.service';
import { readEvent } from './logistics.bridge';

export class QuoteCartDto {
  @IsString()
  @MaxLength(50)
  city: string;

  @IsString()
  @Matches(/^[\w-]{1,100}$/)
  pudoId: string;
}

@ApiTags('logistics')
@ApiBearerAuth()
@Controller('logistics')
@UseGuards(JwtAuthGuard)
export class LogisticsController {
  constructor(private readonly logistics: LogisticsService) {}

  @Get('config')
  config(@Request() req) {
    return this.logistics.getConfig(req.user);
  }

  @Get('pickup-points')
  pickupPoints(@Request() req, @Query('city') city: string) {
    return this.logistics.getPickupPoints(req.user, city);
  }

  @Post('quote')
  @HttpCode(200)
  quote(@Request() req, @Body() dto: QuoteCartDto) {
    return this.logistics.quoteCart(req.user, dto.city, dto.pudoId);
  }

  @Get('orders/:orderId')
  orderShipments(@Request() req, @Param('orderId') orderId: string, @Query('live') live?: string) {
    return this.logistics.getOrderShipments(orderId, req.user, live === '1' || live === 'true');
  }

  @Post('orders/:orderId/simulate-payment')
  @HttpCode(200)
  simulatePayment(@Request() req, @Param('orderId') orderId: string) {
    return this.logistics.simulatePayment(orderId, req.user);
  }

  /** Admin: retry booking parcels that failed. */
  @Post('orders/:orderId/book')
  @UseGuards(AdminGuard)
  @HttpCode(200)
  book(@Param('orderId') orderId: string) {
    return this.logistics.bookOrder(orderId);
  }
}

/** Signed callbacks from the KmerCart Logistics sandbox. Authenticated by HMAC, not by user login. */
@ApiExcludeController()
@Controller('sandbox/logistics')
export class LogisticsWebhookController {
  constructor(private readonly logistics: LogisticsService) {}

  @Post('tracking')
  @HttpCode(200)
  async handle(
    @Req() req: { rawBody?: Buffer },
    @Headers('x-kmercart-timestamp') time: string,
    @Headers('x-kmercart-signature') sig: string,
    @Headers('x-kmercart-operation') op: string,
    @Headers('x-kmercart-environment') env: string,
  ) {
    if (op !== 'shipment' || env !== 'sandbox') throw new UnauthorizedException();
    let event = null;
    try {
      event = req.rawBody ? readEvent(req.rawBody, time, (sig || '').toLowerCase()) : null;
    } catch {
      event = null; // not configured
    }
    if (!event) throw new UnauthorizedException();
    return this.logistics.acceptEvent(event);
  }
}
