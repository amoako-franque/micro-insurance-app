import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { ProfileService } from '../services/profile.service';
import { asyncHandler } from '../middleware/errorHandler';
import logger from '../config/logger';

const profileService = new ProfileService();

/**
 * @swagger
 * /profile:
 *   get:
 *     summary: Get user profile
 *     description: Retrieve the authenticated user's profile information.
 *     tags: [Profile]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Profile retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 data:
 *                   type: object
 *       401:
 *         description: Unauthorized
 */
export const getProfile = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const profile = await profileService.getProfile(userId);

  logger.info('Profile retrieved', { userId });

  res.json({
    success: true,
    data: profile,
  });
});

/**
 * @swagger
 * /profile:
 *   put:
 *     summary: Update user profile
 *     description: Update the authenticated user's profile information.
 *     tags: [Profile]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/UpdateProfileRequest'
 *     responses:
 *       200:
 *         description: Profile updated successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 data:
 *                   type: object
 *       400:
 *         description: Validation error
 *       401:
 *         description: Unauthorized
 */
export const updateProfile = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const ipAddress = req.ip || req.socket.remoteAddress || undefined;

  const updatedProfile = await profileService.updateProfile(userId, req.body, ipAddress);

  logger.info('Profile updated', { userId, updatedFields: Object.keys(req.body) });

  res.json({
    success: true,
    data: updatedProfile,
  });
});

/**
 * @swagger
 * /profile/completion:
 *   get:
 *     summary: Get profile completion status
 *     description: Get the profile completion percentage and missing fields.
 *     tags: [Profile]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Completion status retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 data:
 *                   type: object
 *                   properties:
 *                     completed:
 *                       type: boolean
 *                     percentage:
 *                       type: number
 *                     missingFields:
 *                       type: array
 *                       items:
 *                         type: string
 *       401:
 *         description: Unauthorized
 */
export const getProfileCompletion = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const completion = await profileService.getProfileCompletion(userId);

  logger.debug('Profile completion retrieved', { userId, percentage: completion.percentage });

  res.json({
    success: true,
    data: completion,
  });
});

/**
 * @swagger
 * /profile/kyc/documents:
 *   post:
 *     summary: Upload KYC document
 *     description: Upload a KYC verification document.
 *     tags: [Profile]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/KYCDocumentUploadRequest'
 *     responses:
 *       201:
 *         description: Document uploaded successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 data:
 *                   type: object
 *       400:
 *         description: Validation error
 *       401:
 *         description: Unauthorized
 */
export const uploadKYCDocument = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const ipAddress = req.ip || req.socket.remoteAddress || undefined;

  const document = await profileService.uploadKYCDocument(userId, req.body, ipAddress);

  logger.info('KYC document uploaded', {
    userId,
    documentId: document.id,
    documentType: document.documentType,
  });

  res.status(201).json({
    success: true,
    data: document,
  });
});

/**
 * @swagger
 * /profile/kyc/documents:
 *   get:
 *     summary: Get all KYC documents
 *     description: Retrieve all KYC documents for the authenticated user.
 *     tags: [Profile]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Documents retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 data:
 *                   type: array
 *                   items:
 *                     type: object
 *       401:
 *         description: Unauthorized
 */
export const getKYCDocuments = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const documents = await profileService.getKYCDocuments(userId);

  logger.debug('KYC documents retrieved', { userId, count: documents.length });

  res.json({
    success: true,
    data: documents,
  });
});

/**
 * @swagger
 * /profile/kyc/documents/{documentId}:
 *   get:
 *     summary: Get KYC document by ID
 *     description: Retrieve a specific KYC document by its ID.
 *     tags: [Profile]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: documentId
 *         required: true
 *         schema:
 *           type: string
 *         description: The document ID
 *     responses:
 *       200:
 *         description: Document retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 data:
 *                   type: object
 *       404:
 *         description: Document not found
 *       401:
 *         description: Unauthorized
 */
export const getKYCDocument = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const { documentId } = req.params;

  const document = await profileService.getKYCDocument(userId, documentId);

  logger.debug('KYC document retrieved', { userId, documentId });

  res.json({
    success: true,
    data: document,
  });
});

/**
 * @swagger
 * /profile/kyc/documents/{documentId}:
 *   delete:
 *     summary: Delete KYC document
 *     description: Delete a KYC document. Only pending or rejected documents can be deleted.
 *     tags: [Profile]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: documentId
 *         required: true
 *         schema:
 *           type: string
 *         description: The document ID
 *     responses:
 *       200:
 *         description: Document deleted successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 data:
 *                   type: object
 *                   properties:
 *                     message:
 *                       type: string
 *       403:
 *         description: Cannot delete approved document
 *       404:
 *         description: Document not found
 *       401:
 *         description: Unauthorized
 */
export const deleteKYCDocument = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const { documentId } = req.params;
  const ipAddress = req.ip || req.socket.remoteAddress || undefined;

  const result = await profileService.deleteKYCDocument(userId, documentId, ipAddress);

  logger.info('KYC document deleted', { userId, documentId });

  res.json({
    success: true,
    data: result,
  });
});
