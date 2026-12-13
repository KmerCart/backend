import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  ShippingZone,
  ShippingZoneDocument,
  ShippingMethod,
  ShippingMethodDocument,
} from './schemas/shipping.schema';
import {
  CreateShippingZoneDto,
  UpdateShippingZoneDto,
  CreateShippingMethodDto,
  UpdateShippingMethodDto,
  CalculateShippingDto,
  ShippingEstimate,
} from './dto/shipping.dto';
import { escapeRegex } from '../../common/utils/escape-regex';

@Injectable()
export class ShippingService {
  constructor(
    @InjectModel(ShippingZone.name) private zoneModel: Model<ShippingZoneDocument>,
    @InjectModel(ShippingMethod.name) private methodModel: Model<ShippingMethodDocument>,
  ) {}

  // ==================== ZONES ====================

  async createZone(dto: CreateShippingZoneDto): Promise<ShippingZone> {
    const zone = new this.zoneModel(dto);
    return zone.save();
  }

  async getAllZones(includeInactive = false): Promise<ShippingZone[]> {
    const filter = includeInactive ? {} : { isActive: true };
    return this.zoneModel.find(filter).sort({ priority: 1, name: 1 }).exec();
  }

  async getZoneById(id: string): Promise<ShippingZone> {
    const zone = await this.zoneModel.findById(id);
    if (!zone) {
      throw new NotFoundException('Shipping zone not found');
    }
    return zone;
  }

  async getZoneByCode(code: string): Promise<ShippingZone> {
    const zone = await this.zoneModel.findOne({ code: code.toLowerCase() });
    if (!zone) {
      throw new NotFoundException('Shipping zone not found');
    }
    return zone;
  }

  async updateZone(id: string, dto: UpdateShippingZoneDto): Promise<ShippingZone> {
    const zone = await this.zoneModel.findByIdAndUpdate(id, dto, { new: true });
    if (!zone) {
      throw new NotFoundException('Shipping zone not found');
    }
    return zone;
  }

  async deleteZone(id: string): Promise<void> {
    // Check if zone has methods
    const methodCount = await this.methodModel.countDocuments({ zoneId: id });
    if (methodCount > 0) {
      throw new BadRequestException(
        'Cannot delete zone with shipping methods. Delete methods first or reassign them.',
      );
    }

    const result = await this.zoneModel.findByIdAndDelete(id);
    if (!result) {
      throw new NotFoundException('Shipping zone not found');
    }
  }

  /**
   * Find the best matching zone for a destination
   */
  async findZoneForDestination(
    country: string,
    region?: string,
    city?: string,
  ): Promise<ShippingZoneDocument | null> {
    // Priority order: city > region > country
    // Find zones that match, sorted by priority

    const query: any = { isActive: true };
    const orConditions: any[] = [];

    // Match by city (most specific)
    if (city) {
      orConditions.push({ cities: { $regex: new RegExp(`^${escapeRegex(city)}$`, 'i') } });
    }

    // Match by region
    if (region) {
      orConditions.push({ regions: { $regex: new RegExp(`^${escapeRegex(region)}$`, 'i') } });
    }

    // Match by country (least specific)
    orConditions.push({ countries: country.toUpperCase() });

    query.$or = orConditions;

    // Find matching zones sorted by priority
    const zones = await this.zoneModel
      .find(query)
      .sort({ priority: 1 })
      .exec();

    if (zones.length === 0) {
      return null;
    }

    // Return the highest priority match
    // Prefer more specific matches (city > region > country)
    for (const zone of zones) {
      if (city && zone.cities.some((c) => c.toLowerCase() === city.toLowerCase())) {
        return zone;
      }
    }

    for (const zone of zones) {
      if (region && zone.regions.some((r) => r.toLowerCase() === region.toLowerCase())) {
        return zone;
      }
    }

    // Return country match
    return zones[0];
  }

  // ==================== METHODS ====================

  async createMethod(dto: CreateShippingMethodDto): Promise<ShippingMethod> {
    // Verify zone exists
    const zone = await this.zoneModel.findById(dto.zoneId);
    if (!zone) {
      throw new NotFoundException('Shipping zone not found');
    }

    const method = new this.methodModel({
      ...dto,
      zoneId: new Types.ObjectId(dto.zoneId),
    });
    return method.save();
  }

  async getAllMethods(zoneId?: string, includeInactive = false): Promise<ShippingMethod[]> {
    const filter: any = includeInactive ? {} : { isActive: true };
    if (zoneId) {
      filter.zoneId = new Types.ObjectId(zoneId);
    }
    return this.methodModel
      .find(filter)
      .populate('zoneId', 'name code')
      .sort({ sortOrder: 1, name: 1 })
      .exec();
  }

  async getMethodById(id: string): Promise<ShippingMethod> {
    const method = await this.methodModel.findById(id).populate('zoneId', 'name code');
    if (!method) {
      throw new NotFoundException('Shipping method not found');
    }
    return method;
  }

  async getMethodByCode(code: string): Promise<ShippingMethod> {
    const method = await this.methodModel
      .findOne({ code: code.toLowerCase() })
      .populate('zoneId', 'name code');
    if (!method) {
      throw new NotFoundException('Shipping method not found');
    }
    return method;
  }

  async updateMethod(id: string, dto: UpdateShippingMethodDto): Promise<ShippingMethod> {
    const method = await this.methodModel.findByIdAndUpdate(id, dto, { new: true });
    if (!method) {
      throw new NotFoundException('Shipping method not found');
    }
    return method;
  }

  async deleteMethod(id: string): Promise<void> {
    const result = await this.methodModel.findByIdAndDelete(id);
    if (!result) {
      throw new NotFoundException('Shipping method not found');
    }
  }

  // ==================== CALCULATION ====================

  /**
   * Calculate shipping options for a destination
   */
  async calculateShipping(dto: CalculateShippingDto): Promise<ShippingEstimate[]> {
    // Find the matching zone
    const zone = await this.findZoneForDestination(dto.country, dto.region, dto.city);

    if (!zone) {
      // Return empty array if no zone matches
      return [];
    }

    // Get active shipping methods for this zone
    const methods = await this.methodModel
      .find({ zoneId: zone._id, isActive: true })
      .sort({ sortOrder: 1 })
      .exec();

    const estimates: ShippingEstimate[] = [];

    for (const method of methods) {
      // Skip if weight exceeds max
      if (method.maxWeight && dto.weight > method.maxWeight) {
        continue;
      }

      let price = 0;
      let isFreeShipping = false;

      // Check free shipping threshold
      if (method.freeShippingThreshold && dto.subtotal >= method.freeShippingThreshold) {
        isFreeShipping = true;
        price = 0;
      } else if (method.flatRate !== undefined && method.flatRate !== null) {
        // Use flat rate
        price = method.flatRate;
      } else if (method.rates && method.rates.length > 0) {
        // Calculate based on weight
        price = this.calculateWeightBasedPrice(method.rates, dto.weight);
      }

      // Calculate estimated delivery date
      const estimatedDelivery = this.formatEstimatedDelivery(
        method.estimatedDaysMin,
        method.estimatedDaysMax,
      );

      estimates.push({
        methodId: method._id.toString(),
        methodCode: method.code,
        methodName: method.name,
        description: method.description || '',
        price,
        isFreeShipping,
        estimatedDaysMin: method.estimatedDaysMin,
        estimatedDaysMax: method.estimatedDaysMax,
        estimatedDelivery,
      });
    }

    return estimates;
  }

  /**
   * Calculate price based on weight tiers
   */
  private calculateWeightBasedPrice(
    rates: { minWeight: number; maxWeight: number; basePrice: number; pricePerKg?: number }[],
    weight: number,
  ): number {
    // Sort rates by minWeight
    const sortedRates = [...rates].sort((a, b) => a.minWeight - b.minWeight);

    // Find the applicable rate
    for (const rate of sortedRates) {
      if (weight >= rate.minWeight && weight <= rate.maxWeight) {
        let price = rate.basePrice;

        // Add per-kg charge for weight over minimum
        if (rate.pricePerKg && weight > rate.minWeight) {
          const additionalWeight = weight - rate.minWeight;
          price += additionalWeight * rate.pricePerKg;
        }

        return Math.round(price * 100) / 100; // Round to 2 decimal places
      }
    }

    // If no rate found, use the highest tier
    const highestRate = sortedRates[sortedRates.length - 1];
    if (highestRate && weight > highestRate.maxWeight) {
      let price = highestRate.basePrice;
      if (highestRate.pricePerKg) {
        const additionalWeight = weight - highestRate.minWeight;
        price += additionalWeight * highestRate.pricePerKg;
      }
      return Math.round(price * 100) / 100;
    }

    return 0;
  }

  /**
   * Format estimated delivery as a human-readable string
   */
  private formatEstimatedDelivery(minDays: number, maxDays: number): string {
    const today = new Date();

    const minDate = new Date(today);
    minDate.setDate(minDate.getDate() + minDays);

    const maxDate = new Date(today);
    maxDate.setDate(maxDate.getDate() + maxDays);

    const formatDate = (date: Date) => {
      return date.toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      });
    };

    if (minDays === maxDays) {
      return formatDate(minDate);
    }

    return `${formatDate(minDate)} - ${formatDate(maxDate)}`;
  }

  /**
   * Get shipping cost for a specific method
   */
  async getShippingCost(methodId: string, weight: number, subtotal: number): Promise<number> {
    const method = await this.methodModel.findById(methodId);
    if (!method) {
      throw new NotFoundException('Shipping method not found');
    }

    // Check free shipping threshold
    if (method.freeShippingThreshold && subtotal >= method.freeShippingThreshold) {
      return 0;
    }

    // Check weight limit
    if (method.maxWeight && weight > method.maxWeight) {
      throw new BadRequestException('Weight exceeds maximum for this shipping method');
    }

    // Use flat rate if set
    if (method.flatRate !== undefined && method.flatRate !== null) {
      return method.flatRate;
    }

    // Calculate weight-based price
    if (method.rates && method.rates.length > 0) {
      return this.calculateWeightBasedPrice(method.rates, weight);
    }

    return 0;
  }

  /**
   * Seed default shipping zones and methods for Cameroon
   */
  async seedDefaultShipping(): Promise<void> {
    const existingZones = await this.zoneModel.countDocuments();
    if (existingZones > 0) {
      return; // Already seeded
    }

    // Create default zones for Cameroon
    const zones = [
      {
        name: 'Douala Metro',
        code: 'cm-douala',
        countries: ['CM'],
        cities: ['Douala'],
        priority: 1,
      },
      {
        name: 'Yaounde Metro',
        code: 'cm-yaounde',
        countries: ['CM'],
        cities: ['Yaounde', 'Yaoundé'],
        priority: 1,
      },
      {
        name: 'Cameroon - Other Cities',
        code: 'cm-other',
        countries: ['CM'],
        regions: ['Littoral', 'Centre', 'West', 'Northwest', 'Southwest', 'East', 'South', 'Adamawa', 'North', 'Far North'],
        priority: 10,
      },
    ];

    const createdZones: any[] = [];
    for (const zone of zones) {
      const created = await this.zoneModel.create(zone);
      createdZones.push(created);
    }

    // Create default shipping methods
    const standardRates = [
      { minWeight: 0, maxWeight: 1, basePrice: 1000, pricePerKg: 0 },
      { minWeight: 1, maxWeight: 5, basePrice: 1500, pricePerKg: 300 },
      { minWeight: 5, maxWeight: 10, basePrice: 2500, pricePerKg: 250 },
      { minWeight: 10, maxWeight: 50, basePrice: 4000, pricePerKg: 200 },
    ];

    const expressRates = [
      { minWeight: 0, maxWeight: 1, basePrice: 2000, pricePerKg: 0 },
      { minWeight: 1, maxWeight: 5, basePrice: 3000, pricePerKg: 500 },
      { minWeight: 5, maxWeight: 10, basePrice: 5000, pricePerKg: 400 },
      { minWeight: 10, maxWeight: 30, basePrice: 7000, pricePerKg: 350 },
    ];

    for (const zone of createdZones) {
      // Standard delivery
      await this.methodModel.create({
        name: 'Standard Delivery',
        code: `standard-${zone.code}`,
        description: 'Regular delivery service',
        estimatedDaysMin: zone.code.includes('douala') || zone.code.includes('yaounde') ? 1 : 3,
        estimatedDaysMax: zone.code.includes('douala') || zone.code.includes('yaounde') ? 2 : 5,
        zoneId: zone._id,
        rates: standardRates,
        freeShippingThreshold: 50000,
        maxWeight: 50,
        sortOrder: 1,
      });

      // Express delivery
      await this.methodModel.create({
        name: 'Express Delivery',
        code: `express-${zone.code}`,
        description: 'Fast delivery service',
        estimatedDaysMin: zone.code.includes('douala') || zone.code.includes('yaounde') ? 0 : 1,
        estimatedDaysMax: zone.code.includes('douala') || zone.code.includes('yaounde') ? 1 : 2,
        zoneId: zone._id,
        rates: expressRates,
        freeShippingThreshold: 100000,
        maxWeight: 30,
        sortOrder: 0,
      });
    }
  }
}
