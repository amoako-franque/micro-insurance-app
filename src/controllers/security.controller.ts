import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { SecurityService } from '../services/security.service';
import { asyncHandler } from '../middleware/errorHandler';
import logger from '../config/logger';

const securityService = new SecurityService();

/**
 * @swagger
 * /security/settings:
 *   get:
 *     summary: Get security settings
 *     description: Retrieve security settings for the authenticated user.
 *     tags: [Security]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Security settings retrieved successfully
 */
export const getSecuritySettings = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;

  const settings = await securityService.getSecuritySettings(userId);

  res.json({
    success: true,
    data: { settings },
  });
});

/**
 * @swagger
 * /security/settings:
 *   put:
 *     summary: Update security settings
 *     description: Update security settings for the authenticated user.
 *     tags: [Security]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/UpdateSecuritySettingsRequest'
 *     responses:
 *       200:
 *         description: Security settings updated successfully
 */
export const updateSecuritySettings = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const ipAddress = req.ip || req.socket.remoteAddress || undefined;

  const settings = await securityService.updateSecuritySettings(userId, req.body, ipAddress);

  logger.info('Security settings updated', { userId });

  res.json({
    success: true,
    data: { settings },
    message: 'Security settings updated successfully',
  });
});

/**
 * @swagger
 * /security/summary:
 *   get:
 *     summary: Get security summary
 *     description: Get a summary of security settings including password status, 2FA, and linked accounts.
 *     tags: [Security]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Security summary retrieved successfully
 */
export const getSecuritySummary = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;

  const summary = await securityService.getSecuritySummary(userId);

  res.json({
    success: true,
    data: { summary },
  });
});

