import { z } from 'zod';

export const updatePreferencesSchema = z.object({
  body: z.object({
    emailEnabled: z.boolean().optional(),
    emailPolicyUpdates: z.boolean().optional(),
    emailClaimUpdates: z.boolean().optional(),
    emailPaymentUpdates: z.boolean().optional(),
    emailMarketing: z.boolean().optional(),
    smsEnabled: z.boolean().optional(),
    smsPolicyUpdates: z.boolean().optional(),
    smsClaimUpdates: z.boolean().optional(),
    smsPaymentUpdates: z.boolean().optional(),
    smsMarketing: z.boolean().optional(),
    pushEnabled: z.boolean().optional(),
    pushPolicyUpdates: z.boolean().optional(),
    pushClaimUpdates: z.boolean().optional(),
    pushPaymentUpdates: z.boolean().optional(),
  }),
});

