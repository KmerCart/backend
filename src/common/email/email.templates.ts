/**
 * KmerCart Email Templates
 *
 * All templates are pure functions that return HTML strings.
 * No external templating library needed.
 */

// ─── Brand constants ────────────────────────────────────────────────
const BRAND = {
  name: 'KmerCart',
  color: '#F97316', // allegro-orange
  colorDark: '#EA580C',
  colorLight: '#FFF7ED',
  gray: '#6B7280',
  grayLight: '#F3F4F6',
  grayDark: '#374151',
  green: '#059669',
  red: '#DC2626',
  blue: '#2563EB',
};

// ─── Base layout ────────────────────────────────────────────────────
function layout(content: string, preheader = ''): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="X-UA-Compatible" content="IE=edge">
  <title>${BRAND.name}</title>
  <!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><![endif]-->
  <style>
    body { margin: 0; padding: 0; -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }
    table { border-collapse: collapse; mso-table-lspace: 0pt; mso-table-rspace: 0pt; }
    img { border: 0; line-height: 100%; outline: none; text-decoration: none; -ms-interpolation-mode: bicubic; }
    a { color: ${BRAND.color}; }
    @media only screen and (max-width: 600px) {
      .container { width: 100% !important; padding: 0 16px !important; }
      .btn { width: 100% !important; }
    }
  </style>
</head>
<body style="margin:0; padding:0; background-color:#F3F4F6; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;">
  ${preheader ? `<div style="display:none;font-size:1px;color:#f3f4f6;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;">${preheader}</div>` : ''}

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#F3F4F6;">
    <tr>
      <td align="center" style="padding: 40px 0;">

        <!-- Header -->
        <table role="presentation" class="container" width="600" cellpadding="0" cellspacing="0" style="max-width:600px; width:100%;">
          <tr>
            <td align="center" style="padding: 24px 0;">
              <span style="font-size: 28px; font-weight: 800; color: ${BRAND.color}; letter-spacing: -0.5px;">${BRAND.name}</span>
            </td>
          </tr>
        </table>

        <!-- Body -->
        <table role="presentation" class="container" width="600" cellpadding="0" cellspacing="0" style="max-width:600px; width:100%; background-color:#FFFFFF; border-radius:12px; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">
          <tr>
            <td style="padding: 40px 40px 32px 40px;">
              ${content}
            </td>
          </tr>
        </table>

        <!-- Footer -->
        <table role="presentation" class="container" width="600" cellpadding="0" cellspacing="0" style="max-width:600px; width:100%;">
          <tr>
            <td style="padding: 24px 40px; text-align: center;">
              <p style="margin: 0 0 8px 0; font-size: 13px; color: ${BRAND.gray};">
                &copy; ${new Date().getFullYear()} ${BRAND.name}. All rights reserved.
              </p>
              <p style="margin: 0; font-size: 12px; color: #9CA3AF;">
                You received this email because you have an account with ${BRAND.name}.
              </p>
            </td>
          </tr>
        </table>

      </td>
    </tr>
  </table>
</body>
</html>`;
}

// ─── Reusable components ────────────────────────────────────────────

function button(text: string, url: string, color = BRAND.color): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin: 28px auto;">
  <tr>
    <td align="center" style="background-color:${color}; border-radius:8px;">
      <a href="${url}" class="btn" target="_blank" style="display:inline-block; padding:14px 32px; font-size:16px; font-weight:600; color:#FFFFFF; text-decoration:none; border-radius:8px;">
        ${text}
      </a>
    </td>
  </tr>
</table>`;
}

function heading(text: string): string {
  return `<h1 style="margin: 0 0 16px 0; font-size: 24px; font-weight: 700; color: ${BRAND.grayDark}; line-height: 1.3;">${text}</h1>`;
}

function paragraph(text: string): string {
  return `<p style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: ${BRAND.gray};">${text}</p>`;
}

function divider(): string {
  return `<hr style="border:none; border-top:1px solid #E5E7EB; margin:24px 0;">`;
}

function infoRow(label: string, value: string): string {
  return `<tr>
  <td style="padding: 8px 0; font-size: 14px; color: ${BRAND.gray}; width: 140px; vertical-align: top;">${label}</td>
  <td style="padding: 8px 0; font-size: 14px; font-weight: 600; color: ${BRAND.grayDark}; vertical-align: top;">${value}</td>
</tr>`;
}

function infoTable(rows: { label: string; value: string }[]): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin: 16px 0;">
  ${rows.map((r) => infoRow(r.label, r.value)).join('')}
</table>`;
}

function badge(text: string, color: string): string {
  const bgColor = color + '15'; // very light version
  return `<span style="display:inline-block; padding:4px 12px; border-radius:20px; font-size:12px; font-weight:600; color:${color}; background-color:${bgColor};">${text}</span>`;
}

function smallText(text: string): string {
  return `<p style="margin: 0; font-size: 12px; color: #9CA3AF; line-height: 1.5;">${text}</p>`;
}

// ─── Order item row ─────────────────────────────────────────────────

interface OrderItem {
  name: string;
  quantity: number;
  price: number;
  total: number;
  image?: string;
}

function orderItemRow(item: OrderItem): string {
  return `<tr>
  <td style="padding: 12px 0; border-bottom: 1px solid #F3F4F6;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
      <tr>
        ${item.image ? `<td width="60" style="vertical-align: top; padding-right: 12px;">
          <img src="${item.image}" width="56" height="56" alt="${item.name}" style="border-radius:8px; object-fit:cover;">
        </td>` : ''}
        <td style="vertical-align: top;">
          <p style="margin:0 0 4px 0; font-size:14px; font-weight:600; color:${BRAND.grayDark};">${item.name}</p>
          <p style="margin:0; font-size:13px; color:${BRAND.gray};">Qty: ${item.quantity} &times; ${formatCurrency(item.price)}</p>
        </td>
        <td width="100" align="right" style="vertical-align: top; font-size:14px; font-weight:600; color:${BRAND.grayDark};">
          ${formatCurrency(item.total)}
        </td>
      </tr>
    </table>
  </td>
</tr>`;
}

function orderItemsTable(items: OrderItem[]): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
  ${items.map((item) => orderItemRow(item)).join('')}
</table>`;
}

function orderTotals(subtotal: number, tax: number, shipping: number, discount: number, total: number): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top: 16px;">
  <tr>
    <td style="padding:4px 0; font-size:14px; color:${BRAND.gray};">Subtotal</td>
    <td align="right" style="padding:4px 0; font-size:14px; color:${BRAND.grayDark};">${formatCurrency(subtotal)}</td>
  </tr>
  <tr>
    <td style="padding:4px 0; font-size:14px; color:${BRAND.gray};">Tax</td>
    <td align="right" style="padding:4px 0; font-size:14px; color:${BRAND.grayDark};">${formatCurrency(tax)}</td>
  </tr>
  <tr>
    <td style="padding:4px 0; font-size:14px; color:${BRAND.gray};">Shipping</td>
    <td align="right" style="padding:4px 0; font-size:14px; color:${BRAND.grayDark};">${shipping > 0 ? formatCurrency(shipping) : 'Free'}</td>
  </tr>
  ${discount > 0 ? `<tr>
    <td style="padding:4px 0; font-size:14px; color:${BRAND.green};">Discount</td>
    <td align="right" style="padding:4px 0; font-size:14px; color:${BRAND.green};">-${formatCurrency(discount)}</td>
  </tr>` : ''}
  <tr>
    <td colspan="2" style="padding:8px 0 0 0;"><hr style="border:none; border-top:1px solid #E5E7EB; margin:0;"></td>
  </tr>
  <tr>
    <td style="padding:8px 0; font-size:16px; font-weight:700; color:${BRAND.grayDark};">Total</td>
    <td align="right" style="padding:8px 0; font-size:16px; font-weight:700; color:${BRAND.color};">${formatCurrency(total)}</td>
  </tr>
</table>`;
}

// ─── Helpers ────────────────────────────────────────────────────────

interface EmailCurrencyFormat {
  symbol: string;
  position: 'before' | 'after';
  decimals: number;
}

// Kept in sync with the admin-managed store currency by SettingsService.
let emailCurrency: EmailCurrencyFormat = { symbol: 'CFA', position: 'after', decimals: 0 };

export function setEmailCurrency(currency: EmailCurrencyFormat): void {
  emailCurrency = {
    symbol: currency.symbol,
    position: currency.position,
    decimals: currency.decimals,
  };
}

function formatCurrency(amount: number): string {
  const { symbol, position, decimals } = emailCurrency;
  const number = Number(amount || 0).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  if (position === 'before') {
    return symbol.length > 1 ? `${symbol} ${number}` : `${symbol}${number}`;
  }
  return `${number} ${symbol}`;
}

function formatDate(date: Date | string): string {
  return new Date(date).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

// Map order status to human-readable + color
const STATUS_MAP: Record<string, { label: string; color: string }> = {
  PENDING: { label: 'Pending', color: '#D97706' },
  CONFIRMED: { label: 'Confirmed', color: BRAND.blue },
  PROCESSING: { label: 'Processing', color: BRAND.blue },
  SHIPPED: { label: 'Shipped', color: '#7C3AED' },
  DELIVERED: { label: 'Delivered', color: BRAND.green },
  CANCELLED: { label: 'Cancelled', color: BRAND.red },
  REFUNDED: { label: 'Refunded', color: BRAND.gray },
};

// =====================================================================
// EMAIL TEMPLATES
// =====================================================================

// ─── 1. Welcome Email ───────────────────────────────────────────────
export interface WelcomeEmailData {
  firstName: string;
  frontendUrl: string;
}

export function welcomeEmail(data: WelcomeEmailData): { subject: string; html: string } {
  const content = `
    ${heading(`Welcome to ${BRAND.name}, ${data.firstName}!`)}
    ${paragraph(`We're excited to have you on board. ${BRAND.name} is your one-stop marketplace for quality products from trusted vendors across Cameroon.`)}
    ${paragraph('Here\'s what you can do:')}
    <table role="presentation" cellpadding="0" cellspacing="0" style="margin: 0 0 16px 0;">
      <tr><td style="padding:6px 0; font-size:14px; color:${BRAND.gray};">&#x2714;&#xFE0F; Browse thousands of products</td></tr>
      <tr><td style="padding:6px 0; font-size:14px; color:${BRAND.gray};">&#x2714;&#xFE0F; Get the best deals from local vendors</td></tr>
      <tr><td style="padding:6px 0; font-size:14px; color:${BRAND.gray};">&#x2714;&#xFE0F; Track your orders in real time</td></tr>
      <tr><td style="padding:6px 0; font-size:14px; color:${BRAND.gray};">&#x2714;&#xFE0F; Leave reviews and help the community</td></tr>
    </table>
    ${button('Start Shopping', data.frontendUrl)}
    ${paragraph('If you have any questions, just reply to this email. We\'re always happy to help.')}
  `;

  return {
    subject: `Welcome to ${BRAND.name}!`,
    html: layout(content, `Welcome to ${BRAND.name}, ${data.firstName}!`),
  };
}

// ─── 2. Email Verification ──────────────────────────────────────────
export interface VerifyEmailData {
  firstName: string;
  verificationUrl: string;
}

export function verifyEmail(data: VerifyEmailData): { subject: string; html: string } {
  const content = `
    ${heading('Verify your email address')}
    ${paragraph(`Hi ${data.firstName}, thanks for signing up! Please verify your email address to activate your account.`)}
    ${button('Verify Email', data.verificationUrl)}
    ${paragraph(`Or copy and paste this link in your browser:`)}
    ${smallText(`<a href="${data.verificationUrl}" style="color:${BRAND.color}; word-break:break-all;">${data.verificationUrl}</a>`)}
    ${divider()}
    ${smallText('This link expires in 24 hours. If you didn\'t create an account, you can safely ignore this email.')}
  `;

  return {
    subject: `Verify your email - ${BRAND.name}`,
    html: layout(content, 'Please verify your email address'),
  };
}

// ─── 3. Password Reset ──────────────────────────────────────────────
export interface PasswordResetData {
  firstName: string;
  resetUrl: string;
}

export function passwordResetEmail(data: PasswordResetData): { subject: string; html: string } {
  const content = `
    ${heading('Reset your password')}
    ${paragraph(`Hi ${data.firstName}, we received a request to reset your password. Click the button below to create a new one.`)}
    ${button('Reset Password', data.resetUrl)}
    ${paragraph('Or copy and paste this link in your browser:')}
    ${smallText(`<a href="${data.resetUrl}" style="color:${BRAND.color}; word-break:break-all;">${data.resetUrl}</a>`)}
    ${divider()}
    ${smallText('This link expires in 1 hour. If you didn\'t request this, please ignore this email or contact support.')}
  `;

  return {
    subject: `Reset your password - ${BRAND.name}`,
    html: layout(content, 'Reset your password'),
  };
}

// ─── 4. Password Changed Confirmation ───────────────────────────────
export interface PasswordChangedData {
  firstName: string;
  frontendUrl: string;
}

export function passwordChangedEmail(data: PasswordChangedData): { subject: string; html: string } {
  const content = `
    ${heading('Password changed successfully')}
    ${paragraph(`Hi ${data.firstName}, your password has been changed successfully.`)}
    ${paragraph('If you did not make this change, please contact our support team immediately.')}
    ${button('Go to KmerCart', data.frontendUrl)}
  `;

  return {
    subject: `Password changed - ${BRAND.name}`,
    html: layout(content, 'Your password has been changed'),
  };
}

// ─── 5. Order Confirmation (Customer) ───────────────────────────────
export interface OrderConfirmationData {
  firstName: string;
  orderNumber: string;
  orderDate: Date | string;
  items: OrderItem[];
  subtotal: number;
  tax: number;
  shippingCost: number;
  discount: number;
  total: number;
  shippingAddress: {
    street?: string;
    city?: string;
    state?: string;
    zipCode?: string;
    country?: string;
  };
  paymentMethod: string;
  orderUrl: string;
}

export function orderConfirmationEmail(data: OrderConfirmationData): { subject: string; html: string } {
  const addr = data.shippingAddress;
  const addressStr = [addr.street, addr.city, addr.state, addr.zipCode, addr.country].filter(Boolean).join(', ');

  const content = `
    ${heading('Order confirmed!')}
    ${paragraph(`Hi ${data.firstName}, thank you for your order. We've received it and it's being processed.`)}

    ${infoTable([
      { label: 'Order Number', value: `<strong style="color:${BRAND.color};">${data.orderNumber}</strong>` },
      { label: 'Date', value: formatDate(data.orderDate) },
      { label: 'Payment', value: data.paymentMethod },
      { label: 'Ship to', value: addressStr },
    ])}

    ${divider()}
    ${orderItemsTable(data.items)}
    ${orderTotals(data.subtotal, data.tax, data.shippingCost, data.discount, data.total)}

    ${button('View Order', data.orderUrl)}
    ${smallText('We\'ll send you another email when your order is shipped.')}
  `;

  return {
    subject: `Order confirmed #${data.orderNumber} - ${BRAND.name}`,
    html: layout(content, `Your order #${data.orderNumber} has been confirmed`),
  };
}

// ─── 6. Order Status Update (Customer) ──────────────────────────────
export interface OrderStatusUpdateData {
  firstName: string;
  orderNumber: string;
  status: string;
  note?: string;
  trackingNumber?: string;
  orderUrl: string;
}

export function orderStatusUpdateEmail(data: OrderStatusUpdateData): { subject: string; html: string } {
  const statusInfo = STATUS_MAP[data.status] || { label: data.status, color: BRAND.gray };

  let statusMessage = '';
  switch (data.status) {
    case 'CONFIRMED':
      statusMessage = 'Your order has been confirmed and is being prepared.';
      break;
    case 'PROCESSING':
      statusMessage = 'Your order is now being prepared for shipment.';
      break;
    case 'SHIPPED':
      statusMessage = 'Great news! Your order has been shipped and is on its way to you.';
      break;
    case 'DELIVERED':
      statusMessage = 'Your order has been delivered. We hope you enjoy your purchase!';
      break;
    case 'REFUNDED':
      statusMessage = 'Your order has been refunded. The amount will be returned to your payment method.';
      break;
    default:
      statusMessage = `Your order status has been updated to ${statusInfo.label}.`;
  }

  const content = `
    ${heading('Order status update')}
    ${paragraph(`Hi ${data.firstName}, here's an update on your order.`)}

    ${infoTable([
      { label: 'Order', value: `#${data.orderNumber}` },
      { label: 'Status', value: badge(statusInfo.label, statusInfo.color) },
      ...(data.trackingNumber ? [{ label: 'Tracking', value: data.trackingNumber }] : []),
    ])}

    ${divider()}
    ${paragraph(statusMessage)}
    ${data.note ? paragraph(`<em>Note: ${data.note}</em>`) : ''}

    ${button('View Order Details', data.orderUrl)}
  `;

  return {
    subject: `Order #${data.orderNumber} - ${statusInfo.label} - ${BRAND.name}`,
    html: layout(content, `Your order #${data.orderNumber} is now ${statusInfo.label}`),
  };
}

// ─── 7. Order Cancelled (Customer) ──────────────────────────────────
export interface OrderCancelledData {
  firstName: string;
  orderNumber: string;
  reason?: string;
  total: number;
  orderUrl: string;
}

export function orderCancelledEmail(data: OrderCancelledData): { subject: string; html: string } {
  const content = `
    ${heading('Order cancelled')}
    ${paragraph(`Hi ${data.firstName}, your order <strong>#${data.orderNumber}</strong> has been cancelled.`)}
    ${data.reason ? paragraph(`<strong>Reason:</strong> ${data.reason}`) : ''}
    ${paragraph(`The amount of <strong>${formatCurrency(data.total)}</strong> will be refunded to your original payment method if a payment was already made.`)}
    ${button('Continue Shopping', data.orderUrl)}
    ${smallText('If you have any questions about this cancellation, please reply to this email.')}
  `;

  return {
    subject: `Order #${data.orderNumber} cancelled - ${BRAND.name}`,
    html: layout(content, `Your order #${data.orderNumber} has been cancelled`),
  };
}

// ─── 8. New Order Notification (Vendor) ─────────────────────────────
export interface VendorNewOrderData {
  vendorName: string;
  orderNumber: string;
  customerName: string;
  items: OrderItem[];
  vendorTotal: number;
  orderDate: Date | string;
  dashboardUrl: string;
}

export function vendorNewOrderEmail(data: VendorNewOrderData): { subject: string; html: string } {
  const content = `
    ${heading('New order received!')}
    ${paragraph(`Hi ${data.vendorName}, you have a new order to fulfill.`)}

    ${infoTable([
      { label: 'Order', value: `<strong style="color:${BRAND.color};">#${data.orderNumber}</strong>` },
      { label: 'Customer', value: data.customerName },
      { label: 'Date', value: formatDate(data.orderDate) },
      { label: 'Your Revenue', value: `<strong>${formatCurrency(data.vendorTotal)}</strong>` },
    ])}

    ${divider()}
    <p style="margin:0 0 12px 0; font-size:14px; font-weight:600; color:${BRAND.grayDark};">Items to fulfill:</p>
    ${orderItemsTable(data.items)}

    ${button('View Order in Dashboard', data.dashboardUrl)}
    ${smallText('Please process this order as soon as possible for a great customer experience.')}
  `;

  return {
    subject: `New order #${data.orderNumber} - ${BRAND.name}`,
    html: layout(content, `New order #${data.orderNumber} from ${data.customerName}`),
  };
}

// ─── 9. Vendor Welcome ──────────────────────────────────────────────
export interface VendorWelcomeData {
  firstName: string;
  businessName: string;
  dashboardUrl: string;
}

export function vendorWelcomeEmail(data: VendorWelcomeData): { subject: string; html: string } {
  const content = `
    ${heading(`Welcome to ${BRAND.name}, ${data.firstName}!`)}
    ${paragraph(`Congratulations on registering <strong>${data.businessName}</strong> as a vendor on ${BRAND.name}!`)}
    ${paragraph('Your vendor account is being reviewed by our team. Once approved, you\'ll be able to:')}
    <table role="presentation" cellpadding="0" cellspacing="0" style="margin: 0 0 16px 0;">
      <tr><td style="padding:6px 0; font-size:14px; color:${BRAND.gray};">&#x1F4E6; List and manage your products</td></tr>
      <tr><td style="padding:6px 0; font-size:14px; color:${BRAND.gray};">&#x1F4CA; Track sales and analytics</td></tr>
      <tr><td style="padding:6px 0; font-size:14px; color:${BRAND.gray};">&#x1F4B0; Receive payouts to your bank account</td></tr>
      <tr><td style="padding:6px 0; font-size:14px; color:${BRAND.gray};">&#x2B50; Build your reputation with reviews</td></tr>
    </table>
    ${paragraph('In the meantime, you can start setting up your store profile and adding products.')}
    ${button('Go to Vendor Dashboard', data.dashboardUrl)}
    ${smallText('We\'ll notify you by email once your account is approved.')}
  `;

  return {
    subject: `Welcome aboard, vendor! - ${BRAND.name}`,
    html: layout(content, `Welcome to ${BRAND.name} as a vendor!`),
  };
}

// ─── 10. Vendor Approved ────────────────────────────────────────────
export interface VendorApprovedData {
  firstName: string;
  businessName: string;
  dashboardUrl: string;
}

export function vendorApprovedEmail(data: VendorApprovedData): { subject: string; html: string } {
  const content = `
    ${heading('Your vendor account is approved!')}
    ${paragraph(`Hi ${data.firstName}, great news! Your vendor account for <strong>${data.businessName}</strong> has been approved.`)}
    ${paragraph('You can now start selling on KmerCart. Add your products, set your prices, and start reaching customers across Cameroon.')}
    ${button('Start Selling', data.dashboardUrl)}
    ${smallText('If you have any questions about getting started, reply to this email.')}
  `;

  return {
    subject: `Vendor account approved! - ${BRAND.name}`,
    html: layout(content, 'Your vendor account has been approved'),
  };
}

// ─── 11. Vendor Rejected ────────────────────────────────────────────
export interface VendorRejectedData {
  firstName: string;
  businessName: string;
  reason?: string;
  frontendUrl: string;
}

export function vendorRejectedEmail(data: VendorRejectedData): { subject: string; html: string } {
  const content = `
    ${heading('Vendor application update')}
    ${paragraph(`Hi ${data.firstName}, thank you for your interest in selling on ${BRAND.name}.`)}
    ${paragraph(`Unfortunately, your vendor application for <strong>${data.businessName}</strong> was not approved at this time.`)}
    ${data.reason ? paragraph(`<strong>Reason:</strong> ${data.reason}`) : ''}
    ${paragraph('You can update your profile and reapply. Common reasons for rejection include incomplete business information or missing documentation.')}
    ${button('Update Your Profile', data.frontendUrl)}
    ${smallText('If you believe this is an error, please reply to this email.')}
  `;

  return {
    subject: `Vendor application update - ${BRAND.name}`,
    html: layout(content, 'Update on your vendor application'),
  };
}

// ─── 12. New Review Notification (Vendor) ───────────────────────────
export interface NewReviewData {
  vendorName: string;
  productName: string;
  reviewerName: string;
  rating: number;
  comment: string;
  dashboardUrl: string;
}

export function newReviewEmail(data: NewReviewData): { subject: string; html: string } {
  const stars = '★'.repeat(data.rating) + '☆'.repeat(5 - data.rating);
  const starsColor = data.rating >= 4 ? BRAND.green : data.rating >= 3 ? '#D97706' : BRAND.red;

  const content = `
    ${heading('New review on your product')}
    ${paragraph(`Hi ${data.vendorName}, ${data.reviewerName} left a review on your product.`)}

    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BRAND.grayLight}; border-radius:8px; margin:16px 0;">
      <tr>
        <td style="padding: 20px;">
          <p style="margin:0 0 8px 0; font-size:14px; font-weight:600; color:${BRAND.grayDark};">${data.productName}</p>
          <p style="margin:0 0 8px 0; font-size:20px; color:${starsColor}; letter-spacing:2px;">${stars}</p>
          <p style="margin:0; font-size:14px; color:${BRAND.gray}; font-style:italic;">"${data.comment}"</p>
          <p style="margin:8px 0 0 0; font-size:13px; color:#9CA3AF;">— ${data.reviewerName}</p>
        </td>
      </tr>
    </table>

    ${paragraph('You can respond to this review from your vendor dashboard.')}
    ${button('View Review', data.dashboardUrl)}
  `;

  return {
    subject: `New ${data.rating}-star review on ${data.productName} - ${BRAND.name}`,
    html: layout(content, `${data.reviewerName} left a ${data.rating}-star review`),
  };
}

// ─── 13. Payout Notification (Vendor) ───────────────────────────────
export interface PayoutNotificationData {
  vendorName: string;
  amount: number;
  currency?: string;
  payoutDate: Date | string;
  period: { startDate: Date | string; endDate: Date | string };
  transactionId?: string;
  dashboardUrl: string;
}

export function payoutNotificationEmail(data: PayoutNotificationData): { subject: string; html: string } {
  const content = `
    ${heading('Payout processed!')}
    ${paragraph(`Hi ${data.vendorName}, your payout has been processed and is on its way to your bank account.`)}

    ${infoTable([
      { label: 'Amount', value: `<strong style="color:${BRAND.green};">${formatCurrency(data.amount)}</strong>` },
      { label: 'Period', value: `${formatDate(data.period.startDate)} — ${formatDate(data.period.endDate)}` },
      { label: 'Processed on', value: formatDate(data.payoutDate) },
      ...(data.transactionId ? [{ label: 'Transaction ID', value: data.transactionId }] : []),
    ])}

    ${paragraph('Please allow 2-5 business days for the funds to appear in your account.')}
    ${button('View Payout Details', data.dashboardUrl)}
  `;

  return {
    subject: `Payout of ${formatCurrency(data.amount)} processed - ${BRAND.name}`,
    html: layout(content, 'Your payout has been processed'),
  };
}

// ─── 14. Low Stock Alert (Vendor) ───────────────────────────────────
export interface LowStockAlertData {
  vendorName: string;
  products: { name: string; stock: number; threshold: number }[];
  dashboardUrl: string;
}

export function lowStockAlertEmail(data: LowStockAlertData): { subject: string; html: string } {
  const rows = data.products
    .map(
      (p) =>
        `<tr>
      <td style="padding:8px 12px; border-bottom:1px solid #F3F4F6; font-size:14px; color:${BRAND.grayDark};">${p.name}</td>
      <td align="center" style="padding:8px 12px; border-bottom:1px solid #F3F4F6; font-size:14px; font-weight:600; color:${p.stock === 0 ? BRAND.red : '#D97706'};">${p.stock === 0 ? 'Out of stock' : `${p.stock} left`}</td>
    </tr>`,
    )
    .join('');

  const content = `
    ${heading('Low stock alert')}
    ${paragraph(`Hi ${data.vendorName}, some of your products are running low on stock.`)}

    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:16px 0; border:1px solid #E5E7EB; border-radius:8px; overflow:hidden;">
      <tr style="background:${BRAND.grayLight};">
        <td style="padding:10px 12px; font-size:13px; font-weight:600; color:${BRAND.grayDark};">Product</td>
        <td align="center" style="padding:10px 12px; font-size:13px; font-weight:600; color:${BRAND.grayDark};">Stock</td>
      </tr>
      ${rows}
    </table>

    ${paragraph('Restock these products to avoid missing out on sales.')}
    ${button('Manage Inventory', data.dashboardUrl)}
  `;

  return {
    subject: `Low stock alert - ${data.products.length} product(s) - ${BRAND.name}`,
    html: layout(content, `${data.products.length} product(s) are running low on stock`),
  };
}
