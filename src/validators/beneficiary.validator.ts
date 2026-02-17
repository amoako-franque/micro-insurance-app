import { z } from 'zod';

export const createBeneficiarySchema = z.object({
  body: z.object({
    firstName: z.string().min(1, 'First name is required').max(100, 'First name is too long'),
    lastName: z.string().min(1, 'Last name is required').max(100, 'Last name is too long'),
    relationship: z.string().min(1, 'Relationship is required'),
    dateOfBirth: z
      .string()
      .datetime('Invalid date format')
      .or(z.date())
      .transform((val) => (typeof val === 'string' ? new Date(val) : val))
      .refine((date) => date < new Date(), {
        message: 'Date of birth must be in the past',
      }),
    phoneNumber: z.string().optional(),
    email: z.string().email('Invalid email format').optional().or(z.literal('')),
  }),
});

export const getUserBeneficiariesSchema = z.object({
  query: z.object({}).optional(),
});

export const getBeneficiarySchema = z.object({
  params: z.object({
    id: z.string().min(1, 'Beneficiary ID is required'),
  }),
});

export const updateBeneficiarySchema = z.object({
  params: z.object({
    id: z.string().min(1, 'Beneficiary ID is required'),
  }),
  body: z.object({
    firstName: z.string().min(1, 'First name is required').max(100, 'First name is too long').optional(),
    lastName: z.string().min(1, 'Last name is required').max(100, 'Last name is too long').optional(),
    relationship: z.string().min(1, 'Relationship is required').optional(),
    dateOfBirth: z
      .string()
      .datetime('Invalid date format')
      .or(z.date())
      .transform((val) => (typeof val === 'string' ? new Date(val) : val))
      .refine((date) => date < new Date(), {
        message: 'Date of birth must be in the past',
      })
      .optional(),
    phoneNumber: z.string().optional(),
    email: z.string().email('Invalid email format').optional().or(z.literal('')),
  }),
});

export const deleteBeneficiarySchema = z.object({
  params: z.object({
    id: z.string().min(1, 'Beneficiary ID is required'),
  }),
});

export const getPolicyBeneficiariesSchema = z.object({
  params: z.object({
    policyId: z.string().min(1, 'Policy ID is required'),
  }),
});

