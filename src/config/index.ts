import { config } from 'dotenv';
import path from 'path';
import { z } from 'zod';

// Load environment variables
config({ path: path.resolve(__dirname, '../../.env') });

// Configuration validation schema
const configSchema = z.object({
  env: z.enum(['development', 'production', 'test']).default('development'),
  port: z.number().int().min(1).max(65535).default(3000),
  apiVersion: z.string().min(1).default('v1'),
  apiBaseUrl: z.string().url().default('http://localhost:3000'),
  database: z.object({
    url: z.string().min(1),
  }),
  redis: z.object({
    url: z.string().default('redis://localhost:6379'),
    password: z.string().optional(),
  }),
  jwt: z.object({
    secret: z.string().min(32, 'JWT secret must be at least 32 characters'),
    expiresIn: z.string().default('15m'),
    refreshSecret: z.string().min(32, 'Refresh token secret must be at least 32 characters'),
    refreshExpiresIn: z.string().default('7d'),
  }),
  argon2: z.object({
    memoryCost: z.number().int().positive().default(65536),
    timeCost: z.number().int().positive().default(3),
    parallelism: z.number().int().positive().default(4),
  }),
  rateLimit: z.object({
    windowMs: z.number().int().positive().default(900000),
    maxRequests: z.number().int().positive().default(100),
  }),
  security: z.object({
    accountLockoutAttempts: z.number().int().positive().default(5),
    accountLockoutDuration: z.number().int().positive().default(15),
    passwordMinLength: z.number().int().min(8).default(8),
    passwordRequireUppercase: z.boolean().default(true),
    passwordRequireLowercase: z.boolean().default(true),
    passwordRequireNumbers: z.boolean().default(true),
    passwordRequireSpecialChars: z.boolean().default(true),
  }),
});

interface Config {
  env: string;
  port: number;
  apiVersion: string;
  apiBaseUrl: string;
  database: {
    url: string;
  };
  redis: {
    url: string;
    password?: string;
  };
  jwt: {
    secret: string;
    expiresIn: string;
    refreshSecret: string;
    refreshExpiresIn: string;
  };
  argon2: {
    memoryCost: number; // Memory cost in KB (64 MB default)
    timeCost: number; // Time cost (iterations)
    parallelism: number; // Parallelism factor
  };
  rateLimit: {
    windowMs: number;
    maxRequests: number;
  };
  email: {
    apiKey: string;
    fromEmail: string;
    fromName: string;
  };
  sms: {
    accountSid: string;
    authToken: string;
    phoneNumber: string;
  };
  stripe: {
    secretKey: string;
    publishableKey: string;
    webhookSecret: string;
  };
  paystack: {
    secretKey: string;
    publicKey: string;
    webhookSecret: string;
  };

  aws: {
    accessKeyId: string;
    secretAccessKey: string;
    region: string;
    s3Bucket: string;
  };
  kyc: {
    apiKey: string;
    apiUrl: string;
  };
  logging: {
    level: string;
    filePath: string;
  };
  cors: {
    origin: string[];
  };
  session: {
    secret: string;
  };
  upload: {
    maxFileSize: number;
    allowedFileTypes: string[];
  };
  insurance: {
    minPolicyAmount: number;
    maxPolicyAmount: number;
    quoteExpiryDays: number;
    autoApproveClaimThreshold: number;
  };
  oauth: {
    google: {
      clientId: string;
      clientSecret: string;
      callbackUrl: string;
    };
    apple: {
      clientId: string;
      teamId: string;
      keyId: string;
      privateKey: string;
      callbackUrl: string;
    };
  };
  security: {
    accountLockoutAttempts: number;
    accountLockoutDuration: number; // minutes
    passwordMinLength: number;
    passwordRequireUppercase: boolean;
    passwordRequireLowercase: boolean;
    passwordRequireNumbers: boolean;
    passwordRequireSpecialChars: boolean;
  };
}

const appConfig: Config = {
  env: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '3000', 10),
  apiVersion: process.env.API_VERSION || 'v1',
  apiBaseUrl: process.env.API_BASE_URL || 'http://localhost:3000',

  database: {
    url: process.env.DATABASE_URL || '',
  },

  redis: {
    url: process.env.REDIS_URL || 'redis://localhost:6379',
    password: process.env.REDIS_PASSWORD,
  },

  jwt: {
    secret: process.env.JWT_SECRET || 'your-secret-key-change-in-production',
    expiresIn: process.env.JWT_EXPIRES_IN || '15m',
    refreshSecret: process.env.REFRESH_TOKEN_SECRET || 'your-refresh-secret-change-in-production',
    refreshExpiresIn: process.env.REFRESH_TOKEN_EXPIRES_IN || '7d',
  },

  argon2: {
    memoryCost: parseInt(process.env.ARGON2_MEMORY_COST || '65536', 10), // 64 MB
    timeCost: parseInt(process.env.ARGON2_TIME_COST || '3', 10), // 3 iterations
    parallelism: parseInt(process.env.ARGON2_PARALLELISM || '4', 10), // 4 threads
  },

  rateLimit: {
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '900000', 10), // 15 minutes
    maxRequests: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || '100', 10),
  },

  email: {
    apiKey: process.env.SENDGRID_API_KEY || '',
    fromEmail: process.env.SENDGRID_FROM_EMAIL || 'noreply@insurance.com',
    fromName: process.env.SENDGRID_FROM_NAME || 'Micro Insurance',
  },

  sms: {
    accountSid: process.env.TWILIO_ACCOUNT_SID || '',
    authToken: process.env.TWILIO_AUTH_TOKEN || '',
    phoneNumber: process.env.TWILIO_PHONE_NUMBER || '',
  },

  stripe: {
    secretKey: process.env.STRIPE_SECRET_KEY || '',
    publishableKey: process.env.STRIPE_PUBLISHABLE_KEY || '',
    webhookSecret: process.env.STRIPE_WEBHOOK_SECRET || '',
  },

  paystack: {
    secretKey: process.env.PAYSTACK_SECRET_KEY || '',
    publicKey: process.env.PAYSTACK_PUBLIC_KEY || '',
    webhookSecret: process.env.PAYSTACK_WEBHOOK_SECRET || '',
  },

  aws: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || '',
    region: process.env.AWS_REGION || 'us-east-1',
    s3Bucket: process.env.AWS_S3_BUCKET || 'insurance-documents',
  },

  kyc: {
    apiKey: process.env.ONFIDO_API_KEY || '',
    apiUrl: process.env.ONFIDO_API_URL || 'https://api.onfido.com/v3',
  },

  logging: {
    level: process.env.LOG_LEVEL || 'info',
    filePath: process.env.LOG_FILE_PATH || 'logs',
  },

  cors: {
    origin: process.env.CORS_ORIGIN?.split(',') || ['http://localhost:3000'],
  },

  session: {
    secret: process.env.SESSION_SECRET || 'your-session-secret-change-in-production',
  },

  upload: {
    maxFileSize: parseInt(process.env.MAX_FILE_SIZE || '10485760', 10), // 10 MB
    allowedFileTypes: process.env.ALLOWED_FILE_TYPES?.split(',') || [
      'image/jpeg',
      'image/png',
      'application/pdf',
    ],
  },

  insurance: {
    minPolicyAmount: parseInt(process.env.MIN_POLICY_AMOUNT || '100', 10),
    maxPolicyAmount: parseInt(process.env.MAX_POLICY_AMOUNT || '1000000', 10),
    quoteExpiryDays: parseInt(process.env.QUOTE_EXPIRY_DAYS || '7', 10),
    autoApproveClaimThreshold: parseInt(process.env.AUTO_APPROVE_CLAIM_THRESHOLD || '500', 10),
  },

  oauth: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID || '',
      clientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
      callbackUrl:
        process.env.GOOGLE_CALLBACK_URL || 'http://localhost:3000/api/v1/auth/google/callback',
    },
    apple: {
      clientId: process.env.APPLE_CLIENT_ID || '',
      teamId: process.env.APPLE_TEAM_ID || '',
      keyId: process.env.APPLE_KEY_ID || '',
      privateKey: process.env.APPLE_PRIVATE_KEY || '',
      callbackUrl:
        process.env.APPLE_CALLBACK_URL || 'http://localhost:3000/api/v1/auth/apple/callback',
    },
  },

  security: {
    accountLockoutAttempts: parseInt(process.env.ACCOUNT_LOCKOUT_ATTEMPTS || '5', 10),
    accountLockoutDuration: parseInt(process.env.ACCOUNT_LOCKOUT_DURATION || '15', 10), // minutes
    passwordMinLength: parseInt(process.env.PASSWORD_MIN_LENGTH || '8', 10),
    passwordRequireUppercase: process.env.PASSWORD_REQUIRE_UPPERCASE !== 'false',
    passwordRequireLowercase: process.env.PASSWORD_REQUIRE_LOWERCASE !== 'false',
    passwordRequireNumbers: process.env.PASSWORD_REQUIRE_NUMBERS !== 'false',
    passwordRequireSpecialChars: process.env.PASSWORD_REQUIRE_SPECIAL_CHARS !== 'false',
  },
};

// Validate configuration
try {
  const validatedConfig = configSchema.parse({
    env: appConfig.env,
    port: appConfig.port,
    apiVersion: appConfig.apiVersion,
    apiBaseUrl: appConfig.apiBaseUrl,
    database: appConfig.database,
    redis: appConfig.redis,
    jwt: appConfig.jwt,
    argon2: appConfig.argon2,
    rateLimit: appConfig.rateLimit,
    security: appConfig.security,
  });

  // Merge validated config back
  appConfig.env = validatedConfig.env;
  appConfig.port = validatedConfig.port;
  appConfig.apiVersion = validatedConfig.apiVersion;
  appConfig.apiBaseUrl = validatedConfig.apiBaseUrl;
} catch (error) {
  if (error instanceof z.ZodError) {
    const errorMessages = error.errors.map((e) => `${e.path.join('.')}: ${e.message}`).join(', ');
    throw new Error(`Configuration validation failed: ${errorMessages}`);
  }
  throw error;
}

// Validate critical configuration in production
if (appConfig.env === 'production') {
  if (appConfig.jwt.secret === 'your-secret-key-change-in-production') {
    throw new Error('JWT_SECRET must be set in production');
  }
  if (appConfig.jwt.refreshSecret === 'your-refresh-secret-change-in-production') {
    throw new Error('REFRESH_TOKEN_SECRET must be set in production');
  }
  if (!appConfig.database.url) {
    throw new Error('DATABASE_URL must be set in production');
  }
  if (!appConfig.redis.url || appConfig.redis.url === 'redis://localhost:6379') {
    throw new Error('REDIS_URL must be set in production');
  }
}

export default appConfig;
