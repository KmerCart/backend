import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import * as bcrypt from 'bcryptjs';
import { User, UserDocument } from './schemas/user.schema';
import { Order } from '../orders/schemas/order.schema';
import { Review } from '../reviews/schemas/review.schema';
import { UpdateProfileDto, ChangePasswordDto } from './dto/update-profile.dto';

@Injectable()
export class UsersService {
  constructor(
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    @InjectModel(Order.name) private orderModel: Model<Order>,
    @InjectModel(Review.name) private reviewModel: Model<Review>,
  ) {}

  async findAll(filters?: any) {
    return this.userModel.find(filters).select('-password -refreshToken');
  }

  async findOne(id: string) {
    const user = await this.userModel.findById(id).select('-password -refreshToken');

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return user;
  }

  async findByEmail(email: string) {
    return this.userModel.findOne({ email });
  }

  async update(id: string, updateData: Partial<User>) {
    const user = await this.userModel
      .findByIdAndUpdate(id, updateData, { new: true })
      .select('-password -refreshToken');

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return user;
  }

  async remove(id: string) {
    const user = await this.userModel.findByIdAndUpdate(
      id,
      { isActive: false },
      { new: true },
    );

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return { message: 'User deactivated successfully' };
  }

  async getUserStats(userId: string) {
    const user = await this.findOne(userId);
    const uid = new Types.ObjectId(userId);

    const [totalOrders, totalReviews, totalSpent] = await Promise.all([
      this.orderModel.countDocuments({ customerId: uid }),
      this.reviewModel.countDocuments({ userId: uid }),
      this.orderModel.aggregate([
        { $match: { customerId: uid, status: { $ne: 'cancelled' } } },
        { $group: { _id: null, total: { $sum: '$total' } } },
      ]),
    ]);

    return {
      user,
      stats: {
        totalOrders,
        totalReviews,
        totalSpent: totalSpent[0]?.total || 0,
      },
    };
  }

  async updateProfile(userId: string, updateProfileDto: UpdateProfileDto) {
    const user = await this.userModel
      .findByIdAndUpdate(
        userId,
        { $set: updateProfileDto },
        { new: true, runValidators: true },
      )
      .select('-password -refreshToken');

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return user;
  }

  async changePassword(userId: string, changePasswordDto: ChangePasswordDto) {
    const user = await this.userModel.findById(userId).select('+password');

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const isPasswordValid = await bcrypt.compare(
      changePasswordDto.currentPassword,
      user.password,
    );

    if (!isPasswordValid) {
      throw new BadRequestException('Current password is incorrect');
    }

    const hashedPassword = await bcrypt.hash(changePasswordDto.newPassword, 10);
    user.password = hashedPassword;
    await user.save();

    return { message: 'Password changed successfully' };
  }

  async updateAvatar(userId: string, avatarUrl: string) {
    const user = await this.userModel
      .findByIdAndUpdate(
        userId,
        { avatar: avatarUrl },
        { new: true },
      )
      .select('-password -refreshToken');

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return user;
  }

  // ============== Address Book ==============

  async getAddresses(userId: string) {
    const user = await this.userModel.findById(userId).select('savedAddresses');
    if (!user) throw new NotFoundException('User not found');
    return user.savedAddresses || [];
  }

  async addAddress(userId: string, addressData: any) {
    const user = await this.userModel.findById(userId);
    if (!user) throw new NotFoundException('User not found');

    if (!user.savedAddresses) user.savedAddresses = [];

    // If this is default, unset other defaults
    if (addressData.isDefault) {
      user.savedAddresses.forEach((a: any) => (a.isDefault = false));
    }

    // If first address, make it default
    if (user.savedAddresses.length === 0) {
      addressData.isDefault = true;
    }

    user.savedAddresses.push(addressData);
    await user.save();
    return user.savedAddresses;
  }

  async updateAddress(userId: string, addressId: string, addressData: any) {
    const user = await this.userModel.findById(userId);
    if (!user) throw new NotFoundException('User not found');

    const addrIndex = (user.savedAddresses || []).findIndex(
      (a: any) => a._id?.toString() === addressId,
    );
    if (addrIndex === -1) throw new NotFoundException('Address not found');

    if (addressData.isDefault) {
      user.savedAddresses.forEach((a: any) => (a.isDefault = false));
    }

    Object.assign(user.savedAddresses[addrIndex], addressData);
    await user.save();
    return user.savedAddresses;
  }

  async removeAddress(userId: string, addressId: string) {
    const user = await this.userModel.findById(userId);
    if (!user) throw new NotFoundException('User not found');

    user.savedAddresses = (user.savedAddresses || []).filter(
      (a: any) => a._id?.toString() !== addressId,
    );
    await user.save();
    return user.savedAddresses;
  }
}
