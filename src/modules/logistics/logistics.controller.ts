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
import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AdminGuard } from '../../common/guards/admin.guard';
import { LogisticsService, MarketplaceEvent } from './logistics.service';
import { verifyMarketplaceWebhook } from './logistics.client';

export class QuoteCartDto {
  @IsString()
  @MaxLength(50)
  city: string;

  @IsString()
  @Matches(/^[\w-]{1,100}$/)
  pudoId: string;
}

export class SellerReadyDto {
  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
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

  /** Admin: book (or retry booking) the parcels of a confirmed order. */
  @Post('orders/:orderId/book')
  @UseGuards(AdminGuard)
  @HttpCode(200)
  book(@Param('orderId') orderId: string) {
    return this.logistics.bookOrder(orderId);
  }

  /** Seller (or admin): the parcel is packed and ready for collection. */
  @Post('shipments/:fulfilmentId/ready')
  @HttpCode(200)
  ready(@Request() req, @Param('fulfilmentId') fulfilmentId: string, @Body() dto: SellerReadyDto) {
    return this.logistics.markSellerReady(fulfilmentId, req.user, dto.note);
  }
}

/** Signed status webhooks from KmerCart Logistics. Authenticated by HMAC, not by user login. */
@ApiExcludeController()
@Controller('logistics')
export class LogisticsWebhookController {
  constructor(private readonly logistics: LogisticsService) {}

  @Post('webhook')
  @HttpCode(200)
  async handle(
    @Req() req: { rawBody?: Buffer },
    @Headers('x-kmercart-timestamp') ts: string,
    @Headers('x-kmercart-signature') sig: string,
  ) {
    let ok = false;
    try {
      ok = !!req.rawBody && verifyMarketplaceWebhook(req.rawBody, ts, sig);
    } catch {
      ok = false; // not configured
    }
    if (!ok) throw new UnauthorizedException();
    let event: MarketplaceEvent;
    try {
      event = JSON.parse(req.rawBody!.toString('utf8'));
    } catch {
      throw new UnauthorizedException();
    }
    return this.logistics.acceptEvent(event);
  }
}
