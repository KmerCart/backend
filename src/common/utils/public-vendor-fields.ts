/**
 * Vendor fields that are safe to show publicly next to a product.
 * The business name lives under vendorProfile; never expose bank, tax or commission data.
 */
export const PUBLIC_VENDOR_FIELDS =
  'firstName lastName vendorProfile.businessName vendorProfile.businessDescription vendorProfile.rating';
