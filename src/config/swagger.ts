import swaggerJsdoc from 'swagger-jsdoc';
import config from './index';

/**
 * IMPORTANT: Swagger Schema Alignment with Validators
 *
 * When adding or updating Swagger schemas, ensure they match the validation requirements
 * defined in the corresponding Zod validators (src/validators/*.ts).
 *
 * Required alignments:
 * - minLength/maxLength must match string().min()/.max() constraints
 * - pattern must match regex() constraints
 * - required fields must match required fields in Zod schema
 * - optional fields must match .optional() in Zod schema
 * - format constraints (email, date, etc.) must match Zod format validations
 * - descriptions should explain validation rules
 *
 * Always verify Swagger docs match validators before committing changes.
 */

const options: swaggerJsdoc.Options = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'Micro Insurance API',
      version: '1.0.0',
      description: 'Production-ready micro-insurance platform API documentation',
      contact: {
        name: 'API Support',
        email: 'support@insurance.com',
      },
      license: {
        name: 'MIT',
      },
    },
    tags: [
      {
        name: 'Health',
        description: 'Health check and monitoring endpoints',
      },
      {
        name: 'Authentication',
        description: 'User authentication and authorization endpoints',
      },
      {
        name: 'Profile',
        description: 'User profile management and KYC document endpoints',
      },
      {
        name: 'Products',
        description: 'Insurance product catalog and management endpoints',
      },
      {
        name: 'Quotes',
        description: 'Insurance quote calculation and management endpoints',
      },
    ],
    servers: [
      {
        url: `${config.apiBaseUrl}/api/${config.apiVersion}`,
        description: `${config.env} server`,
      },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description: 'Enter JWT token',
        },
      },
      schemas: {
        AuthUser: {
          type: 'object',
          properties: {
            id: { type: 'string', example: 'user_123' },
            email: { type: 'string', example: 'user@example.com' },
            firstName: { type: 'string', example: 'John' },
            lastName: { type: 'string', example: 'Doe' },
            role: { type: 'string', example: 'USER' },
            status: { type: 'string', example: 'ACTIVE' },
            kycStatus: { type: 'string', example: 'NOT_STARTED' },
            emailVerified: { type: 'boolean', example: false },
            phoneVerified: { type: 'boolean', example: false },
            twoFactorEnabled: { type: 'boolean', example: false },
          },
        },
        AuthTokens: {
          type: 'object',
          properties: {
            accessToken: { type: 'string' },
            refreshToken: { type: 'string' },
            expiresIn: { type: 'integer', example: 900 },
          },
        },
        AuthLoginResponse: {
          type: 'object',
          properties: {
            user: { $ref: '#/components/schemas/AuthUser' },
            tokens: { $ref: '#/components/schemas/AuthTokens' },
          },
        },
        AuthRegisterRequest: {
          type: 'object',
          required: ['email', 'phoneNumber', 'password', 'firstName', 'lastName', 'dateOfBirth', 'country'],
          properties: {
            email: {
              type: 'string',
              format: 'email',
              description: 'Valid email address (will be lowercased and trimmed)',
            },
            phoneNumber: {
              type: 'string',
              minLength: 10,
              maxLength: 15,
              pattern: '^\\+?[1-9]\\d{1,14}$',
              example: '+233200000000',
              description: 'Phone number in international format (10-15 digits, must start with + or digit 1-9)',
            },
            password: {
              type: 'string',
              format: 'password',
              minLength: 8,
              pattern: '^(?=.*[A-Z])(?=.*[a-z])(?=.*[0-9])(?=.*[!@#$%^&*(),.?":{}|<>]).*$',
              description: 'Password must be at least 8 characters and contain uppercase, lowercase, number, and special character',
            },
            firstName: {
              type: 'string',
              minLength: 1,
              maxLength: 50,
              description: 'First name (1-50 characters)',
            },
            lastName: {
              type: 'string',
              minLength: 1,
              maxLength: 50,
              description: 'Last name (1-50 characters)',
            },
            dateOfBirth: {
              type: 'string',
              format: 'date',
              description: 'Date of birth in YYYY-MM-DD format. Must be at least 18 years old',
            },
            country: {
              type: 'string',
              minLength: 2,
              maxLength: 2,
              example: 'GH',
              description: 'ISO country code (2 characters)',
            },
            address: {
              type: 'string',
              maxLength: 200,
              description: 'Street address (optional, max 200 characters)',
            },
            city: {
              type: 'string',
              maxLength: 100,
              description: 'City name (optional, max 100 characters)',
            },
            state: {
              type: 'string',
              maxLength: 100,
              description: 'State/Province name (optional, max 100 characters)',
            },
            zipCode: {
              type: 'string',
              maxLength: 20,
              description: 'ZIP/Postal code (optional, max 20 characters)',
            },
          },
        },
        AuthLoginRequest: {
          type: 'object',
          required: ['email', 'password'],
          properties: {
            email: {
              type: 'string',
              format: 'email',
              description: 'Valid email address (will be lowercased and trimmed)',
            },
            password: {
              type: 'string',
              format: 'password',
              minLength: 1,
              description: 'User password',
            },
            twoFactorCode: {
              type: 'string',
              pattern: '^\\d{6}$',
              minLength: 6,
              maxLength: 6,
              example: '123456',
              description: '6-digit 2FA code (required if 2FA is enabled)',
            },
          },
        },
        AuthRefreshRequest: {
          type: 'object',
          required: ['refreshToken'],
          properties: {
            refreshToken: {
              type: 'string',
              minLength: 1,
              description: 'Valid refresh token',
            },
          },
        },
        AuthChangePasswordRequest: {
          type: 'object',
          required: ['currentPassword', 'newPassword'],
          properties: {
            currentPassword: {
              type: 'string',
              format: 'password',
              minLength: 1,
              description: 'Current password',
            },
            newPassword: {
              type: 'string',
              format: 'password',
              minLength: 8,
              pattern: '^(?=.*[A-Z])(?=.*[a-z])(?=.*[0-9])(?=.*[!@#$%^&*(),.?":{}|<>]).*$',
              description: 'New password must be at least 8 characters and contain uppercase, lowercase, number, and special character',
            },
          },
        },
        AuthRequestPasswordResetRequest: {
          type: 'object',
          required: ['email'],
          properties: {
            email: {
              type: 'string',
              format: 'email',
              description: 'Valid email address (will be lowercased and trimmed)',
            },
          },
        },
        AuthResetPasswordRequest: {
          type: 'object',
          required: ['email', 'resetToken', 'newPassword'],
          properties: {
            email: {
              type: 'string',
              format: 'email',
              description: 'Valid email address (will be lowercased and trimmed)',
            },
            resetToken: {
              type: 'string',
              minLength: 1,
              description: 'Password reset token received via email',
            },
            newPassword: {
              type: 'string',
              format: 'password',
              minLength: 8,
              pattern: '^(?=.*[A-Z])(?=.*[a-z])(?=.*[0-9])(?=.*[!@#$%^&*(),.?":{}|<>]).*$',
              description: 'New password must be at least 8 characters and contain uppercase, lowercase, number, and special character',
            },
          },
        },
        AuthUpdateProfileRequest: {
          type: 'object',
          properties: {
            firstName: {
              type: 'string',
              minLength: 1,
              maxLength: 50,
              description: 'First name (optional, 1-50 characters)',
            },
            lastName: {
              type: 'string',
              minLength: 1,
              maxLength: 50,
              description: 'Last name (optional, 1-50 characters)',
            },
            address: {
              type: 'string',
              maxLength: 200,
              description: 'Street address (optional, max 200 characters)',
            },
            city: {
              type: 'string',
              maxLength: 100,
              description: 'City name (optional, max 100 characters)',
            },
            state: {
              type: 'string',
              maxLength: 100,
              description: 'State/Province name (optional, max 100 characters)',
            },
            zipCode: {
              type: 'string',
              maxLength: 20,
              description: 'ZIP/Postal code (optional, max 20 characters)',
            },
            occupation: {
              type: 'string',
              maxLength: 100,
              description: 'Occupation (optional, max 100 characters)',
            },
            employmentStatus: {
              type: 'string',
              maxLength: 50,
              description: 'Employment status (optional, max 50 characters)',
            },
          },
        },
        Auth2FASetupResponse: {
          type: 'object',
          properties: {
            secret: { type: 'string' },
            qrCodeUri: { type: 'string' },
          },
        },
        Auth2FAEnableRequest: {
          type: 'object',
          required: ['token'],
          properties: {
            token: {
              type: 'string',
              pattern: '^\\d{6}$',
              minLength: 6,
              maxLength: 6,
              example: '123456',
              description: '6-digit TOTP code from authenticator app',
            },
          },
        },
        Auth2FADisableRequest: {
          type: 'object',
          required: ['password'],
          properties: {
            password: {
              type: 'string',
              format: 'password',
              minLength: 1,
              description: 'User password for verification',
            },
          },
        },
        Auth2FAVerifyRequest: {
          type: 'object',
          required: ['token'],
          properties: {
            token: {
              type: 'string',
              pattern: '^\\d{6}$',
              minLength: 6,
              maxLength: 6,
              example: '123456',
              description: '6-digit 2FA verification code',
            },
          },
        },
        AuthVerifyEmailRequest: {
          type: 'object',
          required: ['email', 'token'],
          properties: {
            email: {
              type: 'string',
              format: 'email',
              description: 'Valid email address (will be lowercased and trimmed)',
            },
            token: {
              type: 'string',
              minLength: 1,
              description: 'Email verification token received via email',
            },
          },
        },
        AuthVerifyPhoneRequest: {
          type: 'object',
          required: ['phoneNumber', 'code'],
          properties: {
            phoneNumber: {
              type: 'string',
              minLength: 10,
              maxLength: 15,
              pattern: '^\\+?[1-9]\\d{1,14}$',
              example: '+233200000000',
              description: 'Phone number in international format (10-15 digits, must start with + or digit 1-9)',
            },
            code: {
              type: 'string',
              pattern: '^\\d{6}$',
              minLength: 6,
              maxLength: 6,
              example: '123456',
              description: '6-digit phone verification code received via SMS',
            },
          },
        },
        AuthResendEmailVerificationRequest: {
          type: 'object',
          required: ['email'],
          properties: {
            email: {
              type: 'string',
              format: 'email',
              description: 'Valid email address (will be lowercased and trimmed)',
            },
          },
        },
        AuthResendPhoneVerificationRequest: {
          type: 'object',
          required: ['phoneNumber'],
          properties: {
            phoneNumber: {
              type: 'string',
              minLength: 10,
              maxLength: 15,
              pattern: '^\\+?[1-9]\\d{1,14}$',
              example: '+233200000000',
              description: 'Phone number in international format (10-15 digits, must start with + or digit 1-9)',
            },
          },
        },
        SessionInfo: {
          type: 'object',
          properties: {
            id: { type: 'string', example: 'session_123' },
            deviceName: { type: 'string', example: 'Chrome on Mac' },
            location: { type: 'string', example: 'Accra, Ghana' },
            country: { type: 'string', example: 'GH' },
            city: { type: 'string', example: 'Accra' },
            ipAddress: { type: 'string', example: '192.168.1.1' },
            userAgent: { type: 'string', example: 'Mozilla/5.0...' },
            isSuspicious: { type: 'boolean', example: false },
            lastActivityAt: { type: 'string', format: 'date-time' },
            createdAt: { type: 'string', format: 'date-time' },
            expiresAt: { type: 'string', format: 'date-time' },
          },
        },
        StandardError: {
          type: 'object',
          properties: {
            success: { type: 'boolean', example: false },
            error: {
              type: 'object',
              properties: {
                code: { type: 'string', example: 'VALIDATION_ERROR' },
                message: { type: 'string', example: 'Validation failed' },
                details: { type: 'array', items: { type: 'object' } },
              },
            },
          },
        },
        UserProfile: {
          type: 'object',
          properties: {
            id: { type: 'string', example: 'user_123' },
            email: { type: 'string', example: 'user@example.com' },
            phoneNumber: { type: 'string', example: '+233200000000' },
            firstName: { type: 'string', example: 'John' },
            lastName: { type: 'string', example: 'Doe' },
            dateOfBirth: { type: 'string', format: 'date-time' },
            address: { type: 'string', example: '123 Main St' },
            city: { type: 'string', example: 'Accra' },
            state: { type: 'string', example: 'Greater Accra' },
            zipCode: { type: 'string', example: 'GA123' },
            country: { type: 'string', example: 'GH' },
            occupation: { type: 'string', example: 'Software Engineer' },
            employmentStatus: { type: 'string', example: 'EMPLOYED' },
            kycStatus: { type: 'string', enum: ['NOT_STARTED', 'PENDING', 'APPROVED', 'REJECTED'] },
            emailVerified: { type: 'boolean' },
            phoneVerified: { type: 'boolean' },
            profileCompleted: { type: 'boolean' },
            profileCompletion: { $ref: '#/components/schemas/ProfileCompletion' },
            kycDocuments: {
              type: 'array',
              items: { $ref: '#/components/schemas/KYCDocument' },
            },
          },
        },
        ProfileCompletion: {
          type: 'object',
          properties: {
            completed: { type: 'boolean', example: false },
            percentage: { type: 'number', example: 75, minimum: 0, maximum: 100 },
            missingFields: {
              type: 'array',
              items: { type: 'string' },
              example: ['occupation', 'kycDocuments'],
            },
            requiredFields: {
              type: 'object',
              properties: {
                personalInfo: { type: 'boolean', example: true },
                contactInfo: { type: 'boolean', example: true },
                employmentInfo: { type: 'boolean', example: false },
                kycDocuments: { type: 'boolean', example: false },
              },
            },
          },
        },
        UpdateProfileRequest: {
          type: 'object',
          properties: {
            firstName: {
              type: 'string',
              minLength: 1,
              maxLength: 50,
              description: 'First name (optional)',
            },
            lastName: {
              type: 'string',
              minLength: 1,
              maxLength: 50,
              description: 'Last name (optional)',
            },
            address: {
              type: 'string',
              maxLength: 200,
              description: 'Street address (optional)',
            },
            city: {
              type: 'string',
              maxLength: 100,
              description: 'City name (optional)',
            },
            state: {
              type: 'string',
              maxLength: 100,
              description: 'State/Province name (optional)',
            },
            zipCode: {
              type: 'string',
              maxLength: 20,
              description: 'ZIP/Postal code (optional)',
            },
            occupation: {
              type: 'string',
              maxLength: 100,
              description: 'Occupation (optional)',
            },
            employmentStatus: {
              type: 'string',
              maxLength: 50,
              description: 'Employment status (optional)',
            },
            phoneNumber: {
              type: 'string',
              minLength: 10,
              maxLength: 15,
              pattern: '^\\+?[1-9]\\d{1,14}$',
              description: 'Phone number in international format (optional, will require re-verification if changed)',
            },
          },
        },
        UploadKYCDocumentRequest: {
          type: 'object',
          required: ['documentType', 'fileUrl', 'fileName', 'fileSize'],
          properties: {
            documentType: {
              type: 'string',
              enum: [
                'PASSPORT',
                'NATIONAL_ID',
                'DRIVERS_LICENSE',
                'UTILITY_BILL',
                'BANK_STATEMENT',
                'PROOF_OF_ADDRESS',
                'SELFIE',
                'OTHER',
              ],
              description: 'Type of KYC document',
            },
            fileUrl: {
              type: 'string',
              format: 'uri',
              description: 'URL of the uploaded document (from file upload service)',
            },
            fileName: {
              type: 'string',
              maxLength: 255,
              description: 'Original file name',
            },
            fileSize: {
              type: 'integer',
              minimum: 1,
              maximum: 10485760,
              description: 'File size in bytes (max 10MB)',
            },
            mimeType: {
              type: 'string',
              enum: ['image/jpeg', 'image/png', 'application/pdf'],
              description: 'MIME type of the file (optional)',
            },
            storageProvider: {
              type: 'string',
              enum: ['s3', 'local', 'gcs'],
              default: 's3',
              description: 'Storage provider (optional, defaults to s3)',
            },
            storageBucket: {
              type: 'string',
              description: 'Storage bucket name (optional)',
            },
            storagePath: {
              type: 'string',
              description: 'Storage path (optional)',
            },
          },
        },
        KYCDocument: {
          type: 'object',
          properties: {
            id: { type: 'string', example: 'doc_123' },
            documentType: {
              type: 'string',
              enum: [
                'PASSPORT',
                'NATIONAL_ID',
                'DRIVERS_LICENSE',
                'UTILITY_BILL',
                'BANK_STATEMENT',
                'PROOF_OF_ADDRESS',
                'SELFIE',
                'OTHER',
              ],
            },
            fileName: { type: 'string', example: 'passport.pdf' },
            fileSize: { type: 'integer', example: 1024000 },
            mimeType: { type: 'string', example: 'application/pdf' },
            status: {
              type: 'string',
              enum: ['NOT_STARTED', 'PENDING', 'APPROVED', 'REJECTED'],
            },
            verifiedAt: { type: 'string', format: 'date-time', nullable: true },
            rejectionReason: { type: 'string', nullable: true },
            createdAt: { type: 'string', format: 'date-time' },
            updatedAt: { type: 'string', format: 'date-time' },
          },
        },
        CreateProductRequest: {
          type: 'object',
          required: [
            'name',
            'type',
            'description',
            'baseRate',
            'minCoverage',
            'maxCoverage',
            'minDuration',
            'maxDuration',
            'termsUrl',
          ],
          properties: {
            name: { type: 'string', minLength: 1, maxLength: 200, example: 'Travel Insurance Basic' },
            type: {
              type: 'string',
              enum: ['TRAVEL', 'HEALTH_TOPUP', 'DEVICE', 'GIG_WORKER'],
              example: 'TRAVEL',
            },
            description: { type: 'string', minLength: 1, maxLength: 5000, example: 'Comprehensive travel insurance' },
            baseRate: { type: 'number', minimum: 0, example: 50.0 },
            minCoverage: { type: 'number', minimum: 0, example: 1000 },
            maxCoverage: { type: 'number', minimum: 0, example: 100000 },
            minDuration: { type: 'integer', minimum: 1, example: 1 },
            maxDuration: { type: 'integer', minimum: 1, example: 365 },
            features: { type: 'object', example: { medical: true, cancellation: true } },
            exclusions: { type: 'object', example: { preExisting: true, extremeSports: true } },
            termsUrl: { type: 'string', format: 'uri', example: 'https://example.com/terms' },
          },
        },
        UpdateProductRequest: {
          type: 'object',
          properties: {
            name: { type: 'string', minLength: 1, maxLength: 200 },
            description: { type: 'string', minLength: 1, maxLength: 5000 },
            baseRate: { type: 'number', minimum: 0 },
            minCoverage: { type: 'number', minimum: 0 },
            maxCoverage: { type: 'number', minimum: 0 },
            minDuration: { type: 'integer', minimum: 1 },
            maxDuration: { type: 'integer', minimum: 1 },
            features: { type: 'object' },
            exclusions: { type: 'object' },
            termsUrl: { type: 'string', format: 'uri' },
            isActive: { type: 'boolean' },
          },
        },
        CreateCoverageOptionRequest: {
          type: 'object',
          required: ['name', 'description', 'coverageAmount', 'premium', 'deductible'],
          properties: {
            name: { type: 'string', minLength: 1, maxLength: 200, example: 'Basic Coverage' },
            description: { type: 'string', minLength: 1, maxLength: 1000, example: 'Basic coverage option' },
            coverageAmount: { type: 'number', minimum: 0, example: 10000 },
            premium: { type: 'number', minimum: 0, example: 100.0 },
            deductible: { type: 'number', minimum: 0, example: 500 },
            isDefault: { type: 'boolean', example: false },
          },
        },
        UpdateCoverageOptionRequest: {
          type: 'object',
          properties: {
            name: { type: 'string', minLength: 1, maxLength: 200 },
            description: { type: 'string', minLength: 1, maxLength: 1000 },
            coverageAmount: { type: 'number', minimum: 0 },
            premium: { type: 'number', minimum: 0 },
            deductible: { type: 'number', minimum: 0 },
            isDefault: { type: 'boolean' },
          },
        },
        CalculateQuoteRequest: {
          type: 'object',
          required: ['productId', 'coverageAmount', 'duration', 'startDate'],
          properties: {
            productId: { type: 'string', example: 'prod_123' },
            coverageAmount: { type: 'number', minimum: 0, example: 50000 },
            duration: { type: 'integer', minimum: 1, example: 30 },
            startDate: { type: 'string', format: 'date-time', example: '2024-01-01T00:00:00Z' },
            metadata: {
              type: 'object',
              example: { destination: 'US', travelType: 'business' },
            },
          },
        },
        CreateQuoteRequest: {
          type: 'object',
          required: ['productId', 'coverageAmount', 'duration', 'startDate'],
          properties: {
            productId: { type: 'string', example: 'prod_123' },
            coverageAmount: { type: 'number', minimum: 0, example: 50000 },
            duration: { type: 'integer', minimum: 1, example: 30 },
            startDate: { type: 'string', format: 'date-time', example: '2024-01-01T00:00:00Z' },
            metadata: {
              type: 'object',
              example: { destination: 'US', travelType: 'business' },
            },
          },
        },
      },
    },
    security: [
      {
        bearerAuth: [],
      },
    ],
  },
  apis: ['./src/routes/*.ts', './src/controllers/*.ts'], // Path to the API files
};

export const setupSwagger = (): object => {
  return swaggerJsdoc(options);
};
