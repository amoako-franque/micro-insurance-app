import { Router } from 'express';
import * as notificationController from '../controllers/notification.controller';
import { authenticate } from '../middleware/auth';
import { validate } from '../middleware/validator';
import { updatePreferencesSchema } from '../validators/notification.validator';

const router = Router();

// All notification routes require authentication
router.use(authenticate);

// Notification preferences
router.get('/preferences', notificationController.getPreferences);
router.put('/preferences', validate(updatePreferencesSchema), notificationController.updatePreferences);

export default router;

