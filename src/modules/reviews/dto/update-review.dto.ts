import { ApiProperty } from '@nestjs/swagger';
import {
  IsString,
  IsNumber,
  IsOptional,
  IsArray,
  Min,
  Max,
  MaxLength,
} from 'class-validator';

export class UpdateReviewDto {
  @ApiProperty({ example: 4, minimum: 1, maximum: 5, required: false })
  @IsNumber()
  @Min(1, { message: 'Rating must be at least 1' })
  @Max(5, { message: 'Rating must be at most 5' })
  @IsOptional()
  rating?: number;

  @ApiProperty({ example: 'Updated title', required: false })
  @IsString()
  @MaxLength(100, { message: 'Title must be at most 100 characters' })
  @IsOptional()
  title?: string;

  @ApiProperty({ example: 'Updated comment...', required: false })
  @IsString()
  @MaxLength(2000, { message: 'Comment must be at most 2000 characters' })
  @IsOptional()
  comment?: string;

  @ApiProperty({ type: [String], required: false })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  images?: string[];
}
