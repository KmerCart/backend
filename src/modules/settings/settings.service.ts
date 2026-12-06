import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  CurrencySettings,
  DEFAULT_CURRENCY,
  GLOBAL_SETTINGS_KEY,
  Setting,
  SettingDocument,
} from './schemas/setting.schema';
import { UpdateSettingsDto } from './dto/update-settings.dto';
import { setEmailCurrency } from '../../common/email/email.templates';

export interface PublicSettings {
  currency: CurrencySettings;
}

/** How long a read is served from memory before re-checking the database. */
const CACHE_TTL_MS = 60 * 1000;

@Injectable()
export class SettingsService implements OnModuleInit {
  private readonly logger = new Logger(SettingsService.name);
  private cached: PublicSettings | null = null;
  private cachedAt = 0;

  constructor(
    @InjectModel(Setting.name) private readonly settingModel: Model<SettingDocument>,
  ) {}

  /** Make sure the global settings document exists (seeded with CFA). */
  async onModuleInit() {
    try {
      await this.getSettings(true);
    } catch (error) {
      this.logger.warn(
        `Could not load settings on startup, using defaults: ${error.message}`,
      );
    }
  }

  async getSettings(forceRefresh = false): Promise<PublicSettings> {
    if (!forceRefresh && this.cached && Date.now() - this.cachedAt < CACHE_TTL_MS) {
      return this.cached;
    }

    // Insert the default document the first time; never overwrite existing values.
    const doc = await this.settingModel
      .findOneAndUpdate(
        { key: GLOBAL_SETTINGS_KEY },
        { $setOnInsert: { key: GLOBAL_SETTINGS_KEY, currency: { ...DEFAULT_CURRENCY } } },
        { upsert: true, new: true, setDefaultsOnInsert: true },
      )
      .lean();

    return this.remember(doc);
  }

  async getCurrency(): Promise<CurrencySettings> {
    try {
      return (await this.getSettings()).currency;
    } catch (error) {
      this.logger.error(`Failed to read currency settings: ${error.message}`);
      return this.cached?.currency ?? { ...DEFAULT_CURRENCY };
    }
  }

  /** Format an amount the same way the storefront does, e.g. "12,500 CFA". */
  async formatAmount(amount: number): Promise<string> {
    const { symbol, position, decimals } = await this.getCurrency();
    const number = Number(amount || 0).toLocaleString('en-US', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
    if (position === 'before') {
      return symbol.length > 1 ? `${symbol} ${number}` : `${symbol}${number}`;
    }
    return `${number} ${symbol}`;
  }

  async updateSettings(dto: UpdateSettingsDto): Promise<PublicSettings> {
    const doc = await this.settingModel
      .findOneAndUpdate(
        { key: GLOBAL_SETTINGS_KEY },
        { $set: { currency: dto.currency } },
        { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true },
      )
      .lean();

    this.logger.log(
      `Currency updated to ${dto.currency.code} (${dto.currency.symbol})`,
    );
    return this.remember(doc);
  }

  private remember(doc: Setting | null): PublicSettings {
    const currency: CurrencySettings = {
      ...DEFAULT_CURRENCY,
      ...(doc?.currency ?? {}),
    };
    this.cached = { currency };
    this.cachedAt = Date.now();
    setEmailCurrency(currency);
    return this.cached;
  }
}
