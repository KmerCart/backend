import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import {
  welcomeEmail,
  WelcomeEmailData,
  verifyEmail,
  VerifyEmailData,
  passwordResetEmail,
  PasswordResetData,
  passwordChangedEmail,
  PasswordChangedData,
  orderConfirmationEmail,
  OrderConfirmationData,
  orderStatusUpdateEmail,
  OrderStatusUpdateData,
  orderCancelledEmail,
  OrderCancelledData,
  vendorNewOrderEmail,
  VendorNewOrderData,
  vendorWelcomeEmail,
  VendorWelcomeData,
  vendorApprovedEmail,
  VendorApprovedData,
  vendorRejectedEmail,
  VendorRejectedData,
  newReviewEmail,
  NewReviewData,
  payoutNotificationEmail,
  PayoutNotificationData,
  lowStockAlertEmail,
  LowStockAlertData,
} from './email.templates';

export interface EmailOptions {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

@Injectable()
export class EmailService {
  private transporter: nodemailer.Transporter | null = null;
  private readonly logger = new Logger(EmailService.name);
  private readonly fromEmail: string;
  private readonly fromName: string;
  private readonly frontendUrl: string;
  private readonly isConfigured: boolean;

  constructor(private configService: ConfigService) {
    this.fromName =
      this.configService.get<string>('SMTP_FROM_NAME') || 'KmerCart';
    this.frontendUrl =
      this.configService.get<string>('FRONTEND_URL') || 'http://localhost:3000';

    const smtpHost = this.configService.get<string>('SMTP_HOST');
    const smtpUser = this.configService.get<string>('SMTP_USER');
    const smtpPass = this.configService.get<string>('SMTP_PASS');
    const portRaw = this.configService.get<string>('SMTP_PORT') ?? this.configService.get<number>('SMTP_PORT');
    const port = typeof portRaw === 'string' ? parseInt(portRaw, 10) : (portRaw || 587);
    const secure = this.configService.get<string>('SMTP_SECURE') === 'true';

    this.fromEmail = smtpUser || this.configService.get<string>('SMTP_FROM_EMAIL') || 'noreply@kmercart.com';

    if (smtpHost && smtpUser && smtpPass) {
      this.isConfigured = true;
      const isGmail = smtpHost.toLowerCase().includes('gmail');
      this.transporter = nodemailer.createTransport({
        host: smtpHost,
        port: Number.isNaN(port) ? 587 : port,
        secure: port === 465 || secure,
        auth: {
          user: smtpUser,
          pass: smtpPass,
        },
        ...(isGmail && port === 587
          ? { secure: false, requireTLS: true }
          : {}),
      });

      this.transporter.verify().then(() => {
        this.logger.log('SMTP connection verified successfully');
      }).catch((err) => {
        this.logger.error(`SMTP verification failed: ${err.message}. Emails may still work - check SMTP_USER/SMTP_PASS (e.g. Gmail App Password).`);
      });
    } else {
      this.isConfigured = false;
      this.logger.warn(
        'SMTP not configured (SMTP_HOST, SMTP_USER, SMTP_PASS required). Auth/order emails will be skipped.',
      );
    }
  }

  // ─── Core send method ──────────────────────────────────────────────

  async sendEmail(options: EmailOptions): Promise<boolean> {
    if (!this.isConfigured || !this.transporter) {
      this.logger.warn(`Email skipped (SMTP not configured): would send to ${options.to} - ${options.subject}`);
      return false;
    }
    try {
      await this.transporter.sendMail({
        from: `"${this.fromName}" <${this.fromEmail}>`,
        to: options.to,
        subject: options.subject,
        html: options.html,
        text: options.text || this.stripHtml(options.html),
      });

      this.logger.log(`Email sent to ${options.to}: ${options.subject}`);
      return true;
    } catch (error: any) {
      const msg = error?.message || String(error);
      this.logger.error(`Failed to send email to ${options.to}: ${msg}`);
      if (error?.code) this.logger.error(`SMTP error code: ${error.code}`);
      return false;
    }
  }

  /**
   * Send email and return promise (so callers can await and log).
   */
  private fire(to: string, template: { subject: string; html: string }): Promise<boolean> {
    return this.sendEmail({ to, ...template }).catch((err) => {
      this.logger.error(`Email failed for ${to}: ${err?.message || err}`);
      return false;
    });
  }

  // ─── Auth emails ──────────────────────────────────────────────────

  sendWelcomeEmail(to: string, firstName: string): void {
    this.fire(
      to,
      welcomeEmail({ firstName, frontendUrl: this.frontendUrl }),
    );
  }

  sendVerificationEmail(to: string, token: string, firstName: string): Promise<boolean> {
    const verificationUrl = `${this.frontendUrl}/verify-email?token=${token}`;
    return this.fire(to, verifyEmail({ firstName, verificationUrl }));
  }

  sendPasswordResetEmail(to: string, token: string, firstName: string): Promise<boolean> {
    const resetUrl = `${this.frontendUrl}/reset-password?token=${token}`;
    return this.fire(to, passwordResetEmail({ firstName, resetUrl }));
  }

  sendPasswordChangedEmail(to: string, firstName: string): void {
    this.fire(
      to,
      passwordChangedEmail({ firstName, frontendUrl: this.frontendUrl }),
    );
  }

  // ─── Order emails (customer) ──────────────────────────────────────

  sendOrderConfirmation(to: string, data: Omit<OrderConfirmationData, 'orderUrl'>): void {
    const orderUrl = `${this.frontendUrl}/orders`;
    this.fire(to, orderConfirmationEmail({ ...data, orderUrl }));
  }

  sendOrderStatusUpdate(to: string, data: Omit<OrderStatusUpdateData, 'orderUrl'>): void {
    const orderUrl = `${this.frontendUrl}/orders`;
    this.fire(to, orderStatusUpdateEmail({ ...data, orderUrl }));
  }

  sendOrderCancelled(to: string, data: Omit<OrderCancelledData, 'orderUrl'>): void {
    const orderUrl = `${this.frontendUrl}`;
    this.fire(to, orderCancelledEmail({ ...data, orderUrl }));
  }

  // ─── Order emails (vendor) ────────────────────────────────────────

  sendVendorNewOrder(to: string, data: Omit<VendorNewOrderData, 'dashboardUrl'>): void {
    const dashboardUrl = `${this.frontendUrl}/vendor/orders`;
    this.fire(to, vendorNewOrderEmail({ ...data, dashboardUrl }));
  }

  // ─── Vendor emails ────────────────────────────────────────────────

  sendVendorWelcome(to: string, data: Omit<VendorWelcomeData, 'dashboardUrl'>): void {
    const dashboardUrl = `${this.frontendUrl}/vendor/dashboard`;
    this.fire(to, vendorWelcomeEmail({ ...data, dashboardUrl }));
  }

  sendVendorApproved(to: string, data: Omit<VendorApprovedData, 'dashboardUrl'>): void {
    const dashboardUrl = `${this.frontendUrl}/vendor/dashboard`;
    this.fire(to, vendorApprovedEmail({ ...data, dashboardUrl }));
  }

  sendVendorRejected(to: string, data: Omit<VendorRejectedData, 'frontendUrl'>): void {
    this.fire(to, vendorRejectedEmail({ ...data, frontendUrl: this.frontendUrl }));
  }

  // ─── Review emails ────────────────────────────────────────────────

  sendNewReviewNotification(to: string, data: Omit<NewReviewData, 'dashboardUrl'>): void {
    const dashboardUrl = `${this.frontendUrl}/vendor/reviews`;
    this.fire(to, newReviewEmail({ ...data, dashboardUrl }));
  }

  // ─── Payout emails ───────────────────────────────────────────────

  sendPayoutNotification(to: string, data: Omit<PayoutNotificationData, 'dashboardUrl'>): void {
    const dashboardUrl = `${this.frontendUrl}/vendor/payouts`;
    this.fire(to, payoutNotificationEmail({ ...data, dashboardUrl }));
  }

  // ─── Stock alerts ─────────────────────────────────────────────────

  sendLowStockAlert(to: string, data: Omit<LowStockAlertData, 'dashboardUrl'>): void {
    const dashboardUrl = `${this.frontendUrl}/vendor/products`;
    this.fire(to, lowStockAlertEmail({ ...data, dashboardUrl }));
  }

  // ─── Util ─────────────────────────────────────────────────────────

  private stripHtml(html: string): string {
    return html.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
  }
}
