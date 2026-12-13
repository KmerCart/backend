import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as sharp from 'sharp';
import * as path from 'path';
import * as fs from 'fs/promises';
import { v4 as uuidv4 } from 'uuid';

export interface ImageSize {
  name: string;
  width: number;
  height?: number;
  quality: number;
}

export interface ProcessedImage {
  original: string;
  thumbnail: string;
  medium: string;
  large: string;
  webp?: string;
}

export interface UploadResult {
  id: string;
  filename: string;
  originalName: string;
  urls: ProcessedImage;
  paths: ProcessedImage;
  size: number;
  mimetype: string;
}

@Injectable()
export class UploadService {
  private readonly logger = new Logger(UploadService.name);
  private readonly uploadDir: string;
  private readonly baseUrl: string;

  private readonly imageSizes: ImageSize[] = [
    { name: 'thumbnail', width: 150, height: 150, quality: 80 },
    { name: 'medium', width: 400, quality: 85 },
    { name: 'large', width: 800, quality: 90 },
  ];

  constructor(private configService: ConfigService) {
    this.uploadDir = './uploads/products';
    this.baseUrl = this.configService.get<string>('API_URL') || 'http://localhost:3001';
  }

  /**
   * Process and optimize a single uploaded image
   */
  async processImage(file: Express.Multer.File): Promise<UploadResult> {
    const fileId = uuidv4();
    const ext = path.extname(file.originalname).toLowerCase();
    const baseName = `${fileId}`;

    // Ensure upload directories exist
    await this.ensureDirectories();

    const urls: ProcessedImage = {
      original: '',
      thumbnail: '',
      medium: '',
      large: '',
    };

    const paths: ProcessedImage = {
      original: '',
      thumbnail: '',
      medium: '',
      large: '',
    };

    try {
      // Save original (optimized)
      const originalFileName = `${baseName}-original${ext}`;
      const originalPath = path.join(this.uploadDir, originalFileName);

      await sharp(file.buffer || file.path)
        .resize(1920, 1920, { fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 90, progressive: true })
        .toFile(originalPath);

      urls.original = `${this.baseUrl}/uploads/products/${originalFileName}`;
      paths.original = `/uploads/products/${originalFileName}`;

      // Generate different sizes
      for (const size of this.imageSizes) {
        const sizeFileName = `${baseName}-${size.name}${ext}`;
        const sizePath = path.join(this.uploadDir, sizeFileName);

        const sharpInstance = sharp(file.buffer || file.path);

        if (size.height) {
          // Fixed dimensions (crop to fit)
          await sharpInstance
            .resize(size.width, size.height, { fit: 'cover', position: 'center' })
            .jpeg({ quality: size.quality, progressive: true })
            .toFile(sizePath);
        } else {
          // Width only (maintain aspect ratio)
          await sharpInstance
            .resize(size.width, null, { fit: 'inside', withoutEnlargement: true })
            .jpeg({ quality: size.quality, progressive: true })
            .toFile(sizePath);
        }

        urls[size.name] = `${this.baseUrl}/uploads/products/${sizeFileName}`;
        paths[size.name] = `/uploads/products/${sizeFileName}`;
      }

      // Generate WebP version for modern browsers
      const webpFileName = `${baseName}-large.webp`;
      const webpPath = path.join(this.uploadDir, webpFileName);

      await sharp(file.buffer || file.path)
        .resize(800, null, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 85 })
        .toFile(webpPath);

      urls.webp = `${this.baseUrl}/uploads/products/${webpFileName}`;
      paths.webp = `/uploads/products/${webpFileName}`;

      // Clean up original uploaded file if it was saved to disk
      if (file.path) {
        await fs.unlink(file.path).catch(() => {});
      }

      return {
        id: fileId,
        filename: `${baseName}-original${ext}`,
        originalName: file.originalname,
        urls,
        paths,
        size: file.size,
        mimetype: file.mimetype,
      };
    } catch (error) {
      this.logger.error(`Error processing image: ${error.message}`);
      throw error;
    }
  }

  /**
   * Process multiple images
   */
  async processImages(files: Express.Multer.File[]): Promise<UploadResult[]> {
    const results: UploadResult[] = [];

    for (const file of files) {
      const result = await this.processImage(file);
      results.push(result);
    }

    return results;
  }

  /**
   * Delete all versions of an image
   */
  async deleteImage(fileId: string): Promise<void> {
    // Exact UUID only: a short prefix would otherwise match (and delete) many files
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(fileId)) {
      throw new BadRequestException('Invalid image ID');
    }
    const patterns = [
      `${fileId}-original.*`,
      `${fileId}-thumbnail.*`,
      `${fileId}-medium.*`,
      `${fileId}-large.*`,
    ];

    try {
      const files = await fs.readdir(this.uploadDir);

      for (const file of files) {
        if (file.startsWith(`${fileId}-`)) {
          await fs.unlink(path.join(this.uploadDir, file)).catch(() => {});
        }
      }
    } catch (error) {
      this.logger.error(`Error deleting image ${fileId}: ${error.message}`);
    }
  }

  /**
   * Ensure upload directories exist
   */
  private async ensureDirectories(): Promise<void> {
    try {
      await fs.access(this.uploadDir);
    } catch {
      await fs.mkdir(this.uploadDir, { recursive: true });
    }
  }

  /**
   * Get image metadata
   */
  async getImageMetadata(filePath: string): Promise<sharp.Metadata> {
    return sharp(filePath).metadata();
  }

  /**
   * Resize an existing image
   */
  async resizeImage(
    inputPath: string,
    outputPath: string,
    width: number,
    height?: number,
    quality = 85,
  ): Promise<void> {
    const sharpInstance = sharp(inputPath);

    if (height) {
      await sharpInstance
        .resize(width, height, { fit: 'cover' })
        .jpeg({ quality, progressive: true })
        .toFile(outputPath);
    } else {
      await sharpInstance
        .resize(width, null, { fit: 'inside' })
        .jpeg({ quality, progressive: true })
        .toFile(outputPath);
    }
  }
}
