import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { AnalyticsService } from '../services/analytics.service';

const analyticsService = new AnalyticsService();

/**
 * @swagger
 * /analytics/dashboard:
 *   get:
 *     summary: Get dashboard analytics (admin only)
 *     description: Retrieve dashboard analytics including user, policy, claim, and payment statistics.
 *     tags: [Analytics]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: startDate
 *         schema:
 *           type: string
 *           format: date
 *         description: Start date filter
 *       - in: query
 *         name: endDate
 *         schema:
 *           type: string
 *           format: date
 *         description: End date filter
 *     responses:
 *       200:
 *         description: Analytics retrieved successfully
 */
export const getDashboardAnalytics = asyncHandler(async (req: AuthRequest, res: Response) => {
  const query = req.query as {
    startDate?: string;
    endDate?: string;
    userId?: string;
  };

  const filters = {
    startDate: query.startDate ? new Date(query.startDate) : undefined,
    endDate: query.endDate ? new Date(query.endDate) : undefined,
    userId: query.userId,
  };

  const analytics = await analyticsService.getDashboardAnalytics(filters);

  res.json({
    success: true,
    data: analytics,
  });
});

/**
 * @swagger
 * /analytics/user:
 *   get:
 *     summary: Get user analytics
 *     description: Retrieve analytics for the authenticated user.
 *     tags: [Analytics]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: startDate
 *         schema:
 *           type: string
 *           format: date
 *         description: Start date filter
 *       - in: query
 *         name: endDate
 *         schema:
 *           type: string
 *           format: date
 *         description: End date filter
 *     responses:
 *       200:
 *         description: User analytics retrieved successfully
 */
export const getUserAnalytics = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const query = req.query as {
    startDate?: string;
    endDate?: string;
  };

  const filters = {
    startDate: query.startDate ? new Date(query.startDate) : undefined,
    endDate: query.endDate ? new Date(query.endDate) : undefined,
  };

  const analytics = await analyticsService.getUserAnalytics(userId, filters);

  res.json({
    success: true,
    data: analytics,
  });
});

/**
 * @swagger
 * /analytics/audit-logs:
 *   get:
 *     summary: Get audit logs
 *     description: Retrieve audit logs. Users can only see their own logs, admins can see all.
 *     tags: [Analytics]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: entity
 *         schema:
 *           type: string
 *         description: Filter by entity type
 *       - in: query
 *         name: action
 *         schema:
 *           type: string
 *         description: Filter by action
 *       - in: query
 *         name: startDate
 *         schema:
 *           type: string
 *           format: date
 *         description: Start date filter
 *       - in: query
 *         name: endDate
 *         schema:
 *           type: string
 *           format: date
 *         description: End date filter
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *         description: Limit number of results
 *     responses:
 *       200:
 *         description: Audit logs retrieved successfully
 */
export const getAuditLogs = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const userRole = req.user!.role;
  const query = req.query as {
    entity?: string;
    action?: string;
    startDate?: string;
    endDate?: string;
    limit?: string;
  };

  // Users can only see their own audit logs, admins can see all
  const filterUserId = userRole === 'ADMIN' ? undefined : userId;

  const filters = {
    entity: query.entity,
    action: query.action,
    startDate: query.startDate ? new Date(query.startDate) : undefined,
    endDate: query.endDate ? new Date(query.endDate) : undefined,
    limit: query.limit ? parseInt(query.limit, 10) : undefined,
  };

  const logs = await analyticsService.getAuditLogs(filterUserId, filters);

  res.json({
    success: true,
    data: { logs },
  });
});

