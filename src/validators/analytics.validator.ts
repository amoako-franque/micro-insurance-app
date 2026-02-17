import { z } from 'zod';

export const getDashboardAnalyticsSchema = z.object({
  query: z
    .object({
      startDate: z.string().datetime().optional(),
      endDate: z.string().datetime().optional(),
      userId: z.string().optional(),
    })
    .optional(),
});

export const getUserAnalyticsSchema = z.object({
  query: z
    .object({
      startDate: z.string().datetime().optional(),
      endDate: z.string().datetime().optional(),
    })
    .optional(),
});

export const getAuditLogsSchema = z.object({
  query: z
    .object({
      entity: z.string().optional(),
      action: z.string().optional(),
      startDate: z.string().datetime().optional(),
      endDate: z.string().datetime().optional(),
      limit: z.string().regex(/^\d+$/).optional(),
    })
    .optional(),
});

