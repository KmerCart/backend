import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import { ApiProperty } from '@nestjs/swagger';

export enum UserRole {
  CUSTOMER = 'customer',
  VENDOR = 'vendor',
  ADMIN = 'admin',
}

@Schema({ _id: false })
export class BankAccount {
  @ApiProperty()
  @Prop({ required: true })
  accountNumber: string;

  @ApiProperty()
  @Prop({ required: true })
  routingNumber: string;

  @ApiProperty()
  @Prop({ required: true })
  accountHolderName: string;
}

@Schema({ _id: false })
export class Address {
  @ApiProperty()
  @Prop()
  street: string;

  @ApiProperty()
  @Prop()
  city: string;

  @ApiProperty()
  @Prop()
  state: string;

  @ApiProperty()
  @Prop()
  zipCode: string;

  @ApiProperty()
  @Prop()
  country: string;
}

@Schema()
export class SavedAddress {
  @ApiProperty()
  @Prop({ required: true })
  label: string;

  @ApiProperty()
  @Prop({ required: true })
  fullName: string;

  @ApiProperty()
  @Prop({ required: true })
  street: string;

  @ApiProperty()
  @Prop({ required: true })
  city: string;

  @ApiProperty()
  @Prop({ required: true })
  state: string;

  @ApiProperty()
  @Prop({ required: true })
  zipCode: string;

  @ApiProperty()
  @Prop({ required: true })
  country: string;

  @ApiProperty()
  @Prop({ required: true })
  phone: string;

  @ApiProperty()
  @Prop({ default: false })
  isDefault: boolean;
}

export const SavedAddressSchema = SchemaFactory.createForClass(SavedAddress);

@Schema({ _id: false })
export class VendorProfile {
  @ApiProperty()
  @Prop()
  businessName: string;

  @ApiProperty()
  @Prop()
  businessDescription: string;

  @ApiProperty()
  @Prop()
  businessLogo: string;

  @ApiProperty({ type: Address })
  @Prop({ type: Address })
  businessAddress: Address;

  @ApiProperty()
  @Prop()
  taxId: string;

  @ApiProperty({ type: BankAccount })
  @Prop({ type: BankAccount })
  bankAccount: BankAccount;

  @ApiProperty()
  @Prop({ default: 0.15 })
  commissionRate: number;

  @ApiProperty()
  @Prop({ default: false })
  isApproved: boolean;

  @ApiProperty()
  @Prop({ default: 0 })
  rating: number;

  @ApiProperty()
  @Prop({ default: 0 })
  totalSales: number;

  @ApiProperty()
  @Prop({ default: Date.now })
  joinedDate: Date;
}

@Schema({ timestamps: true })
export class User {
  @ApiProperty()
  @Prop({ required: true, unique: true, lowercase: true, trim: true })
  email: string;

  @Prop({ required: false, select: false })
  password: string;

  @ApiProperty({ required: false })
  @Prop({ type: String, enum: ['google', 'facebook'] })
  provider: 'google' | 'facebook';

  @ApiProperty({ required: false })
  @Prop()
  providerId: string;

  @ApiProperty()
  @Prop({ required: true })
  firstName: string;

  @ApiProperty()
  @Prop({ required: true })
  lastName: string;

  @ApiProperty({ enum: UserRole })
  @Prop({ type: String, enum: UserRole, default: UserRole.CUSTOMER })
  role: UserRole;

  @ApiProperty()
  @Prop()
  avatar: string;

  @ApiProperty()
  @Prop()
  phone: string;

  @ApiProperty()
  @Prop({ default: false })
  isEmailVerified: boolean;

  @ApiProperty()
  @Prop({ default: true })
  isActive: boolean;

  @Prop({ select: false })
  refreshToken: string;

  @Prop()
  emailVerificationToken: string;

  @Prop()
  emailVerificationExpires: Date;

  @Prop()
  passwordResetToken: string;

  @Prop()
  passwordResetExpires: Date;

  @ApiProperty({ type: Address })
  @Prop({ type: Address })
  address: Address;

  @ApiProperty({ type: [SavedAddress] })
  @Prop({ type: [SavedAddressSchema], default: [] })
  savedAddresses: SavedAddress[];

  @ApiProperty({ required: false })
  @Prop({ default: true })
  emailOrderUpdates: boolean;

  @ApiProperty({ required: false })
  @Prop({ default: false })
  emailMarketing: boolean;

  @ApiProperty({ type: VendorProfile })
  @Prop({ type: VendorProfile })
  vendorProfile: VendorProfile;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export type UserDocument = User & Document;
export const UserSchema = SchemaFactory.createForClass(User);

// Indexes (email has unique: true in @Prop, so no duplicate index)
UserSchema.index({ role: 1 });
UserSchema.index({ provider: 1, providerId: 1 }, { unique: true, sparse: true });

// Virtual for full name
UserSchema.virtual('fullName').get(function () {
  return `${this.firstName} ${this.lastName}`;
});

// Ensure virtuals are included in JSON
UserSchema.set('toJSON', { virtuals: true });
UserSchema.set('toObject', { virtuals: true });
