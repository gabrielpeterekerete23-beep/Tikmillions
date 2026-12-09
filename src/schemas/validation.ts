import { z } from 'zod';

export const ID_PATTERN = /^[a-zA-Z0-9_\-]+$/;

export const AddressSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required').max(120),
  phone: z.string().trim().min(6, 'Valid phone number is required').max(32),
  countryCode: z.string().trim().min(2).max(4).default('NG'),
  state: z.string().trim().min(2, 'State / Region is required').max(80),
  lga: z.string().trim().max(80).optional().default(''),
  city: z.string().trim().min(1, 'City or town is required').max(80),
  streetAddress: z.string().trim().min(3, 'Street address is required').max(240),
  landmark: z.string().trim().max(160).optional().default(''),
  postalCode: z.string().trim().max(24).optional().default(''),
  deliveryInstructions: z.string().trim().max(300).optional().default(''),
  isDefault: z.boolean().default(false)
});

export type AddressFormValues = z.infer<typeof AddressSchema>;

export const SellerApplicationSchema = z.object({
  fullName: z.string().trim().min(2, 'Applicant full name is required').max(120),
  email: z.string().trim().email('Valid email is required').max(200),
  phone: z.string().trim().min(6, 'Phone number is required').max(32),
  storeName: z.string().trim().min(2, 'Store name must be at least 2 characters').max(120),
  storeDescription: z.string().trim().min(10, 'Describe your store catalog').max(1000),
  storeCategory: z.string().trim().min(2, 'Select primary category').max(80),
  businessAddress: z.string().trim().min(5, 'Business address is required').max(240),
  countryCode: z.string().trim().min(2).max(4).default('NG'),
  state: z.string().trim().min(2, 'State is required').max(80),
  idType: z.string().trim().min(2, 'Select ID type').max(60),
  idNumberLast4: z.string().trim().min(4, 'Enter last 4 digits').max(10),
  bankName: z.string().trim().min(2, 'Bank name is required').max(100),
  accountNumber: z.string().trim().min(6, 'Valid account number required').max(24),
  accountName: z.string().trim().min(2, 'Account holder name required').max(120)
});

export type SellerApplicationFormValues = z.infer<typeof SellerApplicationSchema>;

export const ProductFormSchema = z.object({
  name: z.string().trim().min(2, 'Product title is required').max(180),
  sku: z.string().trim().min(2, 'SKU is required').max(80),
  categoryId: z.string().trim().min(1, 'Category is required').max(128),
  brand: z.string().trim().max(80).optional().default(''),
  description: z.string().trim().min(10, 'Product description is required').max(4000),
  priceNaira: z.coerce.number().positive('Price must be greater than zero'),
  compareAtPriceNaira: z.coerce.number().min(0).optional(),
  stock: z.coerce.number().int().min(0, 'Stock cannot be negative'),
  badge: z.string().trim().max(40).optional().default('')
});

export type ProductFormValues = z.infer<typeof ProductFormSchema>;

export const ReviewFormSchema = z.object({
  rating: z.number().int().min(1).max(5),
  title: z.string().trim().min(2, 'Review summary is required').max(160),
  comment: z.string().trim().min(5, 'Share at least a few words').max(2000)
});

export type ReviewFormValues = z.infer<typeof ReviewFormSchema>;

export const SupportTicketSchema = z.object({
  orderId: z.string().trim().max(128).optional().default(''),
  subject: z.string().trim().min(3, 'Subject is required').max(160),
  category: z.string().trim().min(2).max(60),
  message: z.string().trim().min(10, 'Describe your issue').max(2000)
});

export type SupportTicketFormValues = z.infer<typeof SupportTicketSchema>;

export const DisputeSchema = z.object({
  reason: z.string().trim().min(3, 'Select or enter a reason').max(160),
  description: z.string().trim().min(10, 'Provide dispute details').max(2000)
});

export type DisputeFormValues = z.infer<typeof DisputeSchema>;

export const PayoutFormSchema = z.object({
  amountNaira: z.coerce.number().positive('Enter payout amount'),
  bankName: z.string().trim().min(2).max(100),
  accountNumber: z.string().trim().min(6).max(24),
  accountName: z.string().trim().min(2).max(120)
});

export type PayoutFormValues = z.infer<typeof PayoutFormSchema>;

export function sanitizeSlug(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 110);
}
