import { z } from 'zod';
import { PaymentStatus, PaymentMethod, Currency, PaymentFrequency } from '@prisma/client';

export const createPaymentSchema = z.object({
  body: z.object({
    policyId: z.string().min(1).optional(),
    amount: z.number().positive('Amount must be positive'),
    currency: z.nativeEnum(Currency).optional(),
    paymentMethod: z.nativeEnum(PaymentMethod, {
      errorMap: () => ({ message: 'Invalid payment method' }),
    }),
    provider: z.enum(['stripe', 'paystack', 'auto']).optional().default('auto'), // Payment provider selection
    paymentMethodId: z.string().optional(), // Provider-specific payment method ID
    email: z.string().email('Invalid email format').optional(), // Required for Paystack
    phone: z.string().optional(), // Required for mobile money
    callbackUrl: z.string().url('Invalid URL format').optional(), // For Paystack redirect
    metadata: z.record(z.unknown()).optional(),
    installmentPlanId: z.string().optional(),
  }),
});

export const getUserPaymentsSchema = z.object({
  query: z
    .object({
      status: z.nativeEnum(PaymentStatus).optional(),
      policyId: z.string().optional(),
      paymentMethod: z.nativeEnum(PaymentMethod).optional(),
    })
    .optional(),
});

export const getPaymentSchema = z.object({
  params: z.object({
    paymentId: z.string().min(1, 'Payment ID is required'),
  }),
});

export const confirmPaymentSchema = z.object({
  params: z.object({
    paymentId: z.string().min(1, 'Payment ID is required'),
  }),
  body: z.object({
    transactionId: z.string().min(1, 'Transaction ID is required'),
  }),
});

export const processRefundSchema = z.object({
  params: z.object({
    paymentId: z.string().min(1, 'Payment ID is required'),
  }),
  body: z
    .object({
      amount: z.number().positive('Refund amount must be positive').optional(),
      reason: z.string().optional(),
    })
    .optional(),
});

export const createInstallmentPlanSchema = z.object({
  body: z.object({
    policyId: z.string().min(1).optional(),
    totalAmount: z.number().positive('Total amount must be positive'),
    currency: z.nativeEnum(Currency).optional(),
    installmentCount: z
      .number()
      .int()
      .min(2, 'Installment count must be at least 2')
      .max(12, 'Installment count cannot exceed 12'),
    frequency: z.nativeEnum(PaymentFrequency, {
      errorMap: () => ({ message: 'Invalid payment frequency' }),
    }),
    startDate: z
      .string()
      .datetime('Invalid date format')
      .or(z.date())
      .transform((val) => (typeof val === 'string' ? new Date(val) : val)),
  }),
});

