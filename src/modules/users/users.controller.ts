import {
  Controller,
  Get,
  Post,
  Param,
  Put,
  Patch,
  Body,
  Delete,
  UseGuards,
  Req,
  ForbiddenException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth, ApiBody } from '@nestjs/swagger';
import { UsersService } from './users.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AdminGuard } from '../../common/guards/admin.guard';
import { UpdateProfileDto, ChangePasswordDto } from './dto/update-profile.dto';

@ApiTags('Users')
@Controller('users')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  // ============== Profile Endpoints (Current User) ==============

  @Get('me')
  @ApiOperation({ summary: 'Get current user profile' })
  @ApiResponse({
    status: 200,
    description: 'Profile retrieved successfully',
  })
  async getMyProfile(@Req() req: any) {
    return this.usersService.findOne(req.user.id);
  }

  @Put('me')
  @ApiOperation({ summary: 'Update current user profile' })
  @ApiBody({ type: UpdateProfileDto })
  @ApiResponse({
    status: 200,
    description: 'Profile updated successfully',
  })
  async updateMyProfile(
    @Req() req: any,
    @Body() updateProfileDto: UpdateProfileDto,
  ) {
    return this.usersService.updateProfile(req.user.id, updateProfileDto);
  }

  @Patch('me/avatar')
  @ApiOperation({ summary: 'Update profile avatar' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        avatar: { type: 'string', description: 'Avatar URL from DigitalOcean Spaces' },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: 'Avatar updated successfully',
  })
  async updateAvatar(@Req() req: any, @Body('avatar') avatarUrl: string) {
    return this.usersService.updateAvatar(req.user.id, avatarUrl);
  }

  @Put('me/password')
  @ApiOperation({ summary: 'Change password' })
  @ApiBody({ type: ChangePasswordDto })
  @ApiResponse({
    status: 200,
    description: 'Password changed successfully',
  })
  @ApiResponse({
    status: 400,
    description: 'Current password is incorrect',
  })
  async changePassword(
    @Req() req: any,
    @Body() changePasswordDto: ChangePasswordDto,
  ) {
    return this.usersService.changePassword(req.user.id, changePasswordDto);
  }

  // ============== Admin/General Endpoints ==============

  @Get()
  @UseGuards(AdminGuard)
  @ApiOperation({ summary: 'Get all users (Admin only)' })
  @ApiResponse({
    status: 200,
    description: 'List of users retrieved successfully',
  })
  async findAll() {
    return this.usersService.findAll();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get user by ID' })
  @ApiResponse({
    status: 200,
    description: 'User retrieved successfully',
  })
  @ApiResponse({
    status: 404,
    description: 'User not found',
  })
  async findOne(@Req() req: any, @Param('id') id: string) {
    // Users can read own profile; admins can read any
    if (req.user.role !== 'admin' && req.user.id !== id) {
      throw new ForbiddenException('Access denied');
    }
    return this.usersService.findOne(id);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Update user' })
  @ApiResponse({
    status: 200,
    description: 'User updated successfully',
  })
  @ApiResponse({
    status: 404,
    description: 'User not found',
  })
  async update(@Req() req: any, @Param('id') id: string, @Body() updateData: any) {
    // Only admin or self (for own profile) can update
    if (req.user.role !== 'admin' && req.user.id !== id) {
      throw new ForbiddenException('Access denied');
    }
    if (req.user.role !== 'admin') {
      // The body is untyped, so the ValidationPipe whitelist doesn't apply here.
      // Self-updates may only touch profile fields (never role, isActive, verification, vendor approval...).
      const allowed = ['firstName', 'lastName', 'phone', 'avatar', 'address', 'emailOrderUpdates', 'emailMarketing'];
      const profileData = Object.fromEntries(
        Object.entries(updateData ?? {}).filter(([key]) => allowed.includes(key)),
      );
      return this.usersService.updateProfile(id, profileData as UpdateProfileDto);
    }
    // Credentials are never set through this endpoint, even by an admin
    const { password, refreshToken, ...adminData } = updateData ?? {};
    return this.usersService.update(id, adminData);
  }

  @Delete(':id')
  @UseGuards(AdminGuard)
  @ApiOperation({ summary: 'Deactivate user (Admin only)' })
  @ApiResponse({
    status: 200,
    description: 'User deactivated successfully',
  })
  @ApiResponse({
    status: 404,
    description: 'User not found',
  })
  async remove(@Param('id') id: string) {
    return this.usersService.remove(id);
  }

  @Get(':id/stats')
  @ApiOperation({ summary: 'Get user statistics' })
  @ApiResponse({
    status: 200,
    description: 'User statistics retrieved successfully',
  })
  async getUserStats(@Req() req: any, @Param('id') id: string) {
    // Users can read own stats; admins can read any
    if (req.user.role !== 'admin' && req.user.id !== id) {
      throw new ForbiddenException('Access denied');
    }
    return this.usersService.getUserStats(id);
  }

  // ============== Address Book ==============

  @Get('me/addresses')
  @ApiOperation({ summary: 'Get saved addresses' })
  async getAddresses(@Req() req: any) {
    return this.usersService.getAddresses(req.user.id);
  }

  @Post('me/addresses')
  @ApiOperation({ summary: 'Add a new address' })
  async addAddress(@Req() req: any, @Body() body: any) {
    return this.usersService.addAddress(req.user.id, body);
  }

  @Put('me/addresses/:addressId')
  @ApiOperation({ summary: 'Update an address' })
  async updateAddress(
    @Req() req: any,
    @Param('addressId') addressId: string,
    @Body() body: any,
  ) {
    return this.usersService.updateAddress(req.user.id, addressId, body);
  }

  @Delete('me/addresses/:addressId')
  @ApiOperation({ summary: 'Remove an address' })
  async removeAddress(@Req() req: any, @Param('addressId') addressId: string) {
    return this.usersService.removeAddress(req.user.id, addressId);
  }
}
