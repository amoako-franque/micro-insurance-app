import { Router } from 'express';
import * as claimController from '../controllers/claim.controller';
import { authenticate } from '../middleware/auth';
import { authorize } from '../middleware/auth';
import { validate } from '../middleware/validator';
import {
  submitClaimSchema,
  getUserClaimsSchema,
  getClaimSchema,
  uploadClaimDocumentSchema,
  updateClaimStatusSchema,
} from '../validators/claim.validator';
import { UserRole } from '@prisma/client';

const router = Router();

// All claim routes require authentication
router.use(authenticate);

// Claim management
router.post('/', validate(submitClaimSchema), claimController.submitClaim);
router.get('/', validate(getUserClaimsSchema), claimController.getUserClaims);
router.get('/:claimId', validate(getClaimSchema), claimController.getClaim);
router.post(
  '/:claimId/documents',
  validate(uploadClaimDocumentSchema),
  claimController.uploadClaimDocument
);

// Admin/Underwriter only routes
router.put(
  '/:claimId/status',
  authorize(UserRole.ADMIN, UserRole.UNDERWRITER),
  validate(updateClaimStatusSchema),
  claimController.updateClaimStatus
);

export default router;

