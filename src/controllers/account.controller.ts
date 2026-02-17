import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { AccountService } from '../services/account.service';
import { asyncHandler } from '../middleware/errorHandler';
import logger from '../config/logger';

const accountService = new AccountService();

/**
 * @swagger
 * /accounts/linked:
 *   get:
 *     summary: Get linked accounts
 *     description: Retrieve all OAuth accounts linked to the authenticated user.
 *     tags: [Accounts]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Linked accounts retrieved successfully
 */
export const getLinkedAccounts = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;

  const linkedAccounts = await accountService.getLinkedAccounts(userId);

  res.json({
    success: true,
    data: { linkedAccounts },
  });
});

/**
 * @swagger
 * /accounts/linked/:id:
 *   delete:
 *     summary: Unlink account
 *     description: Unlink an OAuth account from the user's profile.
 *     tags: [Accounts]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: Linked account ID
 *     responses:
 *       200:
 *         description: Account unlinked successfully
 *       400:
 *         description: Cannot unlink last authentication method
 *       404:
 *         description: Linked account not found
 */
export const unlinkAccount = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const { id } = req.params;
  const ipAddress = req.ip || req.socket.remoteAddress || undefined;

  const result = await accountService.unlinkAccount(id, userId, ipAddress);

  logger.info('Account unlinked', { linkedAccountId: id, userId });

  res.json({
    success: true,
    data: result,
    message: 'Account unlinked successfully',
  });
});

/**
 * @swagger
 * /accounts/oauth/analytics:
 *   get:
 *     summary: Get OAuth analytics (admin only)
 *     description: Retrieve OAuth authentication analytics.
 *     tags: [Accounts]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: provider
 *         schema:
 *           type: string
 *         description: Filter by provider
 *       - in: query
 *         name: action
 *         schema:
 *           type: string
 *         description: Filter by action
 *       - in: query
 *         name: success
 *         schema:
 *           type: boolean
 *         description: Filter by success status
 *     responses:
 *       200:
 *         description: Analytics retrieved successfully
 */
export const getOAuthAnalytics = asyncHandler(async (req: AuthRequest, res: Response) => {
  const query = req.query as {
    provider?: string;
    action?: string;
    success?: string;
    startDate?: string;
    endDate?: string;
  };

  const filters = {
    provider: query.provider,
    action: query.action,
    success: query.success === 'true' ? true : query.success === 'false' ? false : undefined,
    startDate: query.startDate ? new Date(query.startDate) : undefined,
    endDate: query.endDate ? new Date(query.endDate) : undefined,
  };

  const analytics = await accountService.getOAuthAnalytics(filters);

  res.json({
    success: true,
    data: analytics,
  });
});

