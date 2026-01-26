import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsMongoId, MaxLength } from 'class-validator';

export class AddToWishlistDto {
  @ApiProperty({ description: 'Product ID to add to wishlist' })
  @IsMongoId()
  productId: string;

  @ApiPropertyOptional({ description: 'Variant ID if adding a specific variant' })
  @IsOptional()
  @IsString()
  variantId?: string;

  @ApiPropertyOptional({ description: 'Personal note about this item' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class UpdateWishlistItemDto {
  @ApiPropertyOptional({ description: 'Personal note about this item' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class MoveToCartDto {
  @ApiProperty({ description: 'Product ID to move to cart' })
  @IsMongoId()
  productId: string;

  @ApiPropertyOptional({ description: 'Variant ID if moving a specific variant' })
  @IsOptional()
  @IsString()
  variantId?: string;

  @ApiPropertyOptional({ description: 'Quantity to add to cart', default: 1 })
  @IsOptional()
  quantity?: number;
}
