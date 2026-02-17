import { Router } from 'express';
import * as accountController from '../controllers/account.controller';
import { authenticate } from '../middleware/auth';
import { authorize } from '../middleware/auth';
import { validate } from '../middleware/validator';
import {
  getLinkedAccountsSchema,
  unlinkAccountSchema,
  getOAuthAnalyticsSchema,
} from '../validators/account.validator';
import { UserRole } from '@prisma/client';

const router = Router();

// All account routes require authentication
router.use(authenticate);

// Linked accounts
router.get('/linked', validate(getLinkedAccountsSchema), accountController.getLinkedAccounts);
router.delete('/linked/:id', validate(unlinkAccountSchema), accountController.unlinkAccount);

// OAuth analytics (admin only)
router.get(
  '/oauth/analytics',
  authorize(UserRole.ADMIN),
  validate(getOAuthAnalyticsSchema),
  accountController.getOAuthAnalytics
);

export default router;

