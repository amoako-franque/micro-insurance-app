import { Router } from 'express';
import * as paymentController from '../controllers/payment.controller';
import { authenticate } from '../middleware/auth';
import { validate } from '../middleware/validator';
import {
  createPaymentSchema,
  getUserPaymentsSchema,
  getPaymentSchema,
  confirmPaymentSchema,
  processRefundSchema,
  createInstallmentPlanSchema,
} from '../validators/payment.validator';
import express from 'express';

const router = Router();

// Payment routes (require authentication)
router.use(authenticate);

// Payment management
router.post('/', validate(createPaymentSchema), paymentController.createPayment);
router.get('/', validate(getUserPaymentsSchema), paymentController.getUserPayments);
router.get('/:paymentId', validate(getPaymentSchema), paymentController.getPayment);
router.post('/:paymentId/confirm', validate(confirmPaymentSchema), paymentController.confirmPayment);
router.post('/:paymentId/refund', validate(processRefundSchema), paymentController.processRefund);

// Installment plans
router.post(
  '/installment-plans',
  validate(createInstallmentPlanSchema),
  paymentController.createInstallmentPlan
);

// Webhook routes (no authentication, uses signature verification)
// These routes must use raw body for signature verification
const webhookRouter = Router();
webhookRouter.post(
  '/webhook/stripe',
  express.raw({ type: 'application/json' }),
  paymentController.handleStripeWebhook
);
webhookRouter.post(
  '/webhook/paystack',
  express.raw({ type: 'application/json' }),
  paymentController.handlePaystackWebhook
);

export { webhookRouter };
export default router;

