import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { BeneficiaryService } from '../services/beneficiary.service';
import { asyncHandler } from '../middleware/errorHandler';
import logger from '../config/logger';

const beneficiaryService = new BeneficiaryService();

/**
 * @swagger
 * /beneficiaries:
 *   post:
 *     summary: Create a new beneficiary
 *     description: Create a new beneficiary for the authenticated user.
 *     tags: [Beneficiaries]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/CreateBeneficiaryRequest'
 *     responses:
 *       201:
 *         description: Beneficiary created successfully
 *       400:
 *         description: Validation error
 */
export const createBeneficiary = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const ipAddress = req.ip || req.socket.remoteAddress || undefined;

  const beneficiary = await beneficiaryService.createBeneficiary(req.body, userId, ipAddress);

  logger.info('Beneficiary created', { beneficiaryId: beneficiary.id, userId });

  res.status(201).json({
    success: true,
    data: { beneficiary },
    message: 'Beneficiary created successfully',
  });
});

/**
 * @swagger
 * /beneficiaries:
 *   get:
 *     summary: Get user's beneficiaries
 *     description: Retrieve all beneficiaries for the authenticated user.
 *     tags: [Beneficiaries]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Beneficiaries retrieved successfully
 */
export const getUserBeneficiaries = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;

  const beneficiaries = await beneficiaryService.getUserBeneficiaries(userId);

  res.json({
    success: true,
    data: { beneficiaries },
  });
});

/**
 * @swagger
 * /beneficiaries/:id:
 *   get:
 *     summary: Get beneficiary by ID
 *     description: Retrieve a specific beneficiary by its ID.
 *     tags: [Beneficiaries]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: Beneficiary ID
 *     responses:
 *       200:
 *         description: Beneficiary retrieved successfully
 *       404:
 *         description: Beneficiary not found
 */
export const getBeneficiary = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const { id } = req.params;

  const beneficiary = await beneficiaryService.getBeneficiary(id, userId);

  res.json({
    success: true,
    data: { beneficiary },
  });
});

/**
 * @swagger
 * /beneficiaries/:id:
 *   put:
 *     summary: Update beneficiary
 *     description: Update a beneficiary's information.
 *     tags: [Beneficiaries]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: Beneficiary ID
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/UpdateBeneficiaryRequest'
 *     responses:
 *       200:
 *         description: Beneficiary updated successfully
 *       400:
 *         description: Validation error
 *       404:
 *         description: Beneficiary not found
 */
export const updateBeneficiary = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const { id } = req.params;
  const ipAddress = req.ip || req.socket.remoteAddress || undefined;

  const beneficiary = await beneficiaryService.updateBeneficiary(id, req.body, userId, ipAddress);

  logger.info('Beneficiary updated', { beneficiaryId: id, userId });

  res.json({
    success: true,
    data: { beneficiary },
    message: 'Beneficiary updated successfully',
  });
});

/**
 * @swagger
 * /beneficiaries/:id:
 *   delete:
 *     summary: Delete beneficiary
 *     description: Delete a beneficiary. Cannot delete if linked to active policies.
 *     tags: [Beneficiaries]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: Beneficiary ID
 *     responses:
 *       200:
 *         description: Beneficiary deleted successfully
 *       400:
 *         description: Cannot delete beneficiary linked to active policies
 *       404:
 *         description: Beneficiary not found
 */
export const deleteBeneficiary = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const { id } = req.params;
  const ipAddress = req.ip || req.socket.remoteAddress || undefined;

  const result = await beneficiaryService.deleteBeneficiary(id, userId, ipAddress);

  logger.info('Beneficiary deleted', { beneficiaryId: id, userId });

  res.json({
    success: true,
    data: result,
    message: 'Beneficiary deleted successfully',
  });
});

/**
 * @swagger
 * /beneficiaries/policy/:policyId:
 *   get:
 *     summary: Get beneficiaries for a policy
 *     description: Retrieve all beneficiaries linked to a specific policy.
 *     tags: [Beneficiaries]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: policyId
 *         required: true
 *         schema:
 *           type: string
 *         description: Policy ID
 *     responses:
 *       200:
 *         description: Beneficiaries retrieved successfully
 *       404:
 *         description: Policy not found
 */
export const getPolicyBeneficiaries = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const { policyId } = req.params;

  const beneficiaries = await beneficiaryService.getPolicyBeneficiaries(policyId, userId);

  res.json({
    success: true,
    data: { beneficiaries },
  });
});

