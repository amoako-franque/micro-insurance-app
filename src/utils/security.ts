import argon2 from 'argon2';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import config from '../config/index';
import { authenticator } from 'otplib';

/**
 * Hash password using Argon2
 */
export const hashPassword = async (password: string): Promise<string> => {
  try {
    const hash = await argon2.hash(password, {
      type: argon2.argon2id, // Best balance of security and performance
      memoryCost: config.argon2.memoryCost, // 64 MB
      timeCost: config.argon2.timeCost, // 3 iterations
      parallelism: config.argon2.parallelism, // 4 threads
    });
    return hash;
  } catch (error) {
    throw new Error('Password hashing failed');
  }
};

/**
 * Verify password against Argon2 hash
 */
export const verifyPassword = async (password: string, hash: string): Promise<boolean> => {
  try {
    return await argon2.verify(hash, password);
  } catch (error) {
    return false;
  }
};

/**
 * Generate JWT access token
 */
export const generateAccessToken = (userId: string, role?: string): string => {
  const payload: any = { userId };
  if (role) {
    payload.role = role;
  }

  return jwt.sign(payload, config.jwt.secret, {
    expiresIn: config.jwt.expiresIn,
  } as jwt.SignOptions);
};

/**
 * Generate JWT refresh token
 */
export const generateRefreshToken = (userId: string): string => {
  return jwt.sign({ userId }, config.jwt.refreshSecret, {
    expiresIn: config.jwt.refreshExpiresIn,
  } as jwt.SignOptions);
};

/**
 * Verify JWT access token
 */
export const verifyAccessToken = (token: string): any => {
  try {
    return jwt.verify(token, config.jwt.secret);
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      throw new Error('Token expired');
    }
    if (error instanceof jwt.JsonWebTokenError) {
      throw new Error('Invalid token');
    }
    throw error;
  }
};

/**
 * Verify JWT refresh token
 */
export const verifyRefreshToken = (token: string): any => {
  try {
    return jwt.verify(token, config.jwt.refreshSecret);
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      throw new Error('Refresh token expired');
    }
    if (error instanceof jwt.JsonWebTokenError) {
      throw new Error('Invalid refresh token');
    }
    throw error;
  }
};

/**
 * Generate secure password reset token
 */
export const generateResetToken = (): string => {
  return crypto.randomBytes(32).toString('hex');
};

/**
 * Generate email verification token
 */
export const generateVerificationToken = (): string => {
  return crypto.randomBytes(32).toString('hex');
};

/**
 * Generate phone verification code (6 digits)
 */
export const generateVerificationCode = (): string => {
  const randomBytes = crypto.randomBytes(3);
  const code = randomBytes.readUIntBE(0, 3) % 1000000;
  return code.toString().padStart(6, '0');
};

/**
 * Generate 2FA secret for TOTP
 */
export const generate2FASecret = (): string => {
  return authenticator.generateSecret();
};

/**
 * Generate 2FA QR code URI
 */
export const generate2FAQRCode = (_userId: string, email: string, secret: string): string => {
  return authenticator.keyuri(email, 'Micro Insurance', secret);
};

/**
 * Verify 2FA TOTP token
 */
export const verify2FAToken = (token: string, secret: string): boolean => {
  try {
    return authenticator.check(token, secret);
  } catch (error) {
    return false;
  }
};

/**
 * Generate SMS 2FA code (6 digits)
 */
export const generateSMS2FACode = (): string => {
  const randomBytes = crypto.randomBytes(3);
  const code = randomBytes.readUIntBE(0, 3) % 1000000;
  return code.toString().padStart(6, '0');
};

/**
 * Hash sensitive data (like tokens) for storage
 * Uses SHA-256 for one-way hashing
 */
export const hashSensitiveData = (data: string): string => {
  return crypto.createHash('sha256').update(data).digest('hex');
};

/**
 * Generate cryptographically secure random string
 */
export const generateSecureRandomString = (length: number = 32): string => {
  return crypto.randomBytes(length).toString('hex');
};

/**
 * Validate password strength
 */
export const validatePasswordStrength = (
  password: string
): { valid: boolean; errors: string[] } => {
  const errors: string[] = [];

  if (password.length < config.security.passwordMinLength) {
    errors.push(`Password must be at least ${config.security.passwordMinLength} characters long`);
  }

  if (config.security.passwordRequireUppercase && !/[A-Z]/.test(password)) {
    errors.push('Password must contain at least one uppercase letter');
  }

  if (config.security.passwordRequireLowercase && !/[a-z]/.test(password)) {
    errors.push('Password must contain at least one lowercase letter');
  }

  if (config.security.passwordRequireNumbers && !/[0-9]/.test(password)) {
    errors.push('Password must contain at least one number');
  }

  if (config.security.passwordRequireSpecialChars && !/[!@#$%^&*(),.?":{}|<>]/.test(password)) {
    errors.push('Password must contain at least one special character');
  }

  return {
    valid: errors.length === 0,
    errors,
  };
};

/**
 * Sanitize email address
 */
export const sanitizeEmail = (email: string): string => {
  return email.toLowerCase().trim();
};

/**
 * Sanitize phone number (basic)
 */
export const sanitizePhoneNumber = (phone: string): string => {
  // Remove all non-digit characters except +
  return phone.replace(/[^\d+]/g, '');
};

/**
 * Extract device name from user agent string
 */
export const extractDeviceName = (userAgent: string): string => {
  if (!userAgent) return 'Unknown Device';

  // Browser detection
  let browser = 'Unknown Browser';
  if (userAgent.includes('Chrome') && !userAgent.includes('Edg')) {
    browser = 'Chrome';
  } else if (userAgent.includes('Firefox')) {
    browser = 'Firefox';
  } else if (userAgent.includes('Safari') && !userAgent.includes('Chrome')) {
    browser = 'Safari';
  } else if (userAgent.includes('Edg')) {
    browser = 'Edge';
  } else if (userAgent.includes('Opera') || userAgent.includes('OPR')) {
    browser = 'Opera';
  }

  // OS detection
  let os = 'Unknown OS';
  if (userAgent.includes('Windows')) {
    os = 'Windows';
  } else if (userAgent.includes('Mac OS X') || userAgent.includes('Macintosh')) {
    os = 'Mac';
  } else if (userAgent.includes('Linux')) {
    os = 'Linux';
  } else if (userAgent.includes('Android')) {
    os = 'Android';
  } else if (userAgent.includes('iPhone') || userAgent.includes('iPad')) {
    os = userAgent.includes('iPhone') ? 'iPhone' : 'iPad';
  }

  return `${browser} on ${os}`;
};

/**
 * Get location from IP address (simplified - in production, use a geolocation service)
 * For now, returns a placeholder. In production, integrate with:
 * - ipapi.co
 * - ip-api.com
 * - MaxMind GeoIP2
 * - Cloudflare (provides country in headers)
 */
export const getLocationFromIP = async (
  ipAddress: string
): Promise<{
  location: string | null;
  country: string | null;
  city: string | null;
}> => {
  // Skip localhost/private IPs
  if (
    ipAddress === 'localhost' ||
    ipAddress === '127.0.0.1' ||
    ipAddress.startsWith('192.168.') ||
    ipAddress.startsWith('10.') ||
    ipAddress.startsWith('172.')
  ) {
    return { location: null, country: null, city: null };
  }

  // In production, call a geolocation API here
  // Example with ip-api.com (free tier: 45 requests/minute):
  // try {
  //   const response = await fetch(`http://ip-api.com/json/${ipAddress}`);
  //   const data = await response.json();
  //   if (data.status === 'success') {
  //     return {
  //       location: `${data.city || ''}, ${data.country || ''}`.trim(),
  //       country: data.countryCode || null,
  //       city: data.city || null,
  //     };
  //   }
  // } catch (error) {
  //   logger.warn('Failed to get location from IP', { ipAddress, error });
  // }

  // For now, return null (will be populated when geolocation service is integrated)
  return { location: null, country: null, city: null };
};
