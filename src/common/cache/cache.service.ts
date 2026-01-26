import { Injectable, Inject, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

@Injectable()
export class CacheService implements OnModuleInit {
  private readonly logger = new Logger(CacheService.name);
  private isConnected = false;
  private readonly defaultTTL: number;

  constructor(
    @Inject('REDIS_CLIENT') private readonly redis: Redis,
    private readonly configService: ConfigService,
  ) {
    this.defaultTTL = this.configService.get<number>('CACHE_TTL') || 3600; // 1 hour default
  }

  async onModuleInit() {
    try {
      await this.redis.connect();
      this.isConnected = true;
      this.logger.log('Redis connection established');
    } catch (error) {
      this.logger.warn(`Redis connection failed: ${error.message}. Caching disabled.`);
      this.isConnected = false;
    }

    this.redis.on('error', (error) => {
      this.logger.error(`Redis error: ${error.message}`);
      this.isConnected = false;
    });

    this.redis.on('connect', () => {
      this.isConnected = true;
      this.logger.log('Redis reconnected');
    });
  }

  /**
   * Check if Redis is available
   */
  isAvailable(): boolean {
    return this.isConnected;
  }

  /**
   * Get value from cache
   */
  async get<T>(key: string): Promise<T | null> {
    if (!this.isConnected) return null;

    try {
      const value = await this.redis.get(key);
      if (!value) return null;
      return JSON.parse(value) as T;
    } catch (error) {
      this.logger.error(`Cache get error for key ${key}: ${error.message}`);
      return null;
    }
  }

  /**
   * Set value in cache
   */
  async set(key: string, value: any, ttl?: number): Promise<boolean> {
    if (!this.isConnected) return false;

    try {
      const serialized = JSON.stringify(value);
      const expiry = ttl || this.defaultTTL;
      await this.redis.setex(key, expiry, serialized);
      return true;
    } catch (error) {
      this.logger.error(`Cache set error for key ${key}: ${error.message}`);
      return false;
    }
  }

  /**
   * Delete key from cache
   */
  async del(key: string): Promise<boolean> {
    if (!this.isConnected) return false;

    try {
      await this.redis.del(key);
      return true;
    } catch (error) {
      this.logger.error(`Cache delete error for key ${key}: ${error.message}`);
      return false;
    }
  }

  /**
   * Delete multiple keys matching pattern
   */
  async delPattern(pattern: string): Promise<boolean> {
    if (!this.isConnected) return false;

    try {
      const keys = await this.redis.keys(pattern);
      if (keys.length > 0) {
        await this.redis.del(...keys);
      }
      return true;
    } catch (error) {
      this.logger.error(`Cache delete pattern error for ${pattern}: ${error.message}`);
      return false;
    }
  }

  /**
   * Get or set value with callback
   */
  async getOrSet<T>(
    key: string,
    callback: () => Promise<T>,
    ttl?: number,
  ): Promise<T> {
    const cached = await this.get<T>(key);
    if (cached !== null) {
      return cached;
    }

    const value = await callback();
    await this.set(key, value, ttl);
    return value;
  }

  /**
   * Increment counter
   */
  async incr(key: string, ttl?: number): Promise<number> {
    if (!this.isConnected) return 0;

    try {
      const value = await this.redis.incr(key);
      if (ttl && value === 1) {
        await this.redis.expire(key, ttl);
      }
      return value;
    } catch (error) {
      this.logger.error(`Cache incr error for key ${key}: ${error.message}`);
      return 0;
    }
  }

  /**
   * Check if key exists
   */
  async exists(key: string): Promise<boolean> {
    if (!this.isConnected) return false;

    try {
      const result = await this.redis.exists(key);
      return result === 1;
    } catch (error) {
      this.logger.error(`Cache exists error for key ${key}: ${error.message}`);
      return false;
    }
  }

  /**
   * Set key expiration
   */
  async expire(key: string, seconds: number): Promise<boolean> {
    if (!this.isConnected) return false;

    try {
      await this.redis.expire(key, seconds);
      return true;
    } catch (error) {
      this.logger.error(`Cache expire error for key ${key}: ${error.message}`);
      return false;
    }
  }

  /**
   * Get time to live for a key
   */
  async ttl(key: string): Promise<number> {
    if (!this.isConnected) return -1;

    try {
      return await this.redis.ttl(key);
    } catch (error) {
      this.logger.error(`Cache TTL error for key ${key}: ${error.message}`);
      return -1;
    }
  }

  // ============ Cart-specific methods ============

  /**
   * Get cart from cache
   */
  async getCart(userId: string): Promise<any | null> {
    return this.get(`cart:${userId}`);
  }

  /**
   * Set cart in cache
   */
  async setCart(userId: string, cart: any, ttl = 86400): Promise<boolean> {
    return this.set(`cart:${userId}`, cart, ttl); // 24 hours default
  }

  /**
   * Invalidate cart cache
   */
  async invalidateCart(userId: string): Promise<boolean> {
    return this.del(`cart:${userId}`);
  }

  // ============ Product-specific methods ============

  /**
   * Get product from cache
   */
  async getProduct(productId: string): Promise<any | null> {
    return this.get(`product:${productId}`);
  }

  /**
   * Set product in cache
   */
  async setProduct(productId: string, product: any, ttl = 1800): Promise<boolean> {
    return this.set(`product:${productId}`, product, ttl); // 30 minutes default
  }

  /**
   * Invalidate product cache
   */
  async invalidateProduct(productId: string): Promise<boolean> {
    return this.del(`product:${productId}`);
  }

  /**
   * Invalidate all product listings cache
   */
  async invalidateProductListings(): Promise<boolean> {
    return this.delPattern('products:*');
  }

  // ============ Category-specific methods ============

  /**
   * Get categories tree from cache
   */
  async getCategoriesTree(): Promise<any | null> {
    return this.get('categories:tree');
  }

  /**
   * Set categories tree in cache
   */
  async setCategoriesTree(categories: any, ttl = 3600): Promise<boolean> {
    return this.set('categories:tree', categories, ttl); // 1 hour default
  }

  /**
   * Invalidate categories cache
   */
  async invalidateCategories(): Promise<boolean> {
    return this.delPattern('categories:*');
  }

  // ============ Session/Rate limiting methods ============

  /**
   * Check rate limit
   */
  async checkRateLimit(
    identifier: string,
    limit: number,
    windowSeconds: number,
  ): Promise<{ allowed: boolean; remaining: number; resetIn: number }> {
    if (!this.isConnected) {
      return { allowed: true, remaining: limit, resetIn: 0 };
    }

    const key = `ratelimit:${identifier}`;
    const current = await this.incr(key, windowSeconds);
    const ttl = await this.ttl(key);

    return {
      allowed: current <= limit,
      remaining: Math.max(0, limit - current),
      resetIn: ttl > 0 ? ttl : windowSeconds,
    };
  }
}
