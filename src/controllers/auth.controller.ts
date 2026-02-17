import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { AuthService } from '../services/auth.service';
import { asyncHandler } from '../middleware/errorHandler';
import logger from '../config/logger';

const authService = new AuthService();

/**
 * @swagger
 * /auth/register:
 *   post:
 *     summary: Register a new user
 *     description: Create a new user account with email and phone number.
 *     tags: [Authentication]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/AuthRegisterRequest'
 *     responses:
 *       201:
 *         description: User registered successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 data:
 *                   type: object
 *       400:
 *         description: Validation error or weak password
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/StandardError'
 */
export const register = asyncHandler(async (req: AuthRequest, res: Response) => {
  const result = await authService.register({
    ...req.body,
    dateOfBirth: new Date(req.body.dateOfBirth),
  });

  res.status(201).json({
    success: true,
    data: result,
  });
});

/**
 * @swagger
 * /auth/login:
 *   post:
 *     summary: Login user
 *     description: Authenticate user with email and password. May require 2FA if enabled.
 *     tags: [Authentication]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/AuthLoginRequest'
 *     responses:
 *       200:
 *         description: Login successful
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 data:
 *                   $ref: '#/components/schemas/AuthLoginResponse'
 *       401:
 *         description: Invalid credentials or 2FA required
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/StandardError'
 */
export const login = asyncHandler(async (req: AuthRequest, res: Response) => {
  const result = await authService.login({
    email: req.body.email,
    password: req.body.password,
    twoFactorCode: req.body.twoFactorCode,
    ipAddress: req.ip || 'unknown',
    userAgent: req.get('user-agent') || 'unknown',
  });

  res.json({
    success: true,
    data: result,
  });
});

/**
 * @swagger
 * /auth/refresh:
 *   post:
 *     summary: Refresh access token
 *     tags: [Authentication]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/AuthRefreshRequest'
 *     responses:
 *       200:
 *         description: New access and refresh tokens issued
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 data:
 *                   $ref: '#/components/schemas/AuthTokens'
 *       401:
 *         description: Invalid or expired refresh token
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/StandardError'
 */
export const refreshToken = asyncHandler(async (req: AuthRequest, res: Response) => {
  const tokens = await authService.refreshToken({
    refreshToken: req.body.refreshToken,
    ipAddress: req.ip || 'unknown',
    userAgent: req.get('user-agent') || 'unknown',
  });

  res.json({
    success: true,
    data: tokens,
  });
});

/**
 * @swagger
 * /auth/logout:
 *   post:
 *     summary: Logout user
 *     description: Logout from the current session.
 *     tags: [Authentication]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Logout successful
 *       401:
 *         description: Unauthorized
 */
export const logout = asyncHandler(async (req: AuthRequest, res: Response) => {
  const token = req.headers.authorization?.substring(7) || '';
  const result = await authService.logout(req.user!.id, token);

  res.json({
    success: true,
    data: result,
  });
});

/**
 * @swagger
 * /auth/logout-all:
 *   post:
 *     summary: Logout from all devices
 *     description: Invalidate all active sessions for the current user.
 *     tags: [Authentication]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: All sessions invalidated
 *       401:
 *         description: Unauthorized
 */
export const logoutAll = asyncHandler(async (req: AuthRequest, res: Response) => {
  const result = await authService.logoutAll(req.user!.id);

  res.json({
    success: true,
    data: result,
  });
});

/**
 * @swagger
 * /auth/profile:
 *   get:
 *     summary: Get user profile
 *     tags: [Authentication]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: User profile returned
 *       401:
 *         description: Unauthorized
 */
export const getProfile = asyncHandler(async (req: AuthRequest, res: Response) => {
  const user = await authService.getProfile(req.user!.id);

  res.json({
    success: true,
    data: { user },
  });
});

/**
 * @swagger
 * /auth/profile:
 *   put:
 *     summary: Update user profile
 *     tags: [Authentication]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/AuthUpdateProfileRequest'
 *     responses:
 *       200:
 *         description: Profile updated successfully
 *       400:
 *         description: Validation error
 *       401:
 *         description: Unauthorized
 */
export const updateProfile = asyncHandler(async (req: AuthRequest, res: Response) => {
  const user = await authService.updateProfile(req.user!.id, req.body);

  res.json({
    success: true,
    data: { user },
  });
});

/**
 * @swagger
 * /auth/change-password:
 *   post:
 *     summary: Change password
 *     tags: [Authentication]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/AuthChangePasswordRequest'
 *     responses:
 *       200:
 *         description: Password changed successfully
 *       400:
 *         description: Validation error or weak password
 *       401:
 *         description: Invalid current password or unauthorized
 */
export const changePassword = asyncHandler(async (req: AuthRequest, res: Response) => {
  const result = await authService.changePassword(
    req.user!.id,
    req.body.currentPassword,
    req.body.newPassword
  );

  res.json({
    success: true,
    data: result,
  });
});

/**
 * @swagger
 * /auth/request-password-reset:
 *   post:
 *     summary: Request password reset
 *     tags: [Authentication]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/AuthRequestPasswordResetRequest'
 *     responses:
 *       200:
 *         description: Password reset request accepted
 *       400:
 *         description: Validation error
 */
export const requestPasswordReset = asyncHandler(async (req: AuthRequest, res: Response) => {
  const result = await authService.requestPasswordReset(req.body.email);

  res.json({
    success: true,
    data: result,
  });
});

/**
 * @swagger
 * /auth/reset-password:
 *   post:
 *     summary: Reset password
 *     tags: [Authentication]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/AuthResetPasswordRequest'
 *     responses:
 *       200:
 *         description: Password reset successfully
 *       400:
 *         description: Invalid or expired token, or weak password
 */
export const resetPassword = asyncHandler(async (req: AuthRequest, res: Response) => {
  const result = await authService.resetPassword(
    req.body.email,
    req.body.resetToken,
    req.body.newPassword
  );

  res.json({
    success: true,
    data: result,
  });
});

/**
 * @swagger
 * /auth/2fa/setup:
 *   post:
 *     summary: Setup TOTP 2FA
 *     tags: [Authentication]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: 2FA setup information (secret and QR code URI)
 */
export const setup2FA = asyncHandler(async (req: AuthRequest, res: Response) => {
  const result = await authService.setup2FA(req.user!.id);

  res.json({
    success: true,
    data: result,
  });
});

/**
 * @swagger
 * /auth/2fa/enable:
 *   post:
 *     summary: Enable TOTP 2FA
 *     tags: [Authentication]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/Auth2FAEnableRequest'
 *     responses:
 *       200:
 *         description: 2FA enabled successfully
 *       401:
 *         description: Invalid 2FA code or unauthorized
 */
export const enable2FA = asyncHandler(async (req: AuthRequest, res: Response) => {
  const result = await authService.enable2FA(req.user!.id, req.body.token);

  res.json({
    success: true,
    data: result,
  });
});

/**
 * @swagger
 * /auth/2fa/disable:
 *   post:
 *     summary: Disable 2FA
 *     tags: [Authentication]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/Auth2FADisableRequest'
 *     responses:
 *       200:
 *         description: 2FA disabled successfully
 *       401:
 *         description: Invalid password or unauthorized
 */
export const disable2FA = asyncHandler(async (req: AuthRequest, res: Response) => {
  const result = await authService.disable2FA(req.user!.id, req.body.password);

  res.json({
    success: true,
    data: result,
  });
});

/**
 * @swagger
 * /auth/2fa/sms:
 *   post:
 *     summary: Send 2FA code via SMS
 *     tags: [Authentication]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: 2FA code sent via SMS
 *       429:
 *         description: Too many requests
 */
export const send2FACodeSMS = asyncHandler(async (req: AuthRequest, res: Response) => {
  const result = await authService.send2FACodeSMS(req.user!.id);

  res.json({
    success: true,
    data: result,
  });
});

/**
 * @swagger
 * /auth/2fa/verify:
 *   post:
 *     summary: Verify 2FA code
 *     tags: [Authentication]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/Auth2FAVerifyRequest'
 *     responses:
 *       200:
 *         description: 2FA verification result
 */
export const verify2FA = asyncHandler(async (req: AuthRequest, res: Response) => {
  const valid = await authService.verify2FA(req.user!.id, req.body.token);

  res.json({
    success: true,
    data: { valid },
  });
});

/**
 * @swagger
 * /auth/verify-email:
 *   post:
 *     summary: Verify email address
 *     description: Verify user email address using the token sent during registration or resend.
 *     tags: [Authentication]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/AuthVerifyEmailRequest'
 *     responses:
 *       200:
 *         description: Email verified successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 data:
 *                   type: object
 *                   properties:
 *                     message:
 *                       type: string
 *                       example: Email verified successfully
 *       400:
 *         description: Invalid token, expired token, or email already verified
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/StandardError'
 *       404:
 *         description: User not found
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/StandardError'
 */
export const verifyEmail = asyncHandler(async (req: AuthRequest, res: Response) => {
  const result = await authService.verifyEmail(req.body.email, req.body.token);

  res.json({
    success: true,
    data: result,
  });
});

/**
 * @swagger
 * /auth/verify-phone:
 *   post:
 *     summary: Verify phone number
 *     description: Verify user phone number using the 6-digit code sent during registration or resend.
 *     tags: [Authentication]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/AuthVerifyPhoneRequest'
 *     responses:
 *       200:
 *         description: Phone number verified successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 data:
 *                   type: object
 *                   properties:
 *                     message:
 *                       type: string
 *                       example: Phone number verified successfully
 *       400:
 *         description: Invalid code, expired code, or phone already verified
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/StandardError'
 *       404:
 *         description: User not found
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/StandardError'
 */
export const verifyPhone = asyncHandler(async (req: AuthRequest, res: Response) => {
  const result = await authService.verifyPhone(req.body.phoneNumber, req.body.code);

  res.json({
    success: true,
    data: result,
  });
});

/**
 * @swagger
 * /auth/resend-email-verification:
 *   post:
 *     summary: Resend email verification token
 *     description: Request a new email verification token to be sent to the user's email address.
 *     tags: [Authentication]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/AuthResendEmailVerificationRequest'
 *     responses:
 *       200:
 *         description: Verification email sent (or would be sent if account exists)
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 data:
 *                   type: object
 *                   properties:
 *                     message:
 *                       type: string
 *       400:
 *         description: Email already verified
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/StandardError'
 */
export const resendEmailVerification = asyncHandler(async (req: AuthRequest, res: Response) => {
  const result = await authService.resendEmailVerification(req.body.email);

  res.json({
    success: true,
    data: result,
  });
});

/**
 * @swagger
 * /auth/resend-phone-verification:
 *   post:
 *     summary: Resend phone verification code
 *     description: Request a new 6-digit verification code to be sent to the user's phone number.
 *     tags: [Authentication]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/AuthResendPhoneVerificationRequest'
 *     responses:
 *       200:
 *         description: Verification code sent (or would be sent if account exists)
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 data:
 *                   type: object
 *                   properties:
 *                     message:
 *                       type: string
 *       400:
 *         description: Phone already verified
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/StandardError'
 */
export const resendPhoneVerification = asyncHandler(async (req: AuthRequest, res: Response) => {
  const result = await authService.resendPhoneVerification(req.body.phoneNumber);

  res.json({
    success: true,
    data: result,
  });
});

/**
 * @swagger
 * /auth/sessions:
 *   get:
 *     summary: Get active sessions
 *     description: Get list of all active sessions for the current user with device and location information.
 *     tags: [Authentication]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Active sessions retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/SessionInfo'
 *       401:
 *         description: Unauthorized
 */
export const getActiveSessions = asyncHandler(async (req: AuthRequest, res: Response) => {
  const sessions = await authService.getActiveSessions(req.user!.id);

  res.json({
    success: true,
    data: sessions,
  });
});

/**
 * @swagger
 * /auth/sessions/{sessionId}:
 *   delete:
 *     summary: Revoke a session
 *     description: Revoke (logout) a specific session by ID. User can only revoke their own sessions.
 *     tags: [Authentication]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: sessionId
 *         required: true
 *         schema:
 *           type: string
 *         description: Session ID to revoke
 *     responses:
 *       200:
 *         description: Session revoked successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 data:
 *                   type: object
 *                   properties:
 *                     message:
 *                       type: string
 *                       example: Session revoked successfully
 *       404:
 *         description: Session not found
 *       401:
 *         description: Unauthorized
 */
export const revokeSession = asyncHandler(async (req: AuthRequest, res: Response) => {
  const result = await authService.revokeSession(req.user!.id, req.params.sessionId);

  res.json({
    success: true,
    data: result,
  });
});

/**
 * @swagger
 * /auth/google:
 *   get:
 *     summary: Initiate Google OAuth login
 *     description: Redirects user to Google OAuth consent screen
 *     tags: [Authentication]
 *     responses:
 *       302:
 *         description: Redirect to Google OAuth
 */
export const googleAuth = asyncHandler(async (_req: AuthRequest, res: Response) => {
  const config = (await import('../config/index')).default;

  if (!config.oauth.google.clientId) {
    res.status(500).json({
      success: false,
      error: {
        code: 'OAUTH_NOT_CONFIGURED',
        message: 'Google OAuth is not configured',
      },
    });
    return;
  }

  const redirectUri = encodeURIComponent(config.oauth.google.callbackUrl);
  const scope = encodeURIComponent('openid email profile');
  const responseType = 'code';
  const googleAuthUrl = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${config.oauth.google.clientId}&redirect_uri=${redirectUri}&response_type=${responseType}&scope=${scope}&access_type=offline&prompt=consent`;

  res.redirect(googleAuthUrl);
});

/**
 * @swagger
 * /auth/google/callback:
 *   get:
 *     summary: Google OAuth callback
 *     description: Handles Google OAuth callback and creates/updates user session
 *     tags: [Authentication]
 *     parameters:
 *       - in: query
 *         name: code
 *         required: true
 *         schema:
 *           type: string
 *         description: Authorization code from Google
 *       - in: query
 *         name: error
 *         schema:
 *           type: string
 *         description: Error from Google OAuth
 *     responses:
 *       200:
 *         description: OAuth authentication successful
 *       400:
 *         description: OAuth error
 */
export const googleCallback = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { code, error } = req.query;

  if (error) {
    res.status(400).json({
      success: false,
      error: {
        code: 'OAUTH_ERROR',
        message: `Google OAuth error: ${error}`,
      },
    });
    return;
  }

  if (!code || typeof code !== 'string') {
    res.status(400).json({
      success: false,
      error: {
        code: 'OAUTH_ERROR',
        message: 'Authorization code is required',
      },
    });
    return;
  }

  const ipAddress = req.ip || 'unknown';
  const userAgent = req.get('user-agent') || 'unknown';

  try {
    const result = await authService.googleAuth(code, ipAddress, userAgent);

    // In production, redirect to frontend with tokens
    // For now, return JSON response
    const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
    const redirectUrl = `${frontendUrl}/auth/callback?accessToken=${result.tokens.accessToken}&refreshToken=${result.tokens.refreshToken}`;

    res.redirect(redirectUrl);
    return;
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Google OAuth callback error', { error: errorMessage });
    const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
    res.redirect(`${frontendUrl}/auth/error?message=${encodeURIComponent(errorMessage)}`);
    return;
  }
});

/**
 * @swagger
 * /auth/apple:
 *   post:
 *     summary: Apple OAuth authentication
 *     description: Authenticate user with Apple Sign-In using identity token and authorization code
 *     tags: [Authentication]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/AuthAppleRequest'
 *     responses:
 *       200:
 *         description: Apple OAuth authentication successful
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 data:
 *                   $ref: '#/components/schemas/AuthLoginResponse'
 *       400:
 *         description: OAuth error
 */
export const appleAuth = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { identityToken, authorizationCode } = req.body;

  if (!identityToken) {
    res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Identity token is required',
      },
    });
    return;
  }

  const ipAddress = req.ip || 'unknown';
  const userAgent = req.get('user-agent') || 'unknown';

  const result = await authService.appleAuth(
    identityToken,
    authorizationCode || '',
    ipAddress,
    userAgent
  );

  res.json({
    success: true,
    data: result,
  });
});
