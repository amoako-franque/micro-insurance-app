import { Response } from 'express';
import express from 'express';
import { AuthRequest } from '../middleware/auth';
import { PaymentService } from '../services/payment.service';
import { asyncHandler } from '../middleware/errorHandler';
import logger from '../config/logger';
import { PaymentStatus, PaymentMethod } from '@prisma/client';
import { PaymentProviderFactory } from '../services/payment/providers';

const paymentService = new PaymentService();

/**
 * @swagger
 * /payments:
 *   post:
 *     summary: Create payment
 *     description: Create a new payment for a policy or standalone payment.
 *     tags: [Payments]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/CreatePaymentRequest'
 *     responses:
 *       201:
 *         description: Payment created successfully
 *       400:
 *         description: Validation error
 *       401:
 *         description: Unauthorized
 *       404:
 *         description: Policy not found
 */
export const createPayment = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const ipAddress = req.ip || req.socket.remoteAddress || undefined;

  const payment = await paymentService.createPayment(req.body, userId, ipAddress);

  logger.debug('Payment created', { paymentId: payment.id, userId, amount: req.body.amount });

  res.status(201).json({
    success: true,
    data: { payment },
  });
});

/**
 * @swagger
 * /payments:
 *   get:
 *     summary: Get user's payments
 *     description: Retrieve all payments for the authenticated user.
 *     tags: [Payments]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *           enum: [PENDING, PROCESSING, COMPLETED, FAILED, REFUNDED]
 *         description: Filter by payment status
 *       - in: query
 *         name: policyId
 *         schema:
 *           type: string
 *         description: Filter by policy ID
 *       - in: query
 *         name: paymentMethod
 *         schema:
 *           type: string
 *           enum: [CARD, BANK_TRANSFER, MOBILE_MONEY, WALLET, OTHER]
 *         description: Filter by payment method
 *     responses:
 *       200:
 *         description: Payments retrieved successfully
 */
export const getUserPayments = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const query = req.query as {
    status?: string;
    policyId?: string;
    paymentMethod?: string;
  };

  const filters: {
    status?: PaymentStatus;
    policyId?: string;
    paymentMethod?: PaymentMethod;
  } = {};

  if (query.status) {
    if (Object.values(PaymentStatus).includes(query.status as PaymentStatus)) {
      filters.status = query.status as PaymentStatus;
    }
  }

  if (query.policyId) {
    filters.policyId = query.policyId;
  }

  if (query.paymentMethod) {
    if (Object.values(PaymentMethod).includes(query.paymentMethod as PaymentMethod)) {
      filters.paymentMethod = query.paymentMethod as PaymentMethod;
    }
  }

  const payments = await paymentService.getUserPayments(userId, filters);

  logger.debug('User payments retrieved', { userId, count: payments.length });

  res.json({
    success: true,
    data: { payments },
  });
});

/**
 * @swagger
 * /payments/{paymentId}:
 *   get:
 *     summary: Get payment by ID
 *     description: Retrieve a specific payment by its ID.
 *     tags: [Payments]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: paymentId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Payment retrieved successfully
 *       404:
 *         description: Payment not found
 */
export const getPayment = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const { paymentId } = req.params;

  const payment = await paymentService.getPayment(paymentId, userId);

  logger.debug('Payment retrieved', { paymentId, userId });

  res.json({
    success: true,
    data: { payment },
  });
});

/**
 * @swagger
 * /payments/{paymentId}/confirm:
 *   post:
 *     summary: Confirm payment
 *     description: Confirm a payment after successful Stripe payment. Typically called by webhook or after payment confirmation.
 *     tags: [Payments]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: paymentId
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - transactionId
 *             properties:
 *               transactionId:
 *                 type: string
 *     responses:
 *       200:
 *         description: Payment confirmed successfully
 *       400:
 *         description: Payment cannot be confirmed
 *       404:
 *         description: Payment not found
 */
export const confirmPayment = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const { paymentId } = req.params;
  const { transactionId } = req.body;
  const ipAddress = req.ip || req.socket.remoteAddress || undefined;

  const payment = await paymentService.confirmPayment(paymentId, transactionId, ipAddress);

  logger.info('Payment confirmed', { paymentId, transactionId, userId });

  res.json({
    success: true,
    data: payment,
    message: 'Payment confirmed successfully',
  });
});

/**
 * @swagger
 * /payments/{paymentId}/refund:
 *   post:
 *     summary: Process refund
 *     description: Process a refund for a completed payment.
 *     tags: [Payments]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: paymentId
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               amount:
 *                 type: number
 *                 description: Partial refund amount (if not provided, full refund)
 *               reason:
 *                 type: string
 *                 description: Refund reason
 *     responses:
 *       200:
 *         description: Refund processed successfully
 *       400:
 *         description: Refund cannot be processed
 *       404:
 *         description: Payment not found
 */
export const processRefund = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const { paymentId } = req.params;
  const { amount, reason } = req.body;
  const ipAddress = req.ip || req.socket.remoteAddress || undefined;

  const payment = await paymentService.processRefund(
    {
      paymentId,
      amount,
      reason,
    },
    userId,
    ipAddress
  );

  logger.info('Refund processed', { paymentId, userId, amount, reason });

  res.json({
    success: true,
    data: payment,
    message: 'Refund processed successfully',
  });
});

/**
 * @swagger
 * /payments/installment-plans:
 *   post:
 *     summary: Create installment plan
 *     description: Create an installment payment plan for a policy.
 *     tags: [Payments]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/CreateInstallmentPlanRequest'
 *     responses:
 *       201:
 *         description: Installment plan created successfully
 *       400:
 *         description: Validation error
 *       404:
 *         description: Policy not found
 */
export const createInstallmentPlan = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const ipAddress = req.ip || req.socket.remoteAddress || undefined;

  const plan = await paymentService.createInstallmentPlan(req.body, userId, ipAddress);

  logger.info('Installment plan created', { planId: plan.id, userId });

  res.status(201).json({
    success: true,
    data: plan,
    message: 'Installment plan created successfully',
  });
});

/**
 * @swagger
 * /payments/webhook/stripe:
 *   post:
 *     summary: Stripe webhook endpoint
 *     description: Handle Stripe webhook events for payment status updates.
 *     tags: [Payments]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *     responses:
 *       200:
 *         description: Webhook processed successfully
 *       400:
 *         description: Invalid webhook signature
 */
export const handleStripeWebhook = asyncHandler(async (req: express.Request, res: Response) => {
  const sig = req.headers['stripe-signature'] as string;

  if (!sig) {
    res.status(400).json({
      success: false,
      error: {
        code: 'MISSING_SIGNATURE',
        message: 'Missing Stripe signature',
      },
    });
    return;
  }

  const provider = PaymentProviderFactory.getProvider('stripe');
  if (!provider) {
    res.status(503).json({
      success: false,
      error: {
        code: 'PROVIDER_UNAVAILABLE',
        message: 'Stripe provider is not configured',
      },
    });
    return;
  }

  // Verify webhook signature
  const body = req.body as Buffer;
  if (!provider.verifyWebhookSignature(body, sig)) {
    logger.error('Stripe webhook signature verification failed');
    res.status(400).json({
      success: false,
      error: {
        code: 'INVALID_SIGNATURE',
        message: 'Invalid webhook signature',
      },
    });
    return;
  }

  // Parse and handle the webhook event
  try {
    const event = provider.parseWebhookEvent(body);
    await paymentService.handleStripeWebhook(event);
    res.json({ success: true, received: true });
  } catch (error) {
    logger.error('Error processing Stripe webhook', { error });
    res.status(500).json({
      success: false,
      error: {
        code: 'WEBHOOK_PROCESSING_ERROR',
        message: 'Error processing webhook',
      },
    });
  }
});

/**
 * @swagger
 * /payments/webhook/paystack:
 *   post:
 *     summary: Paystack webhook endpoint
 *     description: Handle Paystack webhook events for payment status updates.
 *     tags: [Payments]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *     responses:
 *       200:
 *         description: Webhook processed successfully
 *       400:
 *         description: Invalid webhook signature
 */
export const handlePaystackWebhook = asyncHandler(async (req: express.Request, res: Response) => {
  const signature = req.headers['x-paystack-signature'] as string;

  if (!signature) {
    res.status(400).json({
      success: false,
      error: {
        code: 'MISSING_SIGNATURE',
        message: 'Missing Paystack signature',
      },
    });
    return;
  }

  const provider = PaymentProviderFactory.getProvider('paystack');
  if (!provider) {
    res.status(503).json({
      success: false,
      error: {
        code: 'PROVIDER_UNAVAILABLE',
        message: 'Paystack provider is not configured',
      },
    });
    return;
  }

  // Verify webhook signature
  const body = typeof req.body === 'string' ? Buffer.from(req.body) : (req.body as Buffer);
  if (!provider.verifyWebhookSignature(body, signature)) {
    logger.error('Paystack webhook signature verification failed');
    res.status(400).json({
      success: false,
      error: {
        code: 'INVALID_SIGNATURE',
        message: 'Invalid webhook signature',
      },
    });
    return;
  }

  // Parse and handle the webhook event
  try {
    const event = provider.parseWebhookEvent(body);
    await paymentService.handlePaystackWebhook(event);
    res.json({ success: true, received: true });
  } catch (error) {
    logger.error('Error processing Paystack webhook', { error });
    res.status(500).json({
      success: false,
      error: {
        code: 'WEBHOOK_PROCESSING_ERROR',
        message: 'Error processing webhook',
      },
    });
  }
});

