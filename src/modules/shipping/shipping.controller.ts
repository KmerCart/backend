import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiParam,
  ApiQuery,
} from '@nestjs/swagger';
import { AdminGuard } from '../../common/guards/admin.guard';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ShippingService } from './shipping.service';
import {
  CreateShippingZoneDto,
  UpdateShippingZoneDto,
  CreateShippingMethodDto,
  UpdateShippingMethodDto,
  CalculateShippingDto,
} from './dto/shipping.dto';

@ApiTags('Shipping')
@Controller('shipping')
export class ShippingController {
  constructor(private readonly shippingService: ShippingService) {}

  // ==================== PUBLIC ENDPOINTS ====================

  @Post('calculate')
  @ApiOperation({ summary: 'Calculate available shipping options for a destination' })
  @ApiResponse({ status: 200, description: 'Shipping options calculated' })
  async calculateShipping(@Body() dto: CalculateShippingDto) {
    const estimates = await this.shippingService.calculateShipping(dto);
    return {
      success: true,
      destination: {
        country: dto.country,
        region: dto.region,
        city: dto.city,
      },
      weight: dto.weight,
      subtotal: dto.subtotal,
      options: estimates,
    };
  }

  @Get('zones')
  @ApiOperation({ summary: 'Get all active shipping zones' })
  @ApiResponse({ status: 200, description: 'Zones retrieved' })
  async getPublicZones() {
    return this.shippingService.getAllZones(false);
  }

  @Get('methods')
  @ApiOperation({ summary: 'Get all active shipping methods' })
  @ApiQuery({ name: 'zoneId', required: false, description: 'Filter by zone' })
  @ApiResponse({ status: 200, description: 'Methods retrieved' })
  async getPublicMethods(@Query('zoneId') zoneId?: string) {
    return this.shippingService.getAllMethods(zoneId, false);
  }

  @Get('methods/:code')
  @ApiOperation({ summary: 'Get shipping method by code' })
  @ApiParam({ name: 'code', description: 'Method code' })
  @ApiResponse({ status: 200, description: 'Method retrieved' })
  async getMethodByCode(@Param('code') code: string) {
    return this.shippingService.getMethodByCode(code);
  }

  // ==================== ADMIN ENDPOINTS ====================

  @Post('admin/zones')
  @UseGuards(JwtAuthGuard, AdminGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create a shipping zone (Admin)' })
  @ApiResponse({ status: 201, description: 'Zone created' })
  async createZone(@Body() dto: CreateShippingZoneDto) {
    return this.shippingService.createZone(dto);
  }

  @Get('admin/zones')
  @UseGuards(JwtAuthGuard, AdminGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get all shipping zones including inactive (Admin)' })
  @ApiResponse({ status: 200, description: 'Zones retrieved' })
  async getAllZones() {
    return this.shippingService.getAllZones(true);
  }

  @Get('admin/zones/:id')
  @UseGuards(JwtAuthGuard, AdminGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get shipping zone by ID (Admin)' })
  @ApiParam({ name: 'id', description: 'Zone ID' })
  @ApiResponse({ status: 200, description: 'Zone retrieved' })
  async getZoneById(@Param('id') id: string) {
    return this.shippingService.getZoneById(id);
  }

  @Put('admin/zones/:id')
  @UseGuards(JwtAuthGuard, AdminGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update a shipping zone (Admin)' })
  @ApiParam({ name: 'id', description: 'Zone ID' })
  @ApiResponse({ status: 200, description: 'Zone updated' })
  async updateZone(@Param('id') id: string, @Body() dto: UpdateShippingZoneDto) {
    return this.shippingService.updateZone(id, dto);
  }

  @Delete('admin/zones/:id')
  @UseGuards(JwtAuthGuard, AdminGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Delete a shipping zone (Admin)' })
  @ApiParam({ name: 'id', description: 'Zone ID' })
  @ApiResponse({ status: 200, description: 'Zone deleted' })
  async deleteZone(@Param('id') id: string) {
    await this.shippingService.deleteZone(id);
    return { success: true, message: 'Shipping zone deleted' };
  }

  @Post('admin/methods')
  @UseGuards(JwtAuthGuard, AdminGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create a shipping method (Admin)' })
  @ApiResponse({ status: 201, description: 'Method created' })
  async createMethod(@Body() dto: CreateShippingMethodDto) {
    return this.shippingService.createMethod(dto);
  }

  @Get('admin/methods')
  @UseGuards(JwtAuthGuard, AdminGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get all shipping methods including inactive (Admin)' })
  @ApiQuery({ name: 'zoneId', required: false, description: 'Filter by zone' })
  @ApiResponse({ status: 200, description: 'Methods retrieved' })
  async getAllMethods(@Query('zoneId') zoneId?: string) {
    return this.shippingService.getAllMethods(zoneId, true);
  }

  @Get('admin/methods/:id')
  @UseGuards(JwtAuthGuard, AdminGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get shipping method by ID (Admin)' })
  @ApiParam({ name: 'id', description: 'Method ID' })
  @ApiResponse({ status: 200, description: 'Method retrieved' })
  async getMethodById(@Param('id') id: string) {
    return this.shippingService.getMethodById(id);
  }

  @Put('admin/methods/:id')
  @UseGuards(JwtAuthGuard, AdminGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update a shipping method (Admin)' })
  @ApiParam({ name: 'id', description: 'Method ID' })
  @ApiResponse({ status: 200, description: 'Method updated' })
  async updateMethod(@Param('id') id: string, @Body() dto: UpdateShippingMethodDto) {
    return this.shippingService.updateMethod(id, dto);
  }

  @Delete('admin/methods/:id')
  @UseGuards(JwtAuthGuard, AdminGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Delete a shipping method (Admin)' })
  @ApiParam({ name: 'id', description: 'Method ID' })
  @ApiResponse({ status: 200, description: 'Method deleted' })
  async deleteMethod(@Param('id') id: string) {
    await this.shippingService.deleteMethod(id);
    return { success: true, message: 'Shipping method deleted' };
  }

  @Post('admin/seed')
  @UseGuards(JwtAuthGuard, AdminGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Seed default shipping zones and methods for Cameroon (Admin)' })
  @ApiResponse({ status: 200, description: 'Default shipping data seeded' })
  async seedDefaultShipping() {
    await this.shippingService.seedDefaultShipping();
    return { success: true, message: 'Default shipping data seeded' };
  }
}
