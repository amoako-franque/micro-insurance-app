import { Router } from 'express';
import * as securityController from '../controllers/security.controller';
import { authenticate } from '../middleware/auth';
import { validate } from '../middleware/validator';
import {
  getSecuritySettingsSchema,
  updateSecuritySettingsSchema,
  getSecuritySummarySchema,
} from '../validators/security.validator';

const router = Router();

// All security routes require authentication
router.use(authenticate);

// Security settings
router.get('/settings', validate(getSecuritySettingsSchema), securityController.getSecuritySettings);
router.put('/settings', validate(updateSecuritySettingsSchema), securityController.updateSecuritySettings);
router.get('/summary', validate(getSecuritySummarySchema), securityController.getSecuritySummary);

export default router;

