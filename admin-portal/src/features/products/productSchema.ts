import { z } from 'zod';

export const stockSizeSchema = z.object({
  code: z.string().trim().min(1, 'Size code is required'),
  label: z.string().trim().min(1, 'Dimensions are required'),
  weight: z.string().trim().min(1, 'Weight is required'),
  pricePerPiece: z.coerce.number().positive('Price must be greater than 0'),
});

export const productColorSchema = z.object({
  name: z.string().trim().min(1, 'Color name is required'),
  hexCode: z.string().trim().optional(),
  available: z.boolean(),
});

// ---------------------------------------------------------------------------
// Delivery Information — per-product. Stored on the same product doc.
// ---------------------------------------------------------------------------

const customDeliveryDurationSchema = z.object({
  value: z.coerce.number().int().positive('Duration must be greater than 0'),
  unit: z.enum(['minutes', 'hours', 'days']),
});

const deliveryInformationSchema = z
  .object({
    enabled: z.boolean(),
    option: z.enum([
      'within_60_minutes',
      'within_24_hours',
      'within_7_days',
      'within_15_days',
      'within_20_days',
      'custom',
    ]),
    description: z.string().trim().optional(),
    customDuration: customDeliveryDurationSchema.optional(),
  })
  .refine((d) => d.option !== 'custom' || !!d.customDuration, {
    message: 'Custom delivery duration is required',
    path: ['customDuration'],
  });

// ---------------------------------------------------------------------------
// Printing Type / Product Description — per-product.
// ---------------------------------------------------------------------------

const printingDescriptionSchema = z
  .object({
    type: z.enum(['plain_pouches', 'custom_printed', 'other']),
    customText: z.string().trim().optional(),
  })
  .refine((p) => p.type !== 'other' || (!!p.customText && p.customText.trim().length >= 2), {
    message: 'Custom description is required (min 2 characters)',
    path: ['customText'],
  });

export const productFormSchema = z.object({
  name: z.string().trim().min(2, 'Product name is required'),
  desc: z.string().trim().min(10, 'Description should be at least 10 characters'),
  categoryId: z.string().trim().optional(),
  size: z.enum(['Small', 'Medium', 'Large']),
  micron: z.coerce.number().int().positive('Micron must be a positive number'),
  material: z.string().trim().min(1, 'Material is required'),
  sealing: z.string().trim().min(1, 'Sealing type is required'),
  heatResistance: z.string().trim().min(1, 'Heat resistance is required'),
  moq: z.coerce.number().int().positive('MOQ must be a positive number'),
  discountPercent: z.coerce.number().min(0).max(100).optional(),
  inStock: z.boolean(),
  visible: z.boolean(),
  sizes: z.array(stockSizeSchema).min(1, 'Add at least one size/price tier'),
  colors: z.array(productColorSchema).optional(),
  delivery: deliveryInformationSchema,
  printing: printingDescriptionSchema,
});

/** Raw shape as entered in form fields (before zod's coerce.number() runs). */
export type ProductFormInput = z.input<typeof productFormSchema>;
/** Shape after validation/coercion — what gets submitted to Firestore. */
export type ProductFormValues = z.output<typeof productFormSchema>;

export const emptyProductForm: ProductFormInput = {
  name: '',
  desc: '',
  categoryId: '',
  size: 'Medium',
  micron: 100,
  material: '',
  sealing: '',
  heatResistance: '',
  moq: 100,
  discountPercent: 0,
  inStock: true,
  visible: true,
  sizes: [{ code: '', label: '', weight: '', pricePerPiece: 0 }],
  colors: [],
  delivery: {
    enabled: true,
    option: 'within_24_hours',
    description: '',
    customDuration: { value: 1, unit: 'days' },
  },
  printing: {
    type: 'plain_pouches',
    customText: '',
  },
};
