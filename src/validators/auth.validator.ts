import { z } from 'zod';

// Email validation
const emailSchema = z.string().email('Invalid email format').toLowerCase().trim();

// Phone number validation (basic - can be enhanced)
const phoneSchema = z
  .string()
  .min(10, 'Phone number must be at least 10 digits')
  .max(15, 'Phone number must be at most 15 digits')
  .regex(/^\+?[1-9]\d{1,14}$/, 'Invalid phone number format');

// Password validation
const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
  .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
  .regex(/[0-9]/, 'Password must contain at least one number')
  .regex(/[!@#$%^&*(),.?":{}|<>]/, 'Password must contain at least one special character');

// Date of birth validation (must be 18+ years old)
const dateOfBirthSchema = z
  .string()
  .or(z.date())
  .transform((val) => (typeof val === 'string' ? new Date(val) : val))
  .refine((date) => !isNaN(date.getTime()), 'Invalid date')
  .refine(
    (date) => {
      const today = new Date();
      const age = today.getFullYear() - date.getFullYear();
      const monthDiff = today.getMonth() - date.getMonth();
      if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < date.getDate())) {
        return age - 1 >= 18;
      }
      return age >= 18;
    },
    { message: 'Must be at least 18 years old' }
  );

/**
 * Registration schema
 */
export const registerSchema = z.object({
  body: z.object({
    email: emailSchema,
    phoneNumber: phoneSchema,
    password: passwordSchema,
    firstName: z.string().min(1, 'First name is required').max(50, 'First name too long'),
    lastName: z.string().min(1, 'Last name is required').max(50, 'Last name too long'),
    dateOfBirth: dateOfBirthSchema,
    country: z.string().min(2, 'Country code is required').max(2, 'Invalid country code'),
    address: z.string().max(200, 'Address too long').optional(),
    city: z.string().max(100, 'City name too long').optional(),
    state: z.string().max(100, 'State name too long').optional(),
    zipCode: z.string().max(20, 'Zip code too long').optional(),
  }),
});

/**
 * Login schema
 */
export const loginSchema = z.object({
  body: z.object({
    email: emailSchema,
    password: z.string().min(1, 'Password is required'),
    twoFactorCode: z.string().length(6, '2FA code must be 6 digits').optional(),
  }),
});

/**
 * Refresh token schema
 */
export const refreshTokenSchema = z.object({
  body: z.object({
    refreshToken: z.string().min(1, 'Refresh token is required'),
  }),
});

/**
 * Password reset request schema
 */
export const requestPasswordResetSchema = z.object({
  body: z.object({
    email: emailSchema,
  }),
});

/**
 * Password reset schema
 */
export const resetPasswordSchema = z.object({
  body: z.object({
    email: emailSchema,
    resetToken: z.string().min(1, 'Reset token is required'),
    newPassword: passwordSchema,
  }),
});

/**
 * Change password schema
 */
export const changePasswordSchema = z.object({
  body: z.object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: passwordSchema,
  }),
});

/**
 * Update profile schema
 */
export const updateProfileSchema = z.object({
  body: z.object({
    firstName: z.string().min(1).max(50).optional(),
    lastName: z.string().min(1).max(50).optional(),
    address: z.string().max(200).optional(),
    city: z.string().max(100).optional(),
    state: z.string().max(100).optional(),
    zipCode: z.string().max(20).optional(),
    occupation: z.string().max(100).optional(),
    employmentStatus: z.string().max(50).optional(),
  }),
});

/**
 * Setup 2FA schema (no body needed, user from token)
 */
export const setup2FASchema = z.object({
  body: z.object({}).optional(),
});

/**
 * Enable 2FA schema
 */
export const enable2FASchema = z.object({
  body: z.object({
    token: z.string().length(6, '2FA code must be 6 digits'),
  }),
});

/**
 * Disable 2FA schema
 */
export const disable2FASchema = z.object({
  body: z.object({
    password: z.string().min(1, 'Password is required'),
  }),
});

/**
 * Verify 2FA schema
 */
export const verify2FASchema = z.object({
  body: z.object({
    token: z.string().length(6, '2FA code must be 6 digits'),
  }),
});

/**
 * Verify email schema
 */
export const verifyEmailSchema = z.object({
  body: z.object({
    email: emailSchema,
    token: z.string().min(1, 'Verification token is required'),
  }),
});

/**
 * Verify phone schema
 */
export const verifyPhoneSchema = z.object({
  body: z.object({
    phoneNumber: phoneSchema,
    code: z.string().length(6, 'Verification code must be 6 digits'),
  }),
});

/**
 * Resend email verification schema
 */
export const resendEmailVerificationSchema = z.object({
  body: z.object({
    email: emailSchema,
  }),
});

/**
 * Resend phone verification schema
 */
export const resendPhoneVerificationSchema = z.object({
  body: z.object({
    phoneNumber: phoneSchema,
  }),
});

/**
 * Apple OAuth schema
 */
export const appleAuthSchema = z.object({
  body: z.object({
    identityToken: z.string().min(1, 'Identity token is required'),
    authorizationCode: z.string().optional(),
  }),
});
