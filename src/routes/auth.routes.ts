import { Router } from 'express';
import * as authController from '../controllers/auth.controller';
import { authenticate } from '../middleware/auth';
import { validate } from '../middleware/validator';
import {
  registerLimiter,
  loginLimiter,
  passwordResetLimiter,
  twoFALimiter,
} from '../middleware/rateLimiter';
import {
  registerSchema,
  loginSchema,
  refreshTokenSchema,
  changePasswordSchema,
  requestPasswordResetSchema,
  resetPasswordSchema,
  setup2FASchema,
  enable2FASchema,
  disable2FASchema,
  verify2FASchema,
  verifyEmailSchema,
  verifyPhoneSchema,
  resendEmailVerificationSchema,
  resendPhoneVerificationSchema,
  appleAuthSchema,
} from '../validators/auth.validator';

const router = Router();

// Public routes
router.post('/register', registerLimiter, validate(registerSchema), authController.register);
router.post('/login', loginLimiter, validate(loginSchema), authController.login);
router.post('/refresh', validate(refreshTokenSchema), authController.refreshToken);
router.post(
  '/request-password-reset',
  passwordResetLimiter,
  validate(requestPasswordResetSchema),
  authController.requestPasswordReset
);
router.post('/reset-password', validate(resetPasswordSchema), authController.resetPassword);

// Verification routes (public)
router.post('/verify-email', validate(verifyEmailSchema), authController.verifyEmail);
router.post('/verify-phone', validate(verifyPhoneSchema), authController.verifyPhone);
router.post(
  '/resend-email-verification',
  passwordResetLimiter,
  validate(resendEmailVerificationSchema),
  authController.resendEmailVerification
);
router.post(
  '/resend-phone-verification',
  passwordResetLimiter,
  validate(resendPhoneVerificationSchema),
  authController.resendPhoneVerification
);

// Protected routes (require authentication)
router.post('/logout', authenticate, authController.logout);
router.post('/logout-all', authenticate, authController.logoutAll);

// Session management routes
router.get('/sessions', authenticate, authController.getActiveSessions);
router.delete('/sessions/:sessionId', authenticate, authController.revokeSession);
router.post(
  '/change-password',
  authenticate,
  validate(changePasswordSchema),
  authController.changePassword
);

// 2FA routes
router.post('/2fa/setup', authenticate, validate(setup2FASchema), authController.setup2FA);
router.post('/2fa/enable', authenticate, validate(enable2FASchema), authController.enable2FA);
router.post('/2fa/disable', authenticate, validate(disable2FASchema), authController.disable2FA);
router.post('/2fa/verify', authenticate, validate(verify2FASchema), authController.verify2FA);
router.post('/2fa/sms', authenticate, twoFALimiter, authController.send2FACodeSMS);

// OAuth routes
router.get('/google', authController.googleAuth);
router.get('/google/callback', authController.googleCallback);
router.post('/apple', validate(appleAuthSchema), authController.appleAuth);

export default router;
