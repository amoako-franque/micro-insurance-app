import { Router } from 'express';
import * as analyticsController from '../controllers/analytics.controller';
import { authenticate } from '../middleware/auth';
import { authorize } from '../middleware/auth';
import { validate } from '../middleware/validator';
import {
  getDashboardAnalyticsSchema,
  getUserAnalyticsSchema,
  getAuditLogsSchema,
} from '../validators/analytics.validator';
import { UserRole } from '@prisma/client';

const router = Router();

// All analytics routes require authentication
router.use(authenticate);

// User analytics (all authenticated users)
router.get('/user', validate(getUserAnalyticsSchema), analyticsController.getUserAnalytics);
router.get('/audit-logs', validate(getAuditLogsSchema), analyticsController.getAuditLogs);

// Dashboard analytics (admin only)
router.get(
  '/dashboard',
  authorize(UserRole.ADMIN),
  validate(getDashboardAnalyticsSchema),
  analyticsController.getDashboardAnalytics
);

export default router;

