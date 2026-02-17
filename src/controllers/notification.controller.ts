import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { NotificationService } from '../services/notification.service';
import { asyncHandler } from '../middleware/errorHandler';
import logger from '../config/logger';

const notificationService = new NotificationService();

/**
 * @swagger
 * /notifications/preferences:
 *   get:
 *     summary: Get notification preferences
 *     description: Retrieve notification preferences for the authenticated user.
 *     tags: [Notifications]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Preferences retrieved successfully
 */
export const getPreferences = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;

  const preferences = await notificationService.getPreferences(userId);

  res.json({
    success: true,
    data: { preferences },
  });
});

/**
 * @swagger
 * /notifications/preferences:
 *   put:
 *     summary: Update notification preferences
 *     description: Update notification preferences for the authenticated user.
 *     tags: [Notifications]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/UpdateNotificationPreferencesRequest'
 *     responses:
 *       200:
 *         description: Preferences updated successfully
 */
export const updatePreferences = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;

  const preferences = await notificationService.updatePreferences(userId, req.body);

  logger.info('Notification preferences updated', { userId });

  res.json({
    success: true,
    data: { preferences },
    message: 'Notification preferences updated successfully',
  });
});

