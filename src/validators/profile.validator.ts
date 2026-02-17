import { z } from 'zod';

const phoneSchema = z
  .string()
  .min(10, 'Phone number must be at least 10 digits')
  .max(15, 'Phone number must be at most 15 digits')
  .regex(/^\+?[1-9]\d{1,14}$/, 'Invalid phone number format')
  .optional();

/**
 * Update profile schema
 */
export const updateProfileSchema = z.object({
  body: z.object({
    firstName: z
      .string()
      .min(1, 'First name is required')
      .max(50, 'First name too long')
      .optional(),
    lastName: z.string().min(1, 'Last name is required').max(50, 'Last name too long').optional(),
    address: z.string().max(200, 'Address too long').optional(),
    city: z.string().max(100, 'City name too long').optional(),
    state: z.string().max(100, 'State name too long').optional(),
    zipCode: z.string().max(20, 'Zip code too long').optional(),
    occupation: z.string().max(100, 'Occupation too long').optional(),
    employmentStatus: z.string().max(50, 'Employment status too long').optional(),
    phoneNumber: phoneSchema,
  }),
});

/**
 * KYC document upload schema
 */
export const uploadKYCDocumentSchema = z.object({
  body: z.object({
    documentType: z.enum(
      [
        'PASSPORT',
        'NATIONAL_ID',
        'DRIVERS_LICENSE',
        'UTILITY_BILL',
        'BANK_STATEMENT',
        'PROOF_OF_ADDRESS',
        'SELFIE',
        'OTHER',
      ],
      {
        errorMap: () => ({
          message:
            'Invalid document type. Must be one of: PASSPORT, NATIONAL_ID, DRIVERS_LICENSE, UTILITY_BILL, BANK_STATEMENT, PROOF_OF_ADDRESS, SELFIE, OTHER',
        }),
      }
    ),
    fileUrl: z.string().url('Invalid file URL'),
    fileName: z.string().min(1, 'File name is required').max(255, 'File name too long'),
    fileSize: z
      .number()
      .int()
      .positive('File size must be positive')
      .max(10485760, 'File size exceeds 10MB limit'),
    mimeType: z
      .enum(['image/jpeg', 'image/png', 'application/pdf'], {
        errorMap: () => ({
          message: 'Invalid file type. Allowed types: image/jpeg, image/png, application/pdf',
        }),
      })
      .optional(),
    storageProvider: z.enum(['s3', 'local', 'gcs']).optional(),
    storageBucket: z.string().optional(),
    storagePath: z.string().optional(),
  }),
});

/**
 * Get KYC document schema
 */
export const getKYCDocumentSchema = z.object({
  params: z.object({
    documentId: z.string().min(1, 'Document ID is required'),
  }),
});

/**
 * Delete KYC document schema
 */
export const deleteKYCDocumentSchema = z.object({
  params: z.object({
    documentId: z.string().min(1, 'Document ID is required'),
  }),
});
