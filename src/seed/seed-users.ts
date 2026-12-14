import { INestApplicationContext } from '@nestjs/common';
import { Model } from 'mongoose';
import { getModelToken } from '@nestjs/mongoose';
import * as bcrypt from 'bcryptjs';
import { User, UserRole, VendorProfile } from '../modules/users/schemas/user.schema';

const DEFAULT_PASSWORD = 'Password123!';

const adminUsers = [
  {
    email: 'admin@test.com',
    firstName: 'Admin',
    lastName: 'User',
    role: UserRole.ADMIN,
  },
];

const vendorUsers = [
  {
    email: 'vendor@test.com',
    firstName: 'Jane',
    lastName: 'Vendor',
    role: UserRole.VENDOR,
    vendorProfile: {
      businessName: 'TechStore Premium',
      businessDescription: 'Premium electronics and gadgets',
      businessAddress: {
        street: '123 Business Street',
        city: 'Douala',
        state: 'Littoral',
        zipCode: '12345',
        country: 'Cameroon',
      },
      taxId: 'TAX-123456',
      bankAccount: {
        accountNumber: '1234567890',
        routingNumber: '987654321',
        accountHolderName: 'Jane Vendor',
      },
      commissionRate: 0.15,
      isApproved: true,
      rating: 4.8,
      totalSales: 0,
      joinedDate: new Date(),
    } as VendorProfile,
  },
  {
    email: 'vendor2@test.com',
    firstName: 'Paul',
    lastName: 'Merchant',
    role: UserRole.VENDOR,
    vendorProfile: {
      businessName: 'Fashion Hub RW',
      businessDescription: 'Trendy clothing and accessories',
      businessAddress: {
        street: '45 Avenue de la Mode',
        city: 'Douala',
        state: 'Littoral',
        zipCode: '00000',
        country: 'Cameroon',
      },
      taxId: 'TAX-V2-789',
      bankAccount: {
        accountNumber: '9876543210',
        routingNumber: '123456789',
        accountHolderName: 'Paul Merchant',
      },
      commissionRate: 0.12,
      isApproved: true,
      rating: 4.5,
      totalSales: 0,
      joinedDate: new Date(),
    } as VendorProfile,
  },
  {
    email: 'vendor3@test.com',
    firstName: 'Marie',
    lastName: 'Shop',
    role: UserRole.VENDOR,
    vendorProfile: {
      businessName: 'Home & Garden Co',
      businessDescription: 'Furniture, decor, and garden essentials',
      businessAddress: {
        street: '78 Green Valley Rd',
        city: 'Yaoundé',
        state: 'Centre',
        zipCode: '67890',
        country: 'Cameroon',
      },
      taxId: 'TAX-HG-456',
      bankAccount: {
        accountNumber: '5555666677',
        routingNumber: '111222333',
        accountHolderName: 'Marie Shop',
      },
      commissionRate: 0.14,
      isApproved: true,
      rating: 4.7,
      totalSales: 0,
      joinedDate: new Date(),
    } as VendorProfile,
  },
  {
    email: 'vendor4@test.com',
    firstName: 'David',
    lastName: 'Electronics',
    role: UserRole.VENDOR,
    vendorProfile: {
      businessName: 'Gadget World',
      businessDescription: 'Phones, laptops, and tech accessories',
      businessAddress: {
        street: '12 Tech Park',
        city: 'Nairobi',
        state: 'Nairobi',
        zipCode: '00100',
        country: 'Kenya',
      },
      taxId: 'TAX-GW-321',
      bankAccount: {
        accountNumber: '3333444455',
        routingNumber: '444555666',
        accountHolderName: 'David Electronics',
      },
      commissionRate: 0.13,
      isApproved: true,
      rating: 4.9,
      totalSales: 0,
      joinedDate: new Date(),
    } as VendorProfile,
  },
  {
    email: 'vendor5@test.com',
    firstName: 'Grace',
    lastName: 'Beauty',
    role: UserRole.VENDOR,
    vendorProfile: {
      businessName: 'Glow Beauty Store',
      businessDescription: 'Skincare, makeup, and personal care',
      businessAddress: {
        street: '90 Beauty Lane',
        city: 'Accra',
        state: 'Greater Accra',
        zipCode: '00233',
        country: 'Ghana',
      },
      taxId: 'TAX-GB-654',
      bankAccount: {
        accountNumber: '7777888899',
        routingNumber: '777888999',
        accountHolderName: 'Grace Beauty',
      },
      commissionRate: 0.15,
      isApproved: true,
      rating: 4.6,
      totalSales: 0,
      joinedDate: new Date(),
    } as VendorProfile,
  },
  {
    email: 'vendor6@test.com',
    firstName: 'James',
    lastName: 'Sports',
    role: UserRole.VENDOR,
    vendorProfile: {
      businessName: 'Sports & Outdoors Pro',
      businessDescription: 'Fitness, camping, and team sports equipment',
      businessAddress: {
        street: '5 Stadium Way',
        city: 'Dakar',
        state: 'Dakar',
        zipCode: '10000',
        country: 'Senegal',
      },
      taxId: 'TAX-SP-111',
      bankAccount: {
        accountNumber: '1212121212',
        routingNumber: '212121212',
        accountHolderName: 'James Sports',
      },
      commissionRate: 0.12,
      isApproved: true,
      rating: 4.4,
      totalSales: 0,
      joinedDate: new Date(),
    } as VendorProfile,
  },
  {
    email: 'vendor7@test.com',
    firstName: 'Fatima',
    lastName: 'Books',
    role: UserRole.VENDOR,
    vendorProfile: {
      businessName: 'Book Haven',
      businessDescription: 'Books, e-books, and stationery',
      businessAddress: {
        street: '3 Library Square',
        city: 'Dar es Salaam',
        state: 'Dar es Salaam',
        zipCode: '11101',
        country: 'Tanzania',
      },
      taxId: 'TAX-BH-222',
      bankAccount: {
        accountNumber: '3434343434',
        routingNumber: '434343434',
        accountHolderName: 'Fatima Books',
      },
      commissionRate: 0.1,
      isApproved: true,
      rating: 4.8,
      totalSales: 0,
      joinedDate: new Date(),
    } as VendorProfile,
  },
  {
    email: 'vendor8@test.com',
    firstName: 'Omar',
    lastName: 'Auto',
    role: UserRole.VENDOR,
    vendorProfile: {
      businessName: 'Auto Parts East Africa',
      businessDescription: 'Car parts, accessories, and car care',
      businessAddress: {
        street: '100 Garage Road',
        city: 'Kampala',
        state: 'Central',
        zipCode: '256',
        country: 'Uganda',
      },
      taxId: 'TAX-AP-333',
      bankAccount: {
        accountNumber: '5656565656',
        routingNumber: '656565656',
        accountHolderName: 'Omar Auto',
      },
      commissionRate: 0.14,
      isApproved: true,
      rating: 4.3,
      totalSales: 0,
      joinedDate: new Date(),
    } as VendorProfile,
  },
];

const customerUsers = [
  { email: 'customer@test.com', firstName: 'John', lastName: 'Customer', role: UserRole.CUSTOMER },
  { email: 'alice@test.com', firstName: 'Alice', lastName: 'Smith', role: UserRole.CUSTOMER },
  { email: 'bob@test.com', firstName: 'Bob', lastName: 'Johnson', role: UserRole.CUSTOMER },
  { email: 'carol@test.com', firstName: 'Carol', lastName: 'Williams', role: UserRole.CUSTOMER },
  { email: 'david.c@test.com', firstName: 'David', lastName: 'Brown', role: UserRole.CUSTOMER },
  { email: 'emma@test.com', firstName: 'Emma', lastName: 'Jones', role: UserRole.CUSTOMER },
  { email: 'frank@test.com', firstName: 'Frank', lastName: 'Garcia', role: UserRole.CUSTOMER },
  { email: 'grace.c@test.com', firstName: 'Grace', lastName: 'Miller', role: UserRole.CUSTOMER },
  { email: 'henry@test.com', firstName: 'Henry', lastName: 'Davis', role: UserRole.CUSTOMER },
  { email: 'iris@test.com', firstName: 'Iris', lastName: 'Rodriguez', role: UserRole.CUSTOMER },
  { email: 'jack@test.com', firstName: 'Jack', lastName: 'Martinez', role: UserRole.CUSTOMER },
  { email: 'kate@test.com', firstName: 'Kate', lastName: 'Hernandez', role: UserRole.CUSTOMER },
  { email: 'leo@test.com', firstName: 'Leo', lastName: 'Lopez', role: UserRole.CUSTOMER },
  { email: 'mia@test.com', firstName: 'Mia', lastName: 'Gonzalez', role: UserRole.CUSTOMER },
  { email: 'noah@test.com', firstName: 'Noah', lastName: 'Wilson', role: UserRole.CUSTOMER },
  { email: 'olivia@test.com', firstName: 'Olivia', lastName: 'Anderson', role: UserRole.CUSTOMER },
  { email: 'peter@test.com', firstName: 'Peter', lastName: 'Thomas', role: UserRole.CUSTOMER },
  { email: 'quinn@test.com', firstName: 'Quinn', lastName: 'Taylor', role: UserRole.CUSTOMER },
  { email: 'rachel@test.com', firstName: 'Rachel', lastName: 'Moore', role: UserRole.CUSTOMER },
  { email: 'sam@test.com', firstName: 'Sam', lastName: 'Jackson', role: UserRole.CUSTOMER },
];

export async function seedUsers(app: INestApplicationContext): Promise<void> {
  const userModel = app.get<Model<User>>(getModelToken(User.name));
  const hashedPassword = await bcrypt.hash(DEFAULT_PASSWORD, 10);

  let created = 0;
  const allUsers = [...adminUsers, ...vendorUsers, ...customerUsers];

  for (const account of allUsers) {
    const existing = await userModel.findOne({ email: account.email }).lean();
    if (existing) {
      console.log(`   ⏭️  Skip ${account.role}: ${account.email}`);
      continue;
    }
    await userModel.create({
      ...account,
      password: hashedPassword,
      isEmailVerified: true,
      isActive: true,
    });
    created++;
    console.log(`   ✅ ${account.role}: ${account.email}`);
  }

  console.log(`\n   Users seed: ${created} created, ${allUsers.length - created} skipped.`);
  console.log(`   All passwords: ${DEFAULT_PASSWORD}\n`);
}
