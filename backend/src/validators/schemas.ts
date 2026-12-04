import { z } from 'zod';

const pinSchema = z.string().trim().regex(/^\d{6}$/, 'PIN code must be 6 digits.');

export const loginSchema = z.object({
  email: z.string().trim().email('Valid email and password are required.').transform((v) => v.toLowerCase()),
  password: z.string().min(1, 'Email and password are required.').max(128),
});

export const registerSchema = z.object({
  name: z.string().trim().min(1, 'Provide a valid name, email, and password (minimum 8 characters).').max(120),
  email: z.string().trim().email('Provide a valid email address.').transform((v) => v.toLowerCase()),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(128),
  preferredPin: z.union([pinSchema, z.literal('')]).optional(),
});

export const partnerApplySchema = z.object({
  type: z.enum(['store', 'wholesaler']),
  businessName: z.string().trim().min(2, 'Business name is required.').max(160),
  licenseNumber: z.string().trim().min(3, 'Drug license number is required.').max(80),
  ownerName: z.string().trim().min(2, 'Owner name is required.').max(120),
  email: z.string().trim().email('Valid official email is required.').transform((v) => v.toLowerCase()),
  phone: z.string().trim().max(30).optional(),
  address: z.string().trim().min(3, 'Address is required.').max(250),
  city: z.string().trim().max(80).optional(),
  state: z.string().trim().max(80).optional(),
  pin: pinSchema,
  password: z
    .string()
    .max(128)
    .optional()
    .refine((v) => !v || v.length >= 8, 'Password must be at least 8 characters when provided.'),
});

export const recoveryRequestSchema = z.object({
  email: z.string().trim().email('Enter a valid registered email address.').transform((v) => v.toLowerCase()),
});

export const recoveryResetSchema = z.object({
  token: z.string().trim().min(1, 'Recovery token is required.'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters.').max(128),
});

export const publicIssueSchema = z.object({
  category: z.string().trim().min(1, 'Category and issue description are required.').max(120),
  reference: z.string().trim().max(200).optional(),
  description: z.string().trim().min(1, 'Category and issue description are required.').max(2000),
  reporterEmail: z.union([z.string().trim().email(), z.literal('')]).optional(),
  idempotencyKey: z.string().trim().max(120).optional(),
});

export const patientPreferencesSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  preferredPin: z.union([pinSchema, z.literal('')]).optional(),
  preferredCity: z.string().trim().max(120).optional(),
});

export const favoriteToggleSchema = z.object({
  kind: z.enum(['medicine', 'store']),
  id: z.string().trim().min(1),
});

export const createBatchSchema = z.object({
  tenantId: z.string().optional(),
  medicineId: z.string().trim().min(1, 'Medicine is required.'),
  lotNumber: z.string().trim().min(1, 'Lot number is required.').max(64),
  expiryDate: z.string().trim().regex(/^\d{4}-\d{2}(-\d{2})?$/, 'Valid expiry date (YYYY-MM or YYYY-MM-DD) required.'),
  quantity: z.coerce.number().min(0, 'Quantities must be non-negative.'),
  costPrice: z.coerce.number().min(0, 'Cost price must be non-negative.'),
  sellingPrice: z.coerce.number().min(0, 'Selling price must be non-negative.'),
  threshold: z.coerce.number().min(0).optional(),
});

export const updateBatchSchema = z.object({
  tenantId: z.string().optional(),
  sellingPrice: z.coerce.number().min(0, 'Selling price cannot be negative.').optional(),
  costPrice: z.coerce.number().min(0).optional(),
  threshold: z.coerce.number().min(0).optional(),
  expiryDate: z.string().trim().regex(/^\d{4}-\d{2}(-\d{2})?$/).optional(),
});

export const adjustBatchSchema = z.object({
  tenantId: z.string().optional(),
  action: z.enum(['reconcile', 'quarantine', 'dispose']),
  quantity: z.coerce.number().optional(),
  countedQuantity: z.coerce.number().optional(),
  reason: z.string().trim().min(1, 'Reason is mandatory for inventory adjustment, quarantine, or disposal.').max(300),
});

export const createSaleSchema = z.object({
  tenantId: z.string().optional(),
  items: z
    .array(
      z.object({
        medicineId: z.string().trim().min(1),
        quantity: z.coerce.number().int().positive('Quantity must be a positive integer.'),
      })
    )
    .min(1, 'Add at least one medicine to the counter bill.'),
  discount: z.coerce.number().min(0).optional().default(0),
  paymentMode: z.enum(['cash', 'upi']).default('cash'),
  paymentStatus: z.enum(['confirmed', 'pending', 'failed']).optional().default('confirmed'),
  paymentReference: z.string().trim().max(100).optional(),
  offlineRxConfirmed: z.boolean().optional().default(false),
  pharmacistVerifiedBy: z.string().trim().max(120).optional(),
  idempotencyKey: z.string().trim().max(120).optional(),
});

export const reverseSaleSchema = z.object({
  tenantId: z.string().optional(),
  reason: z.string().trim().min(1, 'Authorization reason is required to void or return an invoice.').max(300),
});

export const createPoSchema = z.object({
  tenantId: z.string().optional(),
  supplierTenantId: z.string().trim().min(1, 'Select an approved wholesaler.'),
  lines: z
    .array(
      z.object({
        offerId: z.string().trim().min(1),
        quantity: z.coerce.number().int().positive(),
      })
    )
    .min(1, 'Select at least one order line.'),
  submitNow: z.boolean().optional().default(true),
  idempotencyKey: z.string().trim().max(120).optional(),
});

export const receivePoSchema = z.object({
  tenantId: z.string().optional(),
  lines: z
    .array(
      z.object({
        medicineId: z.string().trim().min(1),
        lotNumber: z.string().trim().max(64).optional(),
        expiryDate: z.string().trim().regex(/^\d{4}-\d{2}(-\d{2})?$/, 'Valid non-expired date is required.'),
        acceptedQty: z.coerce.number().int().min(0).default(0),
        disputedQty: z.coerce.number().int().min(0).default(0),
        sellingPrice: z.coerce.number().min(0).optional(),
      })
    )
    .min(1, 'Enter batch details for received items.'),
  note: z.string().trim().max(400).optional(),
  settlementReference: z.string().trim().max(120).optional(),
  idempotencyKey: z.string().trim().max(120).optional(),
});

export const inviteStaffSchema = z.object({
  tenantId: z.string().optional(),
  name: z.string().trim().min(1, 'Valid staff name is required.').max(120),
  email: z.string().trim().email('Valid email is required.').transform((v) => v.toLowerCase()),
  role: z.enum(['store_employee', 'pharmacist']),
  password: z
    .string()
    .max(128)
    .optional()
    .refine((v) => !v || v.length >= 8, 'Password must be at least 8 characters.'),
});

export const updateStaffSchema = z.object({
  tenantId: z.string().optional(),
  status: z.enum(['active', 'disabled']),
});

export const updateStoreSettingsSchema = z.object({
  tenantId: z.string().optional(),
  hours: z.string().trim().max(120).optional(),
  phone: z.string().trim().max(40).optional(),
  address: z.string().trim().max(250).optional(),
  pin: pinSchema.optional(),
  lowStockThresholdDefault: z.coerce.number().min(0).optional(),
});

export const createOfferSchema = z.object({
  tenantId: z.string().optional(),
  medicineId: z.string().trim().min(1),
  bulkPrice: z.coerce.number().positive('Bulk price must be positive.'),
  availableQty: z.coerce.number().int().min(0),
  minOrderQty: z.coerce.number().int().positive().default(10),
  leadTimeDays: z.coerce.number().int().positive().default(2),
});

export const updateOfferSchema = z.object({
  tenantId: z.string().optional(),
  bulkPrice: z.coerce.number().positive().optional(),
  availableQty: z.coerce.number().int().min(0).optional(),
  minOrderQty: z.coerce.number().int().positive().optional(),
  leadTimeDays: z.coerce.number().int().positive().optional(),
  status: z.enum(['active', 'inactive']).optional(),
});

export const decidePoSchema = z.object({
  tenantId: z.string().optional(),
  decision: z.enum(['accept', 'reject', 'revise']),
  note: z.string().trim().max(400).optional(),
  revisedLines: z
    .array(
      z.object({
        medicineId: z.string().trim().min(1),
        agreedQty: z.coerce.number().int().positive().optional(),
        unitPrice: z.coerce.number().positive().optional(),
      })
    )
    .optional(),
});

export const adminOrgDecisionSchema = z.object({
  decision: z.enum(['approved', 'rejected', 'suspended']),
  reason: z.string().trim().min(1, 'Governance reason is required.').max(400),
});

export const adminCreateCatalogSchema = z.object({
  name: z.string().trim().min(1).max(160),
  genericName: z.string().trim().min(1).max(160),
  brandExample: z.string().trim().max(120).optional(),
  strength: z.string().trim().min(1).max(80),
  dosageForm: z.string().trim().min(1).max(80),
  packSize: z.string().trim().min(1).max(80),
  unitsPerPack: z.coerce.number().int().min(1).default(10),
  unitLabel: z.string().trim().min(1).max(30).default('tab'),
  classification: z.enum(['otc', 'rx_required', 'strict_rx', 'unknown']).default('rx_required'),
});

export const adminUpdateCatalogSchema = z.object({
  classification: z.enum(['otc', 'rx_required', 'strict_rx', 'unknown']).optional(),
  status: z.enum(['active', 'draft', 'retired']).optional(),
  mergedIntoId: z.string().trim().min(1).optional(),
  mergeReason: z.string().trim().max(300).optional(),
});

export const adminResolveIssueSchema = z.object({
  status: z.enum(['investigating', 'resolved']),
  resolutionReason: z.string().trim().min(1, 'Resolution reason is required.').max(500),
});
