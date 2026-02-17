import { Router } from 'express';
import * as profileController from '../controllers/profile.controller';
import { authenticate } from '../middleware/auth';
import { validate } from '../middleware/validator';
import {
  updateProfileSchema,
  uploadKYCDocumentSchema,
  getKYCDocumentSchema,
  deleteKYCDocumentSchema,
} from '../validators/profile.validator';

const router = Router();

router.use(authenticate);

router.get('/', profileController.getProfile);
router.put('/', validate(updateProfileSchema), profileController.updateProfile);
router.get('/completion', profileController.getProfileCompletion);

router.post(
  '/kyc/documents',
  validate(uploadKYCDocumentSchema),
  profileController.uploadKYCDocument
);
router.get('/kyc/documents', profileController.getKYCDocuments);
router.get(
  '/kyc/documents/:documentId',
  validate(getKYCDocumentSchema),
  profileController.getKYCDocument
);
router.delete(
  '/kyc/documents/:documentId',
  validate(deleteKYCDocumentSchema),
  profileController.deleteKYCDocument
);

export default router;
