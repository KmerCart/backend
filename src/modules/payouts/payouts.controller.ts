import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Query,
  Body,
  UseGuards,
  Request,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AdminGuard } from '../../common/guards/admin.guard';
import { PayoutsService } from './payouts.service';

@ApiTags('Payouts')
@Controller('payouts')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class PayoutsController {
  constructor(private readonly payoutsService: PayoutsService) {}

  // ─── Vendor endpoints ─────────────────────────────────────────────

  @Get('my-payouts')
  @ApiOperation({ summary: 'Get vendor payout history' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiResponse({ status: 200, description: 'Payout history retrieved' })
  async getMyPayouts(
    @Request() req,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    return this.payoutsService.getVendorPayouts(req.user.id, page || 1, limit || 10);
  }

  @Get('earnings')
  @ApiOperation({ summary: 'Get vendor pending earnings' })
  @ApiResponse({ status: 200, description: 'Earnings summary retrieved' })
  async getEarnings(@Request() req) {
    return this.payoutsService.getVendorEarnings(req.user.id);
  }

  @Post('request')
  @ApiOperation({ summary: 'Request a payout' })
  @ApiResponse({ status: 201, description: 'Payout request submitted' })
  async requestPayout(@Request() req) {
    return this.payoutsService.requestPayout(req.user.id);
  }

  // ─── Admin endpoints ──────────────────────────────────────────────

  @Get('admin/all')
  @UseGuards(AdminGuard)
  @ApiOperation({ summary: 'List all payouts (admin)' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiQuery({ name: 'status', required: false })
  async getAllPayouts(
    @Query('page') page?: number,
    @Query('limit') limit?: number,
    @Query('status') status?: string,
  ) {
    return this.payoutsService.getAllPayouts(page || 1, limit || 20, status);
  }

  @Patch('admin/:id/process')
  @UseGuards(AdminGuard)
  @ApiOperation({ summary: 'Process a payout (admin)' })
  async processPayout(
    @Param('id') id: string,
    @Body('transactionId') transactionId?: string,
  ) {
    return this.payoutsService.processPayout(id, transactionId);
  }

  @Patch('admin/:id/reject')
  @UseGuards(AdminGuard)
  @ApiOperation({ summary: 'Reject a payout (admin)' })
  async rejectPayout(
    @Param('id') id: string,
    @Body('notes') notes?: string,
  ) {
    return this.payoutsService.rejectPayout(id, notes);
  }
}
