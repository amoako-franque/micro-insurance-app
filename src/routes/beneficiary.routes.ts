import { Router } from 'express';
import * as beneficiaryController from '../controllers/beneficiary.controller';
import { authenticate } from '../middleware/auth';
import { validate } from '../middleware/validator';
import {
  createBeneficiarySchema,
  getUserBeneficiariesSchema,
  getBeneficiarySchema,
  updateBeneficiarySchema,
  deleteBeneficiarySchema,
  getPolicyBeneficiariesSchema,
} from '../validators/beneficiary.validator';

const router = Router();

// All beneficiary routes require authentication
router.use(authenticate);

// Beneficiary management
router.post('/', validate(createBeneficiarySchema), beneficiaryController.createBeneficiary);
router.get('/', validate(getUserBeneficiariesSchema), beneficiaryController.getUserBeneficiaries);
router.get('/policy/:policyId', validate(getPolicyBeneficiariesSchema), beneficiaryController.getPolicyBeneficiaries);
router.get('/:id', validate(getBeneficiarySchema), beneficiaryController.getBeneficiary);
router.put('/:id', validate(updateBeneficiarySchema), beneficiaryController.updateBeneficiary);
router.delete('/:id', validate(deleteBeneficiarySchema), beneficiaryController.deleteBeneficiary);

export default router;

