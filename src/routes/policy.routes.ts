import { Router } from 'express';
import * as policyController from '../controllers/policy.controller';
import { authenticate, adminOrUnderwriter } from '../middleware/auth';
import { validate } from '../middleware/validator';
import {
  createPolicyFromQuoteSchema,
  getUserPoliciesSchema,
  getPolicySchema,
  getPolicyByNumberSchema,
  activatePolicySchema,
  renewPolicySchema,
  cancelPolicySchema,
  updatePolicyStatusSchema,
  manageBeneficiariesSchema,
} from '../validators/policy.validator';

const router = Router();

// All policy routes require authentication
router.use(authenticate);

// Policy creation and retrieval
router.post('/', validate(createPolicyFromQuoteSchema), policyController.createPolicyFromQuote);
router.get('/', validate(getUserPoliciesSchema), policyController.getUserPolicies);
router.get('/number/:policyNumber', validate(getPolicyByNumberSchema), policyController.getPolicyByNumber);
router.get('/:policyId', validate(getPolicySchema), policyController.getPolicy);

// Policy actions
router.post('/:policyId/activate', validate(activatePolicySchema), policyController.activatePolicy);
router.post('/:policyId/renew', validate(renewPolicySchema), policyController.renewPolicy);
router.post('/:policyId/cancel', validate(cancelPolicySchema), policyController.cancelPolicy);

// Policy management (admin/underwriter only for status updates)
router.put(
  '/:policyId/status',
  validate(updatePolicyStatusSchema),
  adminOrUnderwriter,
  policyController.updatePolicyStatus
);

// Beneficiary management
router.put(
  '/:policyId/beneficiaries',
  validate(manageBeneficiariesSchema),
  policyController.manageBeneficiaries
);

export default router;
