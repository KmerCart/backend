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
  Request,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiParam,
  ApiQuery,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { WishlistService } from './wishlist.service';
import { AddToWishlistDto, UpdateWishlistItemDto } from './dto/wishlist.dto';

@ApiTags('Wishlist')
@Controller('wishlist')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class WishlistController {
  constructor(private readonly wishlistService: WishlistService) {}

  @Get()
  @ApiOperation({ summary: 'Get user wishlist' })
  @ApiResponse({ status: 200, description: 'Wishlist retrieved successfully' })
  async getWishlist(@Request() req) {
    return this.wishlistService.getWishlist(req.user.userId);
  }

  @Post()
  @ApiOperation({ summary: 'Add item to wishlist' })
  @ApiResponse({ status: 201, description: 'Item added to wishlist' })
  @ApiResponse({ status: 400, description: 'Item already in wishlist' })
  @ApiResponse({ status: 404, description: 'Product not found' })
  async addToWishlist(@Request() req, @Body() dto: AddToWishlistDto) {
    return this.wishlistService.addToWishlist(req.user.userId, dto);
  }

  @Delete(':productId')
  @ApiOperation({ summary: 'Remove item from wishlist' })
  @ApiParam({ name: 'productId', description: 'Product ID to remove' })
  @ApiQuery({ name: 'variantId', required: false, description: 'Variant ID if specific variant' })
  @ApiResponse({ status: 200, description: 'Item removed from wishlist' })
  @ApiResponse({ status: 404, description: 'Item not found in wishlist' })
  async removeFromWishlist(
    @Request() req,
    @Param('productId') productId: string,
    @Query('variantId') variantId?: string,
  ) {
    return this.wishlistService.removeFromWishlist(req.user.userId, productId, variantId);
  }

  @Put(':productId')
  @ApiOperation({ summary: 'Update wishlist item (e.g., add note)' })
  @ApiParam({ name: 'productId', description: 'Product ID to update' })
  @ApiQuery({ name: 'variantId', required: false, description: 'Variant ID if specific variant' })
  @ApiResponse({ status: 200, description: 'Item updated' })
  async updateWishlistItem(
    @Request() req,
    @Param('productId') productId: string,
    @Body() dto: UpdateWishlistItemDto,
    @Query('variantId') variantId?: string,
  ) {
    return this.wishlistService.updateWishlistItem(
      req.user.userId,
      productId,
      dto,
      variantId,
    );
  }

  @Get('check/:productId')
  @ApiOperation({ summary: 'Check if product is in wishlist' })
  @ApiParam({ name: 'productId', description: 'Product ID to check' })
  @ApiQuery({ name: 'variantId', required: false, description: 'Variant ID if checking specific variant' })
  @ApiResponse({ status: 200, description: 'Check result' })
  async isInWishlist(
    @Request() req,
    @Param('productId') productId: string,
    @Query('variantId') variantId?: string,
  ) {
    const inWishlist = await this.wishlistService.isInWishlist(
      req.user.userId,
      productId,
      variantId,
    );
    return { inWishlist };
  }

  @Post('check-multiple')
  @ApiOperation({ summary: 'Check multiple products at once' })
  @ApiResponse({ status: 200, description: 'Check results for all products' })
  async checkMultiple(@Request() req, @Body() body: { productIds: string[] }) {
    return this.wishlistService.checkMultipleInWishlist(
      req.user.userId,
      body.productIds,
    );
  }

  @Delete()
  @ApiOperation({ summary: 'Clear entire wishlist' })
  @ApiResponse({ status: 200, description: 'Wishlist cleared' })
  async clearWishlist(@Request() req) {
    return this.wishlistService.clearWishlist(req.user.userId);
  }

  @Get('count')
  @ApiOperation({ summary: 'Get wishlist item count' })
  @ApiResponse({ status: 200, description: 'Count retrieved' })
  async getWishlistCount(@Request() req) {
    const count = await this.wishlistService.getWishlistCount(req.user.userId);
    return { count };
  }

  @Get('on-sale')
  @ApiOperation({ summary: 'Get wishlist items that are currently on sale' })
  @ApiResponse({ status: 200, description: 'Sale items retrieved' })
  async getWishlistSaleItems(@Request() req) {
    return this.wishlistService.getWishlistSaleItems(req.user.userId);
  }

  @Get('in-stock')
  @ApiOperation({ summary: 'Get wishlist items that are in stock' })
  @ApiResponse({ status: 200, description: 'In-stock items retrieved' })
  async getBackInStockItems(@Request() req) {
    return this.wishlistService.getBackInStockItems(req.user.userId);
  }
}
