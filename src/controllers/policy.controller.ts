import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { PolicyService } from '../services/policy.service';
import { asyncHandler } from '../middleware/errorHandler';
import logger from '../config/logger';
import { PolicyStatus } from '@prisma/client';

const policyService = new PolicyService();

/**
 * @swagger
 * /policies:
 *   post:
 *     summary: Create policy from quote
 *     description: Create a new insurance policy from an accepted quote.
 *     tags: [Policies]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/CreatePolicyRequest'
 *     responses:
 *       201:
 *         description: Policy created successfully
 *       400:
 *         description: Validation error
 *       401:
 *         description: Unauthorized
 *       404:
 *         description: Quote not found
 */
export const createPolicyFromQuote = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const ipAddress = req.ip || req.socket.remoteAddress || undefined;

  const policy = await policyService.createPolicyFromQuote(req.body, userId, ipAddress);

  logger.debug('Policy created from quote', { policyId: policy.id, userId, quoteId: req.body.quoteId });

  res.status(201).json({
    success: true,
    data: policy,
  });
});

/**
 * @swagger
 * /policies:
 *   get:
 *     summary: Get user's policies
 *     description: Retrieve all policies for the authenticated user.
 *     tags: [Policies]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *           enum: [PENDING_PAYMENT, ACTIVE, EXPIRED, CANCELLED, SUSPENDED]
 *         description: Filter by policy status
 *       - in: query
 *         name: productId
 *         schema:
 *           type: string
 *         description: Filter by product ID
 *     responses:
 *       200:
 *         description: Policies retrieved successfully
 */
export const getUserPolicies = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const query = req.query as {
    status?: string;
    productId?: string;
  };

  const filters: {
    status?: PolicyStatus;
    productId?: string;
  } = {};

  if (query.status) {
    if (Object.values(PolicyStatus).includes(query.status as PolicyStatus)) {
      filters.status = query.status as PolicyStatus;
    }
  }

  if (query.productId) {
    filters.productId = query.productId;
  }

  const policies = await policyService.getUserPolicies(userId, filters);

  logger.debug('User policies retrieved', { userId, count: policies.length });

  res.json({
    success: true,
    data: policies,
  });
});

/**
 * @swagger
 * /policies/{policyId}:
 *   get:
 *     summary: Get policy by ID
 *     description: Retrieve a specific policy by its ID.
 *     tags: [Policies]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: policyId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Policy retrieved successfully
 *       404:
 *         description: Policy not found
 */
export const getPolicy = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const { policyId } = req.params;

  const policy = await policyService.getPolicyById(policyId, userId);

  logger.debug('Policy retrieved', { policyId, userId });

  res.json({
    success: true,
    data: policy,
  });
});

/**
 * @swagger
 * /policies/number/{policyNumber}:
 *   get:
 *     summary: Get policy by policy number
 *     description: Retrieve a specific policy by its policy number.
 *     tags: [Policies]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: policyNumber
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Policy retrieved successfully
 *       404:
 *         description: Policy not found
 */
export const getPolicyByNumber = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const { policyNumber } = req.params;

  const policy = await policyService.getPolicyByNumber(policyNumber, userId);

  logger.debug('Policy retrieved by number', { policyNumber, userId });

  res.json({
    success: true,
    data: policy,
  });
});

/**
 * @swagger
 * /policies/{policyId}/activate:
 *   post:
 *     summary: Activate a policy
 *     description: Activate a policy that is in PENDING_PAYMENT status. Typically called after payment confirmation.
 *     tags: [Policies]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: policyId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Policy activated successfully
 *       400:
 *         description: Policy cannot be activated
 *       404:
 *         description: Policy not found
 */
export const activatePolicy = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const { policyId } = req.params;
  const ipAddress = req.ip || req.socket.remoteAddress || undefined;

  const policy = await policyService.activatePolicy(policyId, userId, ipAddress);

  logger.info('Policy activated', { policyId, userId });

  res.json({
    success: true,
    data: policy,
    message: 'Policy activated successfully',
  });
});

/**
 * @swagger
 * /policies/{policyId}/renew:
 *   post:
 *     summary: Renew a policy
 *     description: Create a renewal policy from an active or expired policy.
 *     tags: [Policies]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: policyId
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
 *               autoRenew:
 *                 type: boolean
 *               startDate:
 *                 type: string
 *                 format: date-time
 *     responses:
 *       201:
 *         description: Policy renewed successfully
 *       400:
 *         description: Policy cannot be renewed
 *       404:
 *         description: Policy not found
 */
export const renewPolicy = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const { policyId } = req.params;
  const ipAddress = req.ip || req.socket.remoteAddress || undefined;

  const renewedPolicy = await policyService.renewPolicy(
    {
      policyId,
      ...req.body,
    },
    userId,
    ipAddress
  );

  logger.info('Policy renewed', { originalPolicyId: policyId, renewedPolicyId: renewedPolicy.id, userId });

  res.status(201).json({
    success: true,
    data: renewedPolicy,
    message: 'Policy renewed successfully',
  });
});

/**
 * @swagger
 * /policies/{policyId}/cancel:
 *   post:
 *     summary: Cancel a policy
 *     description: Cancel an active or pending policy.
 *     tags: [Policies]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: policyId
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
 *               - reason
 *             properties:
 *               reason:
 *                 type: string
 *                 minLength: 1
 *     responses:
 *       200:
 *         description: Policy cancelled successfully
 *       400:
 *         description: Policy cannot be cancelled
 *       404:
 *         description: Policy not found
 */
export const cancelPolicy = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const { policyId } = req.params;
  const ipAddress = req.ip || req.socket.remoteAddress || undefined;

  const policy = await policyService.cancelPolicy(
    {
      policyId,
      reason: req.body.reason,
    },
    userId,
    ipAddress
  );

  logger.info('Policy cancelled', { policyId, userId, reason: req.body.reason });

  res.json({
    success: true,
    data: policy,
    message: 'Policy cancelled successfully',
  });
});

/**
 * @swagger
 * /policies/{policyId}/status:
 *   put:
 *     summary: Update policy status
 *     description: Update policy status (admin/underwriter only). Used for administrative actions like suspending or reactivating policies.
 *     tags: [Policies]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: policyId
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
 *               - status
 *             properties:
 *               status:
 *                 type: string
 *                 enum: [PENDING_PAYMENT, ACTIVE, EXPIRED, CANCELLED, SUSPENDED]
 *     responses:
 *       200:
 *         description: Policy status updated successfully
 *       400:
 *         description: Invalid status transition
 *       404:
 *         description: Policy not found
 *       403:
 *         description: Forbidden - Admin/Underwriter access required
 */
export const updatePolicyStatus = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const { policyId } = req.params;
  const ipAddress = req.ip || req.socket.remoteAddress || undefined;

  const policy = await policyService.updatePolicyStatus(
    {
      policyId,
      status: req.body.status,
    },
    userId,
    ipAddress
  );

  logger.info('Policy status updated', { policyId, newStatus: req.body.status, userId });

  res.json({
    success: true,
    data: policy,
    message: 'Policy status updated successfully',
  });
});

/**
 * @swagger
 * /policies/{policyId}/beneficiaries:
 *   put:
 *     summary: Manage policy beneficiaries
 *     description: Update or set beneficiaries for a policy. Beneficiary percentages must sum to 100.
 *     tags: [Policies]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: policyId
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
 *               - beneficiaries
 *             properties:
 *               beneficiaries:
 *                 type: array
 *                 items:
 *                   type: object
 *                   required:
 *                     - beneficiaryId
 *                     - percentage
 *                   properties:
 *                     beneficiaryId:
 *                       type: string
 *                     percentage:
 *                       type: integer
 *                       minimum: 1
 *                       maximum: 100
 *     responses:
 *       200:
 *         description: Policy beneficiaries updated successfully
 *       400:
 *         description: Validation error (e.g., percentages don't sum to 100)
 *       404:
 *         description: Policy not found
 */
export const manageBeneficiaries = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const { policyId } = req.params;
  const ipAddress = req.ip || req.socket.remoteAddress || undefined;

  const policy = await policyService.manageBeneficiaries(
    {
      policyId,
      beneficiaries: req.body.beneficiaries,
    },
    userId,
    ipAddress
  );

  logger.info('Policy beneficiaries updated', { policyId, userId, beneficiaryCount: req.body.beneficiaries.length });

  res.json({
    success: true,
    data: policy,
    message: 'Policy beneficiaries updated successfully',
  });
});
