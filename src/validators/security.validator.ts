import { z } from 'zod';

export const getSecuritySettingsSchema = z.object({
  query: z.object({}).optional(),
});

export const updateSecuritySettingsSchema = z.object({
  body: z.object({
    recoveryEmail: z.string().email('Invalid email format').optional().or(z.literal('')),
    recoveryPhone: z.string().optional(),
  }),
});

export const getSecuritySummarySchema = z.object({
  query: z.object({}).optional(),
});

