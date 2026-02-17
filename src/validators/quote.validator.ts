import { z } from 'zod';
import { QuoteStatus } from '@prisma/client';

export const calculateQuoteSchema = z.object({
  body: z.object({
    productId: z.string().min(1, 'Product ID is required'),
    coverageAmount: z.number().positive('Coverage amount must be positive'),
    duration: z.number().int().positive('Duration must be a positive integer'),
    startDate: z
      .string()
      .datetime('Invalid date format')
      .or(z.date())
      .transform((val) => (typeof val === 'string' ? new Date(val) : val)),
    metadata: z.record(z.unknown()).optional(),
  }),
});

export const createQuoteSchema = z.object({
  body: z.object({
    productId: z.string().min(1, 'Product ID is required'),
    coverageAmount: z.number().positive('Coverage amount must be positive'),
    duration: z.number().int().positive('Duration must be a positive integer'),
    startDate: z
      .string()
      .datetime('Invalid date format')
      .or(z.date())
      .transform((val) => (typeof val === 'string' ? new Date(val) : val)),
    metadata: z.record(z.unknown()).optional(),
  }),
});

export const getQuoteSchema = z.object({
  params: z.object({
    quoteId: z.string().min(1, 'Quote ID is required'),
  }),
});

export const getUserQuotesSchema = z.object({
  query: z
    .object({
      status: z.nativeEnum(QuoteStatus).optional(),
      productId: z.string().optional(),
    })
    .optional(),
});

export const acceptQuoteSchema = z.object({
  params: z.object({
    quoteId: z.string().min(1, 'Quote ID is required'),
  }),
});

export const rejectQuoteSchema = z.object({
  params: z.object({
    quoteId: z.string().min(1, 'Quote ID is required'),
  }),
});
