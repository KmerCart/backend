import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Query,
  Body,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AdminGuard } from '../../common/guards/admin.guard';
import { AdminService } from './admin.service';
import { RejectProductDto } from './dto/reject-product.dto';

@ApiTags('Admin')
@Controller('admin')
@UseGuards(JwtAuthGuard, AdminGuard)
@ApiBearerAuth()
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  // ─── Dashboard ────────────────────────────────────────────────────

  @Get('dashboard')
  @ApiOperation({ summary: 'Get admin dashboard stats' })
  @ApiResponse({ status: 200, description: 'Dashboard stats retrieved' })
  async getDashboard() {
    return this.adminService.getDashboardStats();
  }

  @Get('analytics')
  @ApiOperation({ summary: 'Get analytics (revenue, top products, top vendors)' })
  @ApiResponse({ status: 200, description: 'Analytics retrieved' })
  async getAnalytics() {
    return this.adminService.getAnalytics();
  }

  // ─── Vendor management ────────────────────────────────────────────

  @Get('vendors')
  @ApiOperation({ summary: 'List all vendors' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiQuery({ name: 'status', required: false, enum: ['approved', 'pending', 'all'] })
  async getAllVendors(
    @Query('page') page?: number,
    @Query('limit') limit?: number,
    @Query('status') status?: 'approved' | 'pending' | 'all',
  ) {
    return this.adminService.getAllVendors(page || 1, limit || 20, status);
  }

  @Get('vendors/pending')
  @ApiOperation({ summary: 'List vendors pending approval' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  async getPendingVendors(
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    return this.adminService.getPendingVendors(page || 1, limit || 20);
  }

  @Patch('vendors/:id/approve')
  @ApiOperation({ summary: 'Approve a vendor' })
  @ApiResponse({ status: 200, description: 'Vendor approved' })
  async approveVendor(@Param('id') id: string) {
    return this.adminService.approveVendor(id);
  }

  @Patch('vendors/:id/reject')
  @ApiOperation({ summary: 'Reject a vendor' })
  @ApiResponse({ status: 200, description: 'Vendor rejected' })
  async rejectVendor(
    @Param('id') id: string,
    @Body('reason') reason?: string,
  ) {
    return this.adminService.rejectVendor(id, reason);
  }

  // ─── User management ─────────────────────────────────────────────

  @Get('users')
  @ApiOperation({ summary: 'List all users' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiQuery({ name: 'role', required: false })
  @ApiQuery({ name: 'search', required: false })
  async getAllUsers(
    @Query('page') page?: number,
    @Query('limit') limit?: number,
    @Query('role') role?: string,
    @Query('search') search?: string,
  ) {
    return this.adminService.getAllUsers(page || 1, limit || 20, role, search);
  }

  @Patch('users/:id/toggle-active')
  @ApiOperation({ summary: 'Activate/deactivate a user' })
  async toggleUserActive(@Param('id') id: string) {
    return this.adminService.toggleUserActive(id);
  }

  // ─── Order management ─────────────────────────────────────────────

  @Get('orders')
  @ApiOperation({ summary: 'List all orders' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiQuery({ name: 'status', required: false })
  async getAllOrders(
    @Query('page') page?: number,
    @Query('limit') limit?: number,
    @Query('status') status?: string,
  ) {
    return this.adminService.getAllOrders(page || 1, limit || 20, status);
  }

  // ─── Product management ───────────────────────────────────────────

  @Get('products')
  @ApiOperation({ summary: 'List all products (admin)' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiQuery({ name: 'search', required: false })
  @ApiQuery({ name: 'featured', required: false })
  @ApiQuery({ name: 'approvalStatus', required: false, enum: ['pending', 'approved', 'rejected'] })
  async getAllProducts(
    @Query('page') page?: number,
    @Query('limit') limit?: number,
    @Query('search') search?: string,
    @Query('featured') featured?: string,
    @Query('approvalStatus') approvalStatus?: string,
  ) {
    return this.adminService.getAllProducts(
      page || 1,
      limit || 20,
      search,
      featured === 'true' ? true : featured === 'false' ? false : undefined,
      approvalStatus,
    );
  }

  @Patch('products/:id/approve')
  @ApiOperation({ summary: 'Approve a pending vendor product (makes it visible in the store)' })
  @ApiResponse({ status: 200, description: 'Product approved' })
  async approveProduct(@Param('id') productId: string) {
    return this.adminService.approveProduct(productId);
  }

  @Patch('products/:id/reject')
  @ApiOperation({ summary: 'Reject a pending vendor product with a reason for the vendor' })
  @ApiResponse({ status: 200, description: 'Product rejected' })
  async rejectProduct(@Param('id') productId: string, @Body() dto: RejectProductDto) {
    return this.adminService.rejectProduct(productId, dto.reason);
  }

  @Patch('products/:id/feature')
  @ApiOperation({ summary: 'Set product featured (admin only)' })
  @ApiResponse({ status: 200, description: 'Product featured flag updated' })
  async setProductFeatured(
    @Param('id') productId: string,
    @Body('featured') featured?: boolean,
  ) {
    return this.adminService.setProductFeatured(productId, featured === true);
  }

  @Post('sync-product-counts')
  @ApiOperation({ summary: 'Sync product counts on categories' })
  async syncProductCounts() {
    return this.adminService.syncCategoryProductCounts();
  }
}
