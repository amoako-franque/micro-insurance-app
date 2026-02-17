import { z } from 'zod';
import { PolicyStatus } from '@prisma/client';

export const createPolicyFromQuoteSchema = z.object({
  body: z.object({
    quoteId: z.string().min(1, 'Quote ID is required'),
    autoRenew: z.boolean().optional(),
    beneficiaryIds: z
      .array(
        z.object({
          beneficiaryId: z.string().min(1, 'Beneficiary ID is required'),
          percentage: z.number().int().min(1).max(100),
        })
      )
      .optional(),
    metadata: z.record(z.unknown()).optional(),
  }),
});

export const getUserPoliciesSchema = z.object({
  query: z
    .object({
      status: z.nativeEnum(PolicyStatus).optional(),
      productId: z.string().optional(),
    })
    .optional(),
});

export const getPolicySchema = z.object({
  params: z.object({
    policyId: z.string().min(1, 'Policy ID is required'),
  }),
});

export const getPolicyByNumberSchema = z.object({
  params: z.object({
    policyNumber: z.string().min(1, 'Policy number is required'),
  }),
});

export const activatePolicySchema = z.object({
  params: z.object({
    policyId: z.string().min(1, 'Policy ID is required'),
  }),
});

export const renewPolicySchema = z.object({
  params: z.object({
    policyId: z.string().min(1, 'Policy ID is required'),
  }),
  body: z
    .object({
      autoRenew: z.boolean().optional(),
      startDate: z
        .string()
        .datetime('Invalid date format')
        .or(z.date())
        .transform((val) => (typeof val === 'string' ? new Date(val) : val))
        .optional(),
    })
    .optional(),
});

export const cancelPolicySchema = z.object({
  params: z.object({
    policyId: z.string().min(1, 'Policy ID is required'),
  }),
  body: z.object({
    reason: z.string().min(1, 'Cancellation reason is required'),
  }),
});

export const updatePolicyStatusSchema = z.object({
  params: z.object({
    policyId: z.string().min(1, 'Policy ID is required'),
  }),
  body: z.object({
    status: z.nativeEnum(PolicyStatus, {
      errorMap: () => ({ message: 'Invalid policy status' }),
    }),
  }),
});

export const manageBeneficiariesSchema = z.object({
  params: z.object({
    policyId: z.string().min(1, 'Policy ID is required'),
  }),
  body: z.object({
    beneficiaries: z
      .array(
        z.object({
          beneficiaryId: z.string().min(1, 'Beneficiary ID is required'),
          percentage: z.number().int().min(1).max(100),
        })
      )
      .min(1, 'At least one beneficiary is required'),
  }),
});
