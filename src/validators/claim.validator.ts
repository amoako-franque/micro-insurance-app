import { z } from 'zod';
import { ClaimStatus } from '@prisma/client';

export const submitClaimSchema = z.object({
  body: z.object({
    policyId: z.string().min(1, 'Policy ID is required'),
    incidentDate: z
      .string()
      .datetime('Invalid date format')
      .or(z.date())
      .transform((val) => (typeof val === 'string' ? new Date(val) : val)),
    incidentDescription: z.string().min(10, 'Incident description must be at least 10 characters'),
    claimAmount: z.number().positive('Claim amount must be positive'),
    metadata: z.record(z.unknown()).optional(),
  }),
});

export const getUserClaimsSchema = z.object({
  query: z
    .object({
      status: z.nativeEnum(ClaimStatus).optional(),
      policyId: z.string().optional(),
    })
    .optional(),
});

export const getClaimSchema = z.object({
  params: z.object({
    claimId: z.string().min(1, 'Claim ID is required'),
  }),
});

export const uploadClaimDocumentSchema = z.object({
  params: z.object({
    claimId: z.string().min(1, 'Claim ID is required'),
  }),
  body: z.object({
    documentType: z.string().min(1, 'Document type is required').optional(),
  }),
});

export const updateClaimStatusSchema = z.object({
  params: z.object({
    claimId: z.string().min(1, 'Claim ID is required'),
  }),
  body: z.object({
    status: z.nativeEnum(ClaimStatus, {
      errorMap: () => ({ message: 'Invalid claim status' }),
    }),
    approvedAmount: z.number().positive('Approved amount must be positive').optional(),
    rejectionReason: z.string().min(1, 'Rejection reason is required').optional(),
  }),
});

