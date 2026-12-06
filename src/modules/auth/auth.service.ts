import {
  Injectable,
  ConflictException,
  UnauthorizedException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import { OAuth2Client } from 'google-auth-library';
import { User, UserDocument, UserRole } from '../users/schemas/user.schema';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { EmailService } from '../../common/email/email.service';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    private jwtService: JwtService,
    private emailService: EmailService,
    private configService: ConfigService,
  ) {}

  private generateVerificationToken(): string {
    return crypto.randomBytes(32).toString('hex');
  }

  async register(registerDto: RegisterDto) {
    const { email, password, role, vendorProfile, ...userData } = registerDto;

    // Check if user already exists
    const existingUser = await this.userModel.findOne({ email });
    if (existingUser) {
      throw new ConflictException('User with this email already exists');
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);

    // Generate email verification token
    const emailVerificationToken = this.generateVerificationToken();
    const emailVerificationExpires = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours

    // Create user
    const user = await this.userModel.create({
      email,
      password: hashedPassword,
      // Never trust the client with privileged roles: only vendor or customer.
      role: role === UserRole.VENDOR ? UserRole.VENDOR : UserRole.CUSTOMER,
      vendorProfile: vendorProfile ?? undefined,
      ...userData,
      isEmailVerified: false,
      isActive: true,
      emailVerificationToken,
      emailVerificationExpires,
    });

    // Generate tokens
    const tokens = await this.generateTokens(user);

    // Save refresh token
    await this.userModel.findByIdAndUpdate(user._id, {
      refreshToken: tokens.refreshToken,
    });

    // Send verification email (await to log failures)
    this.emailService.sendVerificationEmail(
      user.email,
      emailVerificationToken,
      user.firstName,
    ).then((ok) => {
      if (!ok) this.logger.warn(`Verification email may have failed for ${user.email}`);
    }).catch((err) => this.logger.error(`Verification email error: ${err?.message}`));

    // Send welcome email (non-blocking)
    this.emailService.sendWelcomeEmail(user.email, user.firstName);

    // If vendor, send vendor welcome email
    if (role === UserRole.VENDOR && vendorProfile?.businessName) {
      this.emailService.sendVendorWelcome(user.email, {
        firstName: user.firstName,
        businessName: vendorProfile.businessName,
      });
    }

    // Remove sensitive data
    const userObject = user.toObject();
    delete userObject.password;
    delete userObject.refreshToken;
    delete userObject.emailVerificationToken;

    return {
      user: userObject,
      ...tokens,
      message: 'Registration successful. Please check your email to verify your account.',
    };
  }

  async login(loginDto: LoginDto) {
    const { email, password } = loginDto;
    const emailNormalized = (email || '').trim().toLowerCase();

    // Find user and include password field
    const user = await this.userModel.findOne({ email: emailNormalized }).select('+password');

    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    // Social-only users must use their provider to sign in
    if (!user.password) {
      throw new UnauthorizedException('Please sign in with Google');
    }

    // Check if account is active
    if (!user.isActive) {
      throw new UnauthorizedException('Account is deactivated');
    }

    // Verify password
    const isPasswordValid = await bcrypt.compare(password, user.password);

    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    // Generate tokens
    const tokens = await this.generateTokens(user);

    // Save refresh token
    await this.userModel.findByIdAndUpdate(user._id, {
      refreshToken: tokens.refreshToken,
    });

    // Remove sensitive data
    const userObject = user.toObject();
    delete userObject.password;
    delete userObject.refreshToken;

    return {
      user: userObject,
      ...tokens,
    };
  }

  async loginWithGoogle(idToken: string) {
    const clientId = this.configService.get<string>('GOOGLE_CLIENT_ID');
    if (!clientId) {
      throw new BadRequestException('Google sign-in is not configured');
    }

    const client = new OAuth2Client(clientId);
    let payload: { sub: string; email?: string; name?: string; given_name?: string; family_name?: string; picture?: string };
    try {
      const ticket = await client.verifyIdToken({ idToken, audience: clientId });
      payload = ticket.getPayload() as typeof payload;
    } catch {
      throw new UnauthorizedException('Invalid Google token');
    }

    if (!payload?.sub || !payload?.email) {
      throw new UnauthorizedException('Invalid Google token');
    }

    return this.findOrCreateSocialUser({
      provider: 'google',
      providerId: payload.sub,
      email: payload.email.toLowerCase(),
      firstName: payload.given_name || payload.name?.split(' ')[0] || 'User',
      lastName: payload.family_name || payload.name?.split(' ').slice(1).join(' ') || '',
      avatar: payload.picture,
    });
  }

  private async findOrCreateSocialUser(params: {
    provider: 'google' | 'facebook';
    providerId: string;
    email: string;
    firstName: string;
    lastName: string;
    avatar?: string;
  }) {
    let user = await this.userModel.findOne({
      $or: [{ providerId: params.providerId, provider: params.provider }, { email: params.email }],
    });

    if (user) {
      if (user.provider !== params.provider || user.providerId !== params.providerId) {
        if (user.email === params.email) {
          throw new ConflictException(
            'This email is already registered. Please sign in with your email and password or link your account.',
          );
        }
      }
      if (!user.isActive) {
        throw new UnauthorizedException('Account is deactivated');
      }
    } else {
      user = await this.userModel.create({
        email: params.email,
        firstName: params.firstName,
        lastName: params.lastName,
        avatar: params.avatar,
        provider: params.provider,
        providerId: params.providerId,
        role: UserRole.CUSTOMER,
        isEmailVerified: true,
        isActive: true,
      });
    }

    const tokens = await this.generateTokens(user);
    await this.userModel.findByIdAndUpdate(user._id, {
      refreshToken: tokens.refreshToken,
    });

    const userObject = user.toObject();
    delete (userObject as any).password;
    delete (userObject as any).refreshToken;

    return {
      user: userObject,
      ...tokens,
    };
  }

  async validateUser(userId: string): Promise<UserDocument> {
    const user = await this.userModel.findById(userId);

    if (!user || !user.isActive) {
      throw new UnauthorizedException('User not found or inactive');
    }

    return user;
  }

  async logout(userId: string) {
    await this.userModel.findByIdAndUpdate(userId, {
      refreshToken: null,
    });

    return { message: 'Logged out successfully' };
  }

  async refreshTokens(refreshToken: string) {
    // Verify and decode the refresh token
    let payload: any;
    try {
      payload = this.jwtService.verify(refreshToken);
    } catch (error) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    // Find user with the refresh token
    const user = await this.userModel.findById(payload.sub).select('+refreshToken');

    if (!user || !user.refreshToken) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    // Verify refresh token matches
    if (user.refreshToken !== refreshToken) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    // Generate new tokens
    const tokens = await this.generateTokens(user);

    // Update refresh token
    await this.userModel.findByIdAndUpdate(user._id, {
      refreshToken: tokens.refreshToken,
    });

    return tokens;
  }

  private async generateTokens(user: UserDocument) {
    const payload = {
      sub: user._id.toString(),
      email: user.email,
      role: user.role,
    };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(payload, {
        expiresIn: '15m',
      }),
      this.jwtService.signAsync(payload, {
        expiresIn: '7d',
      }),
    ]);

    return {
      accessToken,
      refreshToken,
    };
  }

  async getProfile(userId: string) {
    const user = await this.userModel.findById(userId);

    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    return user;
  }

  async verifyEmail(token: string) {
    const user = await this.userModel.findOne({
      emailVerificationToken: token,
      emailVerificationExpires: { $gt: new Date() },
    });

    if (!user) {
      throw new BadRequestException('Invalid or expired verification token');
    }

    if (user.isEmailVerified) {
      return { message: 'Email is already verified' };
    }

    // Update user as verified
    await this.userModel.findByIdAndUpdate(user._id, {
      isEmailVerified: true,
      emailVerificationToken: null,
      emailVerificationExpires: null,
    });

    return { message: 'Email verified successfully' };
  }

  async resendVerificationEmail(email: string) {
    const user = await this.userModel.findOne({ email: email.toLowerCase() });

    if (!user) {
      // Return success even if user not found (security best practice)
      return { message: 'If the email exists, a verification link has been sent' };
    }

    if (user.isEmailVerified) {
      throw new BadRequestException('Email is already verified');
    }

    // Generate new verification token
    const emailVerificationToken = this.generateVerificationToken();
    const emailVerificationExpires = new Date(Date.now() + 24 * 60 * 60 * 1000);

    await this.userModel.findByIdAndUpdate(user._id, {
      emailVerificationToken,
      emailVerificationExpires,
    });

    // Send verification email
    await this.emailService.sendVerificationEmail(
      user.email,
      emailVerificationToken,
      user.firstName,
    );

    return { message: 'If the email exists, a verification link has been sent' };
  }

  async forgotPassword(email: string) {
    const user = await this.userModel.findOne({ email: email.toLowerCase() });

    if (!user) {
      // Return success even if user not found (security best practice)
      return { message: 'If the email exists, a password reset link has been sent' };
    }

    // Generate password reset token
    const passwordResetToken = this.generateVerificationToken();
    const passwordResetExpires = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

    await this.userModel.findByIdAndUpdate(user._id, {
      passwordResetToken,
      passwordResetExpires,
    });

    // Send password reset email
    const sent = await this.emailService.sendPasswordResetEmail(
      user.email,
      passwordResetToken,
      user.firstName,
    );
    if (!sent) this.logger.warn(`Password reset email may have failed for ${user.email}`);

    return { message: 'If the email exists, a password reset link has been sent' };
  }

  async resetPassword(token: string, newPassword: string) {
    const user = await this.userModel.findOne({
      passwordResetToken: token,
      passwordResetExpires: { $gt: new Date() },
    });

    if (!user) {
      throw new BadRequestException('Invalid or expired reset token');
    }

    // Hash new password
    const hashedPassword = await bcrypt.hash(newPassword, 10);

    // Update password and clear reset token
    await this.userModel.findByIdAndUpdate(user._id, {
      password: hashedPassword,
      passwordResetToken: null,
      passwordResetExpires: null,
      // Also clear refresh tokens to force re-login on all devices
      refreshToken: null,
    });

    // Send password changed confirmation email
    this.emailService.sendPasswordChangedEmail(user.email, user.firstName);

    return { message: 'Password reset successfully. Please login with your new password.' };
  }
}
