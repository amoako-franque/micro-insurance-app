import { prisma } from '../config/database';
import {
  hashPassword,
  verifyPassword,
  generateAccessToken,
  generateRefreshToken,
  verifyRefreshToken,
  generateResetToken,
  generateVerificationToken,
  generateVerificationCode,
  generate2FASecret,
  generate2FAQRCode,
  verify2FAToken,
  generateSMS2FACode,
  validatePasswordStrength,
  sanitizeEmail,
  sanitizePhoneNumber,
  extractDeviceName,
  getLocationFromIP,
  generateSecureRandomString,
} from '../utils/security';
import {
  AppError,
  ConflictError,
  AuthenticationError,
  NotFoundError,
} from '../middleware/errorHandler';
import { UserRole, UserStatus } from '@prisma/client';
import logger from '../config/logger';

export interface RegisterInput {
  email: string;
  phoneNumber: string;
  password: string;
  firstName: string;
  lastName: string;
  dateOfBirth: Date;
  country: string;
  address?: string;
  city?: string;
  state?: string;
  zipCode?: string;
  occupation?: string;
  employmentStatus?: string;
}

export interface LoginInput {
  email: string;
  password: string;
  ipAddress: string;
  userAgent: string;
  twoFactorCode?: string;
}

export interface RefreshTokenInput {
  refreshToken: string;
  ipAddress: string;
  userAgent: string;
}

export class AuthService {
  /**
   * Register a new user
   */
  async register(input: RegisterInput) {
    // Validate password strength
    const passwordValidation = validatePasswordStrength(input.password);
    if (!passwordValidation.valid) {
      throw new AppError('Password does not meet requirements', 400, 'WEAK_PASSWORD', {
        errors: passwordValidation.errors,
      });
    }

    // Sanitize inputs
    const email = sanitizeEmail(input.email);
    const phoneNumber = sanitizePhoneNumber(input.phoneNumber);

    // Check if user already exists
    const existingUser = await prisma.user.findFirst({
      where: {
        OR: [{ email }, { phoneNumber }],
      },
    });

    if (existingUser) {
      if (existingUser.email === email) {
        throw new ConflictError('Email already registered');
      }
      throw new ConflictError('Phone number already registered');
    }

    // Hash password
    const passwordHash = await hashPassword(input.password);

    // Generate email verification token
    const emailVerificationToken = generateVerificationToken();
    const emailVerificationExpiry = new Date();
    emailVerificationExpiry.setHours(emailVerificationExpiry.getHours() + 24); // 24 hours

    // Generate phone verification code
    const phoneVerificationCode = generateVerificationCode();
    const phoneVerificationExpiry = new Date();
    phoneVerificationExpiry.setMinutes(phoneVerificationExpiry.getMinutes() + 10); // 10 minutes

    // Create user
    const user = await prisma.user.create({
      data: {
        email,
        phoneNumber,
        passwordHash,
        firstName: input.firstName,
        lastName: input.lastName,
        dateOfBirth: input.dateOfBirth,
        country: input.country,
        address: input.address,
        city: input.city,
        state: input.state,
        zipCode: input.zipCode,
        role: UserRole.USER,
        status: UserStatus.ACTIVE,
        emailVerificationToken,
        emailVerificationExpiry,
        phoneVerificationCode,
        phoneVerificationExpiry,
      },
      select: {
        id: true,
        email: true,
        phoneNumber: true,
        firstName: true,
        lastName: true,
        status: true,
        role: true,
        kycStatus: true,
        emailVerified: true,
        phoneVerified: true,
        createdAt: true,
      },
    });

    // Create security settings
    await prisma.securitySettings.create({
      data: {
        userId: user.id,
        hasPassword: true,
        passwordSetAt: new Date(),
      },
    });

    // Create notification preferences with defaults
    await prisma.notificationPreference.create({
      data: {
        userId: user.id,
      },
    });

    // Audit log
    await this.auditLog(user.id, 'REGISTER', { email: user.email }, 'User', user.id);

    logger.info('User registered successfully', { userId: user.id, email: user.email });

    return {
      user,
      // In production, send verification emails/SMS here
      // For now, return tokens for testing
      emailVerificationToken:
        process.env.NODE_ENV === 'development' ? emailVerificationToken : undefined,
      phoneVerificationCode:
        process.env.NODE_ENV === 'development' ? phoneVerificationCode : undefined,
    };
  }

  /**
   * Login user
   */
  async login(input: LoginInput) {
    const email = sanitizeEmail(input.email);

    // Find user
    const user = await prisma.user.findUnique({
      where: { email },
      include: { securitySettings: true },
    });

    if (!user) {
      // Don't reveal if user exists for security
      await this.handleFailedLogin(email);
      throw new AuthenticationError('Invalid credentials');
    }

    // Check if account is locked
    if (await this.isAccountLocked(user.id)) {
      throw new AppError(
        'Account is temporarily locked due to repeated failed login attempts. Please try again later.',
        423,
        'ACCOUNT_LOCKED'
      );
    }

    // Check if user is active
    if (user.status !== UserStatus.ACTIVE) {
      throw new AppError('Account is not active', 403, 'ACCOUNT_INACTIVE');
    }

    // Verify password
    const isValidPassword = await verifyPassword(input.password, user.passwordHash);

    if (!isValidPassword) {
      await this.handleFailedLogin(email, user.id);
      throw new AuthenticationError('Invalid credentials');
    }

    // Check 2FA if enabled
    if (user.twoFactorEnabled && user.twoFactorSecret) {
      if (!input.twoFactorCode) {
        // Return a flag indicating 2FA is required
        throw new AppError('2FA code required', 401, '2FA_REQUIRED');
      }

      const isValid2FA = verify2FAToken(input.twoFactorCode, user.twoFactorSecret);
      if (!isValid2FA) {
        await this.handleFailedLogin(email, user.id);
        throw new AuthenticationError('Invalid 2FA code');
      }
    }

    // Reset failed login attempts on successful login
    await this.resetFailedLogin(user.id);

    // Generate tokens
    const accessToken = generateAccessToken(user.id, user.role);
    const refreshToken = generateRefreshToken(user.id);

    // Calculate expiry dates
    const refreshTokenExpiry = new Date();
    refreshTokenExpiry.setDate(refreshTokenExpiry.getDate() + 7); // 7 days

    // Extract device name and location
    const deviceName = extractDeviceName(input.userAgent);
    const locationData = await getLocationFromIP(input.ipAddress);

    // Check for suspicious activity
    const isSuspicious = await this.detectSuspiciousActivity(
      user.id,
      input.ipAddress,
      locationData.country
    );

    // Create session with metadata (Redis-backed)
    const { sessionService } = await import('./session.service');
    await sessionService.createSession({
      userId: user.id,
      token: accessToken,
      refreshToken,
      ipAddress: input.ipAddress,
      userAgent: input.userAgent,
      deviceName,
      location: locationData.location || undefined,
      country: locationData.country || undefined,
      city: locationData.city || undefined,
      isSuspicious,
      expiresAt: refreshTokenExpiry,
      isActive: true,
      lastActivityAt: new Date(),
    });

    // Update last login
    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    // Audit log
    await this.auditLog(
      user.id,
      'LOGIN',
      { method: 'email', ipAddress: input.ipAddress },
      'User',
      user.id,
      input.ipAddress,
      input.userAgent
    );

    logger.info('User logged in successfully', { userId: user.id, email: user.email });

    return {
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
        status: user.status,
        kycStatus: user.kycStatus,
        emailVerified: user.emailVerified,
        phoneVerified: user.phoneVerified,
        twoFactorEnabled: user.twoFactorEnabled,
      },
      tokens: {
        accessToken,
        refreshToken,
        expiresIn: 900, // 15 minutes in seconds
      },
    };
  }

  /**
   * Refresh access token with rotation
   * Implements refresh token rotation: old refresh token is invalidated, new one is issued
   */
  async refreshToken(input: RefreshTokenInput) {
    // Verify refresh token
    let decoded: { userId: string };
    try {
      decoded = verifyRefreshToken(input.refreshToken) as { userId: string };
    } catch (error: unknown) {
      throw new AuthenticationError('Invalid or expired refresh token');
    }

    // Find session with the refresh token (Redis-backed)
    const { sessionService } = await import('./session.service');
    const sessionData = await sessionService.getSessionByRefreshToken(input.refreshToken);

    if (!sessionData) {
      throw new AuthenticationError('Invalid or expired refresh token');
    }

    // Verify token userId matches session userId
    if (sessionData.userId !== decoded.userId) {
      throw new AuthenticationError('Token user mismatch');
    }

    // Get user info
    const user = await prisma.user.findUnique({
      where: { id: sessionData.userId },
    });

    if (!user) {
      throw new NotFoundError('User not found');
    }

    // Check if user is active
    if (user.status !== UserStatus.ACTIVE) {
      throw new AppError('Account is not active', 403, 'ACCOUNT_INACTIVE');
    }

    // Generate new tokens (refresh token rotation)
    const newAccessToken = generateAccessToken(sessionData.userId, user.role);
    const newRefreshToken = generateRefreshToken(sessionData.userId);

    const refreshTokenExpiry = new Date();
    refreshTokenExpiry.setDate(refreshTokenExpiry.getDate() + 7);

    // Extract device name and location for updated session
    const deviceName = extractDeviceName(input.userAgent);
    const locationData = await getLocationFromIP(input.ipAddress);

    // Check for suspicious activity (new IP/location)
    const isSuspicious = await this.detectSuspiciousActivity(
      sessionData.userId,
      input.ipAddress,
      locationData.country,
      sessionData.id // Exclude current session from comparison
    );

    // Refresh token rotation: invalidate old refresh token, set new one (Redis-backed)
    await sessionService.updateSession(sessionData.id, {
      token: newAccessToken,
      refreshToken: newRefreshToken, // New refresh token (old one is replaced)
      expiresAt: refreshTokenExpiry,
      ipAddress: input.ipAddress,
      userAgent: input.userAgent,
      deviceName,
      location: locationData.location || undefined,
      country: locationData.country || undefined,
      city: locationData.city || undefined,
      isSuspicious,
      lastActivityAt: new Date(),
    });

    // Audit log
    await this.auditLog(
      sessionData.userId,
      'REFRESH_TOKEN',
      { sessionId: sessionData.id, rotated: true },
      'Session',
      sessionData.id,
      input.ipAddress,
      input.userAgent
    );

    return {
      accessToken: newAccessToken,
      refreshToken: newRefreshToken,
      expiresIn: 900,
    };
  }

  /**
   * Logout user
   */
  async logout(userId: string, token: string) {
    const { sessionService } = await import('./session.service');
    await sessionService.invalidateSession(token);

    await this.auditLog(userId, 'LOGOUT', {}, 'Session', token);
    logger.info('User logged out', { userId });

    return { message: 'Logged out successfully' };
  }

  /**
   * Logout from all devices
   */
  async logoutAll(userId: string) {
    const { sessionService } = await import('./session.service');
    await sessionService.invalidateAllUserSessions(userId);

    await this.auditLog(userId, 'LOGOUT_ALL', {}, 'User', userId);
    logger.info('User logged out from all devices', { userId });

    return { message: 'Logged out from all devices successfully' };
  }

  /**
   * Request password reset
   */
  async requestPasswordReset(email: string) {
    const sanitizedEmail = sanitizeEmail(email);
    const user = await prisma.user.findUnique({ where: { email: sanitizedEmail } });

    // Don't reveal if user exists for security
    if (!user) {
      // Still return success to prevent email enumeration
      return {
        message:
          'If an account exists with this email, password reset instructions have been sent.',
      };
    }

    // Generate reset token
    const resetToken = generateResetToken();
    const resetTokenExpiry = new Date();
    resetTokenExpiry.setHours(resetTokenExpiry.getHours() + 1); // 1 hour expiry

    // Save token to user
    await prisma.user.update({
      where: { id: user.id },
      data: { resetToken, resetTokenExpiry },
    });

    // In production, send email here
    // For now, we'll return the token in development
    const resetUrl = `${process.env.FRONTEND_URL || 'http://localhost:3000'}/reset-password?token=${resetToken}`;

    await this.auditLog(user.id, 'REQUEST_PASSWORD_RESET', {}, 'User', user.id);

    logger.info('Password reset requested', { userId: user.id, email: user.email });

    return {
      message: 'If an account exists with this email, password reset instructions have been sent.',
      // Only in development
      ...(process.env.NODE_ENV === 'development' && { resetUrl, resetToken }),
    };
  }

  /**
   * Verify email address
   */
  async verifyEmail(email: string, token: string) {
    const sanitizedEmail = sanitizeEmail(email);
    const user = await prisma.user.findUnique({
      where: { email: sanitizedEmail },
    });

    if (!user) {
      throw new NotFoundError('User not found');
    }

    // Idempotent: If already verified, return success
    if (user.emailVerified) {
      return {
        message: 'Email already verified',
        alreadyVerified: true,
      };
    }

    if (!user.emailVerificationToken || !user.emailVerificationExpiry) {
      throw new AppError(
        'No verification token found. Please request a new verification email.',
        400,
        'NO_VERIFICATION_TOKEN'
      );
    }

    if (user.emailVerificationToken !== token) {
      throw new AuthenticationError('Invalid verification token');
    }

    if (new Date() > user.emailVerificationExpiry) {
      throw new AppError(
        'Verification token has expired. Please request a new verification email.',
        400,
        'TOKEN_EXPIRED'
      );
    }

    // Verify email
    await prisma.user.update({
      where: { id: user.id },
      data: {
        emailVerified: true,
        emailVerificationToken: null,
        emailVerificationExpiry: null,
      },
    });

    await this.auditLog(user.id, 'EMAIL_VERIFIED', {}, 'User', user.id);
    logger.info('Email verified', { userId: user.id, email: user.email });

    return { message: 'Email verified successfully' };
  }

  /**
   * Verify phone number
   */
  async verifyPhone(phoneNumber: string, code: string) {
    const sanitizedPhone = sanitizePhoneNumber(phoneNumber);
    const user = await prisma.user.findUnique({
      where: { phoneNumber: sanitizedPhone },
    });

    if (!user) {
      throw new NotFoundError('User not found');
    }

    // Idempotent: If already verified, return success
    if (user.phoneVerified) {
      return {
        message: 'Phone number already verified',
        alreadyVerified: true,
      };
    }

    if (!user.phoneVerificationCode || !user.phoneVerificationExpiry) {
      throw new AppError(
        'No verification code found. Please request a new verification code.',
        400,
        'NO_VERIFICATION_CODE'
      );
    }

    if (user.phoneVerificationCode !== code) {
      throw new AuthenticationError('Invalid verification code');
    }

    if (new Date() > user.phoneVerificationExpiry) {
      throw new AppError(
        'Verification code has expired. Please request a new verification code.',
        400,
        'CODE_EXPIRED'
      );
    }

    // Verify phone
    await prisma.user.update({
      where: { id: user.id },
      data: {
        phoneVerified: true,
        phoneVerificationCode: null,
        phoneVerificationExpiry: null,
      },
    });

    await this.auditLog(user.id, 'PHONE_VERIFIED', {}, 'User', user.id);
    logger.info('Phone verified', { userId: user.id, phoneNumber: user.phoneNumber });

    return { message: 'Phone number verified successfully' };
  }

  /**
   * Resend email verification token
   */
  async resendEmailVerification(email: string) {
    const sanitizedEmail = sanitizeEmail(email);
    const user = await prisma.user.findUnique({
      where: { email: sanitizedEmail },
    });

    if (!user) {
      // Don't reveal if user exists for security
      return {
        message: 'If an account exists with this email, verification instructions have been sent.',
      };
    }

    // Idempotent: If already verified, return success without generating new token
    if (user.emailVerified) {
      return {
        message: 'Email already verified. No new verification email needed.',
        alreadyVerified: true,
      };
    }

    // Generate new verification token
    const emailVerificationToken = generateVerificationToken();
    const emailVerificationExpiry = new Date();
    emailVerificationExpiry.setHours(emailVerificationExpiry.getHours() + 24); // 24 hours

    await prisma.user.update({
      where: { id: user.id },
      data: {
        emailVerificationToken,
        emailVerificationExpiry,
      },
    });

    // In production, send email here
    const verificationUrl = `${process.env.FRONTEND_URL || 'http://localhost:3000'}/verify-email?token=${emailVerificationToken}&email=${encodeURIComponent(user.email)}`;

    await this.auditLog(user.id, 'RESEND_EMAIL_VERIFICATION', {}, 'User', user.id);
    logger.info('Email verification resent', { userId: user.id, email: user.email });

    return {
      message: 'If an account exists with this email, verification instructions have been sent.',
      // Only in development
      ...(process.env.NODE_ENV === 'development' && { verificationUrl, emailVerificationToken }),
    };
  }

  /**
   * Resend phone verification code
   */
  async resendPhoneVerification(phoneNumber: string) {
    const sanitizedPhone = sanitizePhoneNumber(phoneNumber);
    const user = await prisma.user.findUnique({
      where: { phoneNumber: sanitizedPhone },
    });

    if (!user) {
      // Don't reveal if user exists for security
      return {
        message: 'If an account exists with this phone number, verification code has been sent.',
      };
    }

    // Idempotent: If already verified, return success without generating new code
    if (user.phoneVerified) {
      return {
        message: 'Phone number already verified. No new verification code needed.',
        alreadyVerified: true,
      };
    }

    // Generate new verification code
    const phoneVerificationCode = generateVerificationCode();
    const phoneVerificationExpiry = new Date();
    phoneVerificationExpiry.setMinutes(phoneVerificationExpiry.getMinutes() + 10); // 10 minutes

    await prisma.user.update({
      where: { id: user.id },
      data: {
        phoneVerificationCode,
        phoneVerificationExpiry,
      },
    });

    // In production, send SMS here
    await this.auditLog(user.id, 'RESEND_PHONE_VERIFICATION', {}, 'User', user.id);
    logger.info('Phone verification resent', { userId: user.id, phoneNumber: user.phoneNumber });

    return {
      message: 'If an account exists with this phone number, verification code has been sent.',
      // Only in development
      ...(process.env.NODE_ENV === 'development' && { phoneVerificationCode }),
    };
  }

  /**
   * Reset password
   */
  async resetPassword(email: string, resetToken: string, newPassword: string) {
    const sanitizedEmail = sanitizeEmail(email);

    // Validate password strength
    const passwordValidation = validatePasswordStrength(newPassword);
    if (!passwordValidation.valid) {
      throw new AppError('Password does not meet requirements', 400, 'WEAK_PASSWORD', {
        errors: passwordValidation.errors,
      });
    }

    const user = await prisma.user.findUnique({ where: { email: sanitizedEmail } });

    if (
      !user ||
      !user.resetToken ||
      user.resetToken !== resetToken ||
      !user.resetTokenExpiry ||
      user.resetTokenExpiry < new Date()
    ) {
      throw new AppError('Invalid or expired reset token', 400, 'INVALID_TOKEN');
    }

    // Hash new password
    const passwordHash = await hashPassword(newPassword);

    // Update password and clear reset token
    await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash,
        resetToken: null,
        resetTokenExpiry: null,
      },
    });

    // Update security settings
    await prisma.securitySettings.update({
      where: { userId: user.id },
      data: {
        lastPasswordChange: new Date(),
      },
    });

    // Invalidate all sessions
    await prisma.session.updateMany({
      where: {
        userId: user.id,
        isActive: true,
      },
      data: {
        isActive: false,
      },
    });

    await this.auditLog(user.id, 'RESET_PASSWORD', {}, 'User', user.id);
    logger.info('Password reset completed', { userId: user.id });

    return { message: 'Password reset successfully' };
  }

  /**
   * Change password
   */
  async changePassword(userId: string, currentPassword: string, newPassword: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new NotFoundError('User not found');
    }

    // Verify current password
    const isValidPassword = await verifyPassword(currentPassword, user.passwordHash);
    if (!isValidPassword) {
      throw new AuthenticationError('Current password is incorrect');
    }

    // Validate new password strength
    const passwordValidation = validatePasswordStrength(newPassword);
    if (!passwordValidation.valid) {
      throw new AppError('Password does not meet requirements', 400, 'WEAK_PASSWORD', {
        errors: passwordValidation.errors,
      });
    }

    // Hash new password
    const passwordHash = await hashPassword(newPassword);

    // Update password
    await prisma.user.update({
      where: { id: userId },
      data: { passwordHash },
    });

    // Update security settings
    await prisma.securitySettings.update({
      where: { userId },
      data: {
        lastPasswordChange: new Date(),
      },
    });

    // Invalidate all sessions except current one (if needed)
    // For security, we invalidate all sessions
    await prisma.session.updateMany({
      where: {
        userId,
        isActive: true,
      },
      data: {
        isActive: false,
      },
    });

    await this.auditLog(userId, 'CHANGE_PASSWORD', {}, 'User', userId);
    logger.info('Password changed', { userId });

    return { message: 'Password changed successfully' };
  }

  /**
   * Setup 2FA (TOTP)
   */
  async setup2FA(userId: string) {
    const user = await prisma.user.findUnique({ where: { id: userId } });

    if (!user) {
      throw new NotFoundError('User not found');
    }

    const secret = generate2FASecret();
    const qrCodeUri = generate2FAQRCode(userId, user.email, secret);

    // Save secret but don't enable yet (user needs to verify first)
    await prisma.user.update({
      where: { id: userId },
      data: {
        twoFactorSecret: secret,
        twoFactorEnabled: false,
      },
    });

    await this.auditLog(userId, '2FA_SETUP', {}, 'User', userId);

    return {
      secret,
      qrCodeUri,
    };
  }

  /**
   * Enable 2FA after verifying code
   */
  async enable2FA(userId: string, token: string) {
    const user = await prisma.user.findUnique({ where: { id: userId } });

    if (!user || !user.twoFactorSecret) {
      throw new AppError('2FA not setup. Please setup 2FA first.', 400, '2FA_NOT_SETUP');
    }

    // Idempotent: If already enabled, return success
    if (user.twoFactorEnabled) {
      return {
        message: '2FA already enabled',
        alreadyEnabled: true,
      };
    }

    const isValid = verify2FAToken(token, user.twoFactorSecret);
    if (!isValid) {
      throw new AuthenticationError('Invalid 2FA code');
    }

    await prisma.user.update({
      where: { id: userId },
      data: { twoFactorEnabled: true },
    });

    await this.auditLog(userId, '2FA_ENABLED', {}, 'User', userId);
    logger.info('2FA enabled', { userId });

    return { message: '2FA enabled successfully' };
  }

  /**
   * Disable 2FA
   */
  async disable2FA(userId: string, password: string) {
    const user = await prisma.user.findUnique({ where: { id: userId } });

    if (!user) {
      throw new NotFoundError('User not found');
    }

    // Idempotent: If already disabled, return success (but still verify password for security)
    if (!user.twoFactorEnabled) {
      // Still verify password to prevent information leakage
      const isValidPassword = await verifyPassword(password, user.passwordHash);
      if (!isValidPassword) {
        throw new AuthenticationError('Password is incorrect');
      }
      return {
        message: '2FA already disabled',
        alreadyDisabled: true,
      };
    }

    // Verify password before disabling
    const isValidPassword = await verifyPassword(password, user.passwordHash);
    if (!isValidPassword) {
      throw new AuthenticationError('Password is incorrect');
    }

    await prisma.user.update({
      where: { id: userId },
      data: {
        twoFactorEnabled: false,
        twoFactorSecret: null,
      },
    });

    await this.auditLog(userId, '2FA_DISABLED', {}, 'User', userId);
    logger.info('2FA disabled', { userId });

    return { message: '2FA disabled successfully' };
  }

  /**
   * Send 2FA code via SMS
   */
  async send2FACodeSMS(userId: string) {
    const user = await prisma.user.findUnique({ where: { id: userId } });

    if (!user || !user.phoneNumber) {
      throw new AppError('Phone number not found', 400, 'NO_PHONE_NUMBER');
    }

    const code = generateSMS2FACode();
    // Store code temporarily (in production, use Redis with TTL)
    // For now, we'll store it in twoFactorSecret temporarily
    await prisma.user.update({
      where: { id: userId },
      data: { twoFactorSecret: code },
    });

    // In production, send SMS here
    // await notificationService.sendSMS({ to: user.phoneNumber, message: `Your 2FA code is: ${code}` });

    await this.auditLog(userId, '2FA_SMS_SENT', {}, 'User', userId);

    return {
      message: '2FA code sent via SMS',
      // Only in development
      ...(process.env.NODE_ENV === 'development' && { code }),
    };
  }

  /**
   * Verify 2FA code (for login)
   */
  async verify2FA(userId: string, token: string): Promise<boolean> {
    const user = await prisma.user.findUnique({ where: { id: userId } });

    if (!user || !user.twoFactorSecret) {
      return false;
    }

    // Check if TOTP (6+ digits) or SMS code (6 digits)
    if (user.twoFactorEnabled && token.length === 6) {
      // Could be SMS code or TOTP
      // Try TOTP first
      if (verify2FAToken(token, user.twoFactorSecret)) {
        return true;
      }
      // Then check SMS code (stored temporarily)
      if (user.twoFactorSecret === token) {
        // Clear SMS code after use
        // In production, verify from Redis
        return true;
      }
    }

    return false;
  }

  /**
   * Check if account is locked
   * Public method for checking account lockout status
   */
  public async isAccountLocked(userId: string): Promise<boolean> {
    const securitySettings = await prisma.securitySettings.findUnique({
      where: { userId },
    });

    if (!securitySettings) {
      return false;
    }

    if (securitySettings.lockedUntil && securitySettings.lockedUntil > new Date()) {
      return true;
    }

    return false;
  }

  /**
   * Handle failed login attempt
   */
  private async handleFailedLogin(email: string, userId?: string) {
    if (!userId) {
      const user = await prisma.user.findUnique({ where: { email } });
      if (!user) return;
      userId = user.id;
    }

    // Get or create security settings
    let securitySettings = await prisma.securitySettings.findUnique({
      where: { userId },
    });

    if (!securitySettings) {
      securitySettings = await prisma.securitySettings.create({
        data: { userId },
      });
    }

    const loginAttempts = securitySettings.loginAttempts + 1;
    let lockedUntil: Date | null = securitySettings.lockedUntil;

    // Lock account after configured attempts
    const lockoutAttempts = parseInt(process.env.ACCOUNT_LOCKOUT_ATTEMPTS || '5', 10);
    const lockoutDuration = parseInt(process.env.ACCOUNT_LOCKOUT_DURATION || '15', 10);

    if (loginAttempts >= lockoutAttempts) {
      lockedUntil = new Date();
      lockedUntil.setMinutes(lockedUntil.getMinutes() + lockoutDuration);
    }

    await prisma.securitySettings.update({
      where: { userId },
      data: {
        loginAttempts,
        lockedUntil,
      },
    });

    logger.warn('Failed login attempt', { userId, email, loginAttempts });
  }

  /**
   * Reset failed login attempts
   */
  private async resetFailedLogin(userId: string) {
    const securitySettings = await prisma.securitySettings.findUnique({
      where: { userId },
    });

    if (securitySettings && securitySettings.loginAttempts > 0) {
      await prisma.securitySettings.update({
        where: { userId },
        data: {
          loginAttempts: 0,
          lockedUntil: null,
        },
      });
    }
  }

  /**
   * Audit logging
   */
  private async auditLog(
    userId: string,
    action: string,
    meta?: Record<string, unknown>,
    entity?: string,
    entityId?: string,
    ipAddress?: string,
    userAgent?: string
  ) {
    try {
      await prisma.auditLog.create({
        data: {
          userId,
          action,
          entity: entity || '',
          entityId,
          changes: meta ? JSON.stringify(meta) : undefined,
          ipAddress: ipAddress || '',
          userAgent: userAgent || '',
        },
      });
    } catch (error) {
      // Don't fail the operation if audit log fails
      logger.error('Failed to create audit log', { error, userId, action });
    }
  }

  /**
   * Get user profile
   */
  async getProfile(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        phoneNumber: true,
        firstName: true,
        lastName: true,
        dateOfBirth: true,
        address: true,
        city: true,
        state: true,
        zipCode: true,
        country: true,
        status: true,
        role: true,
        kycStatus: true,
        emailVerified: true,
        phoneVerified: true,
        twoFactorEnabled: true,
        occupation: true,
        employmentStatus: true,
        lastLoginAt: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!user) {
      throw new NotFoundError('User not found');
    }

    return user;
  }

  /**
   * Update user profile
   */
  async updateProfile(userId: string, data: Partial<RegisterInput>) {
    const user = await prisma.user.update({
      where: { id: userId },
      data: {
        firstName: data.firstName,
        lastName: data.lastName,
        address: data.address,
        city: data.city,
        state: data.state,
        zipCode: data.zipCode,
        occupation: data.occupation,
        employmentStatus: data.employmentStatus,
      },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        address: true,
        city: true,
        state: true,
        zipCode: true,
        country: true,
        occupation: true,
        employmentStatus: true,
      },
    });

    await this.auditLog(userId, 'UPDATE_PROFILE', data, 'User', userId);

    return user;
  }

  /**
   * Get active sessions for a user
   */
  async getActiveSessions(
    userId: string
  ): Promise<Array<Omit<import('./session.service').SessionData, 'token' | 'refreshToken'>>> {
    const { sessionService } = await import('./session.service');
    return sessionService.getUserSessions(userId);
  }

  /**
   * Revoke a specific session
   */
  async revokeSession(userId: string, sessionId: string) {
    const session = await prisma.session.findFirst({
      where: {
        id: sessionId,
        userId,
        isActive: true,
      },
    });

    if (!session) {
      throw new NotFoundError('Session not found');
    }

    await prisma.session.update({
      where: { id: sessionId },
      data: { isActive: false },
    });

    await this.auditLog(
      userId,
      'REVOKE_SESSION',
      { sessionId, deviceName: session.deviceName, location: session.location },
      'Session',
      sessionId
    );

    logger.info('Session revoked', { userId, sessionId });

    return { message: 'Session revoked successfully' };
  }

  /**
   * Detect suspicious activity based on IP address and location
   */
  private async detectSuspiciousActivity(
    userId: string,
    ipAddress: string,
    country: string | null,
    excludeSessionId?: string
  ): Promise<boolean> {
    // Skip detection for localhost/private IPs
    if (
      ipAddress === 'localhost' ||
      ipAddress === '127.0.0.1' ||
      ipAddress.startsWith('192.168.') ||
      ipAddress.startsWith('10.') ||
      ipAddress.startsWith('172.')
    ) {
      return false;
    }

    // Get user's recent sessions to compare
    const recentSessions = await prisma.session.findMany({
      where: {
        userId,
        isActive: true,
        createdAt: {
          gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000), // Last 30 days
        },
        ...(excludeSessionId && { id: { not: excludeSessionId } }),
      },
      select: {
        ipAddress: true,
        country: true,
        createdAt: true,
      },
      orderBy: {
        createdAt: 'desc',
      },
      take: 10, // Check last 10 sessions
    });

    // If no previous sessions, not suspicious
    if (recentSessions.length === 0) {
      return false;
    }

    // Check for unusual IP address
    const knownIPs = new Set(recentSessions.map((s) => s.ipAddress));
    const isNewIP = !knownIPs.has(ipAddress);

    // Check for unusual country
    const knownCountries = recentSessions
      .map((s) => s.country)
      .filter((c): c is string => c !== null);
    const mostCommonCountry =
      knownCountries.length > 0
        ? knownCountries.sort(
            (a, b) =>
              knownCountries.filter((v) => v === a).length -
              knownCountries.filter((v) => v === b).length
          )[0]
        : null;

    const isUnusualCountry = country && country !== mostCommonCountry && mostCommonCountry !== null;

    // Flag as suspicious if:
    // 1. New IP address AND unusual country, OR
    // 2. Unusual country change (e.g., Ghana to USA in short time)
    if (isNewIP && isUnusualCountry) {
      logger.warn('Suspicious activity detected', {
        userId,
        ipAddress,
        country,
        previousCountry: mostCommonCountry,
      });
      return true;
    }

    // Check for rapid country changes (potential account takeover)
    if (isUnusualCountry && recentSessions.length >= 3) {
      const recentCountries = recentSessions
        .slice(0, 3)
        .map((s) => s.country)
        .filter((c): c is string => c !== null);
      const uniqueCountries = new Set(recentCountries);
      if (uniqueCountries.size >= 2 && country && !recentCountries.includes(country)) {
        logger.warn('Rapid country change detected', {
          userId,
          ipAddress,
          country,
          recentCountries: Array.from(uniqueCountries),
        });
        return true;
      }
    }

    return false;
  }

  /**
   * OAuth: Google authentication
   */
  async googleAuth(code: string, ipAddress: string, userAgent: string) {
    const config = (await import('../config/index')).default;

    if (!config.oauth.google.clientId || !config.oauth.google.clientSecret) {
      throw new AppError('Google OAuth not configured', 500, 'OAUTH_NOT_CONFIGURED');
    }

    try {
      // Exchange code for access token
      const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          code,
          client_id: config.oauth.google.clientId,
          client_secret: config.oauth.google.clientSecret,
          redirect_uri: config.oauth.google.callbackUrl,
          grant_type: 'authorization_code',
        }),
      });

      if (!tokenResponse.ok) {
        throw new AppError('Failed to exchange Google OAuth code', 400, 'OAUTH_ERROR');
      }

      const tokenData = (await tokenResponse.json()) as {
        access_token: string;
        token_type?: string;
        expires_in?: number;
        refresh_token?: string;
      };
      const accessToken = tokenData.access_token;

      // Get user info from Google
      const userInfoResponse = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      });

      if (!userInfoResponse.ok) {
        throw new AppError('Failed to fetch Google user info', 400, 'OAUTH_ERROR');
      }

      const googleUser = (await userInfoResponse.json()) as {
        id: string;
        email: string;
        verified_email?: boolean;
        name?: string;
        given_name?: string;
        family_name?: string;
        picture?: string;
        locale?: string;
      };

      // Find or create user
      let user = await prisma.user.findFirst({
        where: {
          OR: [
            { email: sanitizeEmail(googleUser.email) },
            {
              linkedAccounts: {
                some: {
                  provider: 'google',
                  providerId: googleUser.id,
                },
              },
            },
          ],
        },
        include: {
          linkedAccounts: true,
          securitySettings: true,
        },
      });

      if (!user) {
        // Create new user
        const passwordHash = await hashPassword(generateSecureRandomString(32)); // Random password

        user = await prisma.user.create({
          data: {
            email: sanitizeEmail(googleUser.email),
            phoneNumber: `+${Math.random().toString().slice(2, 12)}`, // Temporary phone number
            passwordHash,
            firstName: googleUser.given_name || 'User',
            lastName: googleUser.family_name || 'User',
            dateOfBirth: new Date('1990-01-01'), // Default DOB, user should update
            country: 'GH', // Default country
            emailVerified: googleUser.verified_email || false,
            oauthProvider: 'google',
            profileCompleted: false,
            role: UserRole.USER,
            status: UserStatus.ACTIVE,
          },
          include: {
            linkedAccounts: true,
            securitySettings: true,
          },
        });

        // Create security settings
        await prisma.securitySettings.create({
          data: {
            userId: user.id,
            hasPassword: false, // OAuth user, no password set
          },
        });

        // Create notification preferences
        await prisma.notificationPreference.create({
          data: {
            userId: user.id,
          },
        });
      }

      // Link Google account if not already linked
      const existingLink = user.linkedAccounts.find((la) => la.provider === 'google');
      if (!existingLink) {
        await prisma.linkedAccount.create({
          data: {
            userId: user.id,
            provider: 'google',
            providerId: googleUser.id,
            email: googleUser.email,
            displayName: googleUser.name,
          },
        });
      } else if (
        existingLink.email !== googleUser.email ||
        existingLink.displayName !== googleUser.name
      ) {
        // Update linked account info
        await prisma.linkedAccount.update({
          where: { id: existingLink.id },
          data: {
            email: googleUser.email,
            displayName: googleUser.name,
          },
        });
      }

      // Update user OAuth provider if not set
      if (!user.oauthProvider) {
        await prisma.user.update({
          where: { id: user.id },
          data: { oauthProvider: 'google' },
        });
      }

      // Generate tokens and create session
      const accessTokenJWT = generateAccessToken(user.id, user.role);
      const refreshTokenJWT = generateRefreshToken(user.id);

      const refreshTokenExpiry = new Date();
      refreshTokenExpiry.setDate(refreshTokenExpiry.getDate() + 7);

      const deviceName = extractDeviceName(userAgent);
      const locationData = await getLocationFromIP(ipAddress);
      const isSuspicious = await this.detectSuspiciousActivity(
        user.id,
        ipAddress,
        locationData.country
      );

      // Use session service for Redis-backed storage
      const { sessionService } = await import('./session.service');
      await sessionService.createSession({
        userId: user.id,
        token: accessTokenJWT,
        refreshToken: refreshTokenJWT,
        ipAddress,
        userAgent,
        deviceName,
        location: locationData.location || undefined,
        country: locationData.country || undefined,
        city: locationData.city || undefined,
        isSuspicious,
        isActive: true,
        lastActivityAt: new Date(),
        expiresAt: refreshTokenExpiry,
      });

      // Update last login
      await prisma.user.update({
        where: { id: user.id },
        data: { lastLoginAt: new Date() },
      });

      // Audit log
      await this.auditLog(
        user.id,
        'OAUTH_LOGIN',
        { provider: 'google', email: googleUser.email },
        'User',
        user.id,
        ipAddress,
        userAgent
      );

      logger.info('Google OAuth login successful', { userId: user.id, email: user.email });

      return {
        user: {
          id: user.id,
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName,
          role: user.role,
          status: user.status,
          kycStatus: user.kycStatus,
          emailVerified: user.emailVerified,
          phoneVerified: user.phoneVerified,
          twoFactorEnabled: user.twoFactorEnabled,
        },
        tokens: {
          accessToken: accessTokenJWT,
          refreshToken: refreshTokenJWT,
          expiresIn: 900,
        },
      };
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      const errorStack = error instanceof Error ? error.stack : undefined;
      logger.error('Google OAuth error', { error: errorMessage, stack: errorStack });
      throw new AppError('Google OAuth authentication failed', 400, 'OAUTH_ERROR', {
        message: errorMessage,
      });
    }
  }

  /**
   * OAuth: Apple authentication
   */
  async appleAuth(
    identityToken: string,
    _authorizationCode: string,
    ipAddress: string,
    userAgent: string
  ) {
    const config = (await import('../config/index')).default;
    const jwt = (await import('jsonwebtoken')).default;

    if (!config.oauth.apple.clientId || !config.oauth.apple.teamId || !config.oauth.apple.keyId) {
      throw new AppError('Apple OAuth not configured', 500, 'OAUTH_NOT_CONFIGURED');
    }

    try {
      // Verify Apple identity token
      // In production, you should verify the token signature with Apple's public keys
      // For now, we'll decode and use the token
      const decoded = jwt.decode(identityToken, { complete: true }) as {
        payload?: {
          sub: string;
          email?: string;
          email_verified?: boolean;
          given_name?: string;
          family_name?: string;
          name?: string;
        };
      } | null;

      if (!decoded || !decoded.payload) {
        throw new AppError('Invalid Apple identity token', 400, 'OAUTH_ERROR');
      }

      const appleUser = decoded.payload;
      const email = appleUser.email;
      const appleUserId = appleUser.sub;

      if (!email || !appleUserId) {
        throw new AppError('Invalid Apple token payload', 400, 'OAUTH_ERROR');
      }

      // Find or create user
      let user = await prisma.user.findFirst({
        where: {
          OR: [
            { email: sanitizeEmail(email) },
            {
              linkedAccounts: {
                some: {
                  provider: 'apple',
                  providerId: appleUserId,
                },
              },
            },
          ],
        },
        include: {
          linkedAccounts: true,
          securitySettings: true,
        },
      });

      if (!user) {
        // Create new user
        const passwordHash = await hashPassword(generateSecureRandomString(32)); // Random password

        user = await prisma.user.create({
          data: {
            email: sanitizeEmail(email),
            phoneNumber: `+${Math.random().toString().slice(2, 12)}`, // Temporary phone number
            passwordHash,
            firstName: appleUser.given_name || 'User',
            lastName: appleUser.family_name || 'User',
            dateOfBirth: new Date('1990-01-01'), // Default DOB, user should update
            country: 'GH', // Default country
            emailVerified: appleUser.email_verified || false,
            oauthProvider: 'apple',
            profileCompleted: false,
            role: UserRole.USER,
            status: UserStatus.ACTIVE,
          },
          include: {
            linkedAccounts: true,
            securitySettings: true,
          },
        });

        // Create security settings
        await prisma.securitySettings.create({
          data: {
            userId: user.id,
            hasPassword: false, // OAuth user, no password set
          },
        });

        // Create notification preferences
        await prisma.notificationPreference.create({
          data: {
            userId: user.id,
          },
        });
      }

      // Link Apple account if not already linked
      const existingLink = user.linkedAccounts.find((la) => la.provider === 'apple');
      if (!existingLink) {
        await prisma.linkedAccount.create({
          data: {
            userId: user.id,
            provider: 'apple',
            providerId: appleUserId,
            email: email,
            displayName: appleUser.name
              ? `${appleUser.given_name || ''} ${appleUser.family_name || ''}`.trim()
              : undefined,
          },
        });
      }

      // Update user OAuth provider if not set
      if (!user.oauthProvider) {
        await prisma.user.update({
          where: { id: user.id },
          data: { oauthProvider: 'apple' },
        });
      }

      // Generate tokens and create session
      const accessTokenJWT = generateAccessToken(user.id, user.role);
      const refreshTokenJWT = generateRefreshToken(user.id);

      const refreshTokenExpiry = new Date();
      refreshTokenExpiry.setDate(refreshTokenExpiry.getDate() + 7);

      const deviceName = extractDeviceName(userAgent);
      const locationData = await getLocationFromIP(ipAddress);
      const isSuspicious = await this.detectSuspiciousActivity(
        user.id,
        ipAddress,
        locationData.country
      );

      // Use session service for Redis-backed storage
      const { sessionService } = await import('./session.service');
      await sessionService.createSession({
        userId: user.id,
        token: accessTokenJWT,
        refreshToken: refreshTokenJWT,
        ipAddress,
        userAgent,
        deviceName,
        location: locationData.location || undefined,
        country: locationData.country || undefined,
        city: locationData.city || undefined,
        isSuspicious,
        isActive: true,
        lastActivityAt: new Date(),
        expiresAt: refreshTokenExpiry,
      });

      // Update last login
      await prisma.user.update({
        where: { id: user.id },
        data: { lastLoginAt: new Date() },
      });

      // Audit log
      await this.auditLog(
        user.id,
        'OAUTH_LOGIN',
        { provider: 'apple', email: email },
        'User',
        user.id,
        ipAddress,
        userAgent
      );

      logger.info('Apple OAuth login successful', { userId: user.id, email: user.email });

      return {
        user: {
          id: user.id,
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName,
          role: user.role,
          status: user.status,
          kycStatus: user.kycStatus,
          emailVerified: user.emailVerified,
          phoneVerified: user.phoneVerified,
          twoFactorEnabled: user.twoFactorEnabled,
        },
        tokens: {
          accessToken: accessTokenJWT,
          refreshToken: refreshTokenJWT,
          expiresIn: 900,
        },
      };
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      const errorStack = error instanceof Error ? error.stack : undefined;
      logger.error('Apple OAuth error', { error: errorMessage, stack: errorStack });
      throw new AppError('Apple OAuth authentication failed', 400, 'OAUTH_ERROR', {
        message: errorMessage,
      });
    }
  }
}
