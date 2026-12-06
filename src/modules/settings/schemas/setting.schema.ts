import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import { ApiProperty } from '@nestjs/swagger';

export const GLOBAL_SETTINGS_KEY = 'global';

export type CurrencyPosition = 'before' | 'after';

@Schema({ _id: false })
export class CurrencySettings {
  @ApiProperty({ example: 'XAF', description: 'ISO 4217 currency code' })
  @Prop({ required: true, uppercase: true, trim: true })
  code: string;

  @ApiProperty({ example: 'CFA', description: 'Symbol shown next to amounts' })
  @Prop({ required: true, trim: true })
  symbol: string;

  @ApiProperty({ enum: ['before', 'after'], example: 'after' })
  @Prop({ type: String, enum: ['before', 'after'], required: true })
  position: CurrencyPosition;

  @ApiProperty({ example: 0, description: 'Number of decimal places shown' })
  @Prop({ required: true, min: 0, max: 3 })
  decimals: number;
}

export const CurrencySettingsSchema = SchemaFactory.createForClass(CurrencySettings);

export const DEFAULT_CURRENCY: CurrencySettings = {
  code: 'XAF',
  symbol: 'CFA',
  position: 'after',
  decimals: 0,
};

/**
 * Store-wide settings. There is a single document, identified by
 * `key: 'global'`, created on startup if it does not exist.
 */
@Schema({ timestamps: true, collection: 'settings' })
export class Setting {
  @Prop({ required: true, unique: true, default: GLOBAL_SETTINGS_KEY })
  key: string;

  @ApiProperty({ type: CurrencySettings })
  @Prop({ type: CurrencySettingsSchema, required: true, default: () => ({ ...DEFAULT_CURRENCY }) })
  currency: CurrencySettings;
}

export type SettingDocument = Setting & Document;
export const SettingSchema = SchemaFactory.createForClass(Setting);
