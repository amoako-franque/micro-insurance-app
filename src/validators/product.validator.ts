import { z } from 'zod';
import { ProductType } from '@prisma/client';

export const getProductsSchema = z.object({
  query: z
    .object({
      type: z.nativeEnum(ProductType).optional(),
      isActive: z
        .string()
        .optional()
        .transform((val) => (val === 'true' ? true : val === 'false' ? false : undefined)),
      search: z.string().optional(),
    })
    .optional(),
});

export const getProductSchema = z.object({
  params: z.object({
    productId: z.string().min(1, 'Product ID is required'),
  }),
});

export const createProductSchema = z.object({
  body: z.object({
    name: z.string().min(1, 'Product name is required').max(200, 'Product name too long'),
    type: z.nativeEnum(ProductType, { errorMap: () => ({ message: 'Invalid product type' }) }),
    description: z.string().min(1, 'Description is required').max(5000, 'Description too long'),
    baseRate: z.number().positive('Base rate must be positive'),
    minCoverage: z.number().positive('Minimum coverage must be positive'),
    maxCoverage: z.number().positive('Maximum coverage must be positive'),
    minDuration: z.number().int().positive('Minimum duration must be a positive integer'),
    maxDuration: z.number().int().positive('Maximum duration must be a positive integer'),
    features: z.record(z.unknown()).optional().default({}),
    exclusions: z.record(z.unknown()).optional().default({}),
    termsUrl: z.string().url('Invalid terms URL'),
  }),
});

export const updateProductSchema = z.object({
  params: z.object({
    productId: z.string().min(1, 'Product ID is required'),
  }),
  body: z
    .object({
      name: z.string().min(1).max(200).optional(),
      description: z.string().min(1).max(5000).optional(),
      baseRate: z.number().positive().optional(),
      minCoverage: z.number().positive().optional(),
      maxCoverage: z.number().positive().optional(),
      minDuration: z.number().int().positive().optional(),
      maxDuration: z.number().int().positive().optional(),
      features: z.record(z.unknown()).optional(),
      exclusions: z.record(z.unknown()).optional(),
      termsUrl: z.string().url().optional(),
      isActive: z.boolean().optional(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided for update',
    }),
});

export const deleteProductSchema = z.object({
  params: z.object({
    productId: z.string().min(1, 'Product ID is required'),
  }),
});

export const createCoverageOptionSchema = z.object({
  params: z.object({
    productId: z.string().min(1, 'Product ID is required'),
  }),
  body: z.object({
    name: z.string().min(1, 'Coverage option name is required').max(200),
    description: z.string().min(1, 'Description is required').max(1000),
    coverageAmount: z.number().positive('Coverage amount must be positive'),
    premium: z.number().positive('Premium must be positive'),
    deductible: z.number().min(0, 'Deductible cannot be negative'),
    isDefault: z.boolean().optional().default(false),
  }),
});

export const updateCoverageOptionSchema = z.object({
  params: z.object({
    productId: z.string().min(1, 'Product ID is required'),
    coverageOptionId: z.string().min(1, 'Coverage option ID is required'),
  }),
  body: z
    .object({
      name: z.string().min(1).max(200).optional(),
      description: z.string().min(1).max(1000).optional(),
      coverageAmount: z.number().positive().optional(),
      premium: z.number().positive().optional(),
      deductible: z.number().min(0).optional(),
      isDefault: z.boolean().optional(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided for update',
    }),
});

export const deleteCoverageOptionSchema = z.object({
  params: z.object({
    productId: z.string().min(1, 'Product ID is required'),
    coverageOptionId: z.string().min(1, 'Coverage option ID is required'),
  }),
});
