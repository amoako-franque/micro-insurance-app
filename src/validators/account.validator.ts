import { z } from 'zod';

export const getLinkedAccountsSchema = z.object({
  query: z.object({}).optional(),
});

export const unlinkAccountSchema = z.object({
  params: z.object({
    id: z.string().min(1, 'Linked account ID is required'),
  }),
});

export const getOAuthAnalyticsSchema = z.object({
  query: z
    .object({
      provider: z.string().optional(),
      action: z.string().optional(),
      success: z.string().optional(),
      startDate: z.string().datetime().optional(),
      endDate: z.string().datetime().optional(),
    })
    .optional(),
});

