import { ClaimStatus } from '@prisma/client';
import { Response } from 'express';
import logger from '../config/logger';
import { AuthRequest } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { ClaimsService } from '../services/claims.service';

// Define MulterFile interface for file uploads
interface MulterFile {
  fieldname: string;
  originalname: string;
  encoding: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
  destination?: string;
  filename?: string;
  path?: string;
}

const claimsService = new ClaimsService();

// Multer will be imported dynamically if needed
// For now, we'll use a simple file handler
let multer: any;
let upload: any;

try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  multer = require('multer');
  upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: 10 * 1024 * 1024, // 10 MB
    },
  });
} catch (error) {
  logger.warn('Multer not installed. File uploads will not work.');
}

/**
 * @swagger
 * /claims:
 *   post:
 *     summary: Submit a new claim
 *     description: Submit a claim for an active policy.
 *     tags: [Claims]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/CreateClaimRequest'
 *     responses:
 *       201:
 *         description: Claim submitted successfully
 *       400:
 *         description: Validation error
 *       404:
 *         description: Policy not found
 */
export const submitClaim = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const ipAddress = req.ip || req.socket.remoteAddress || undefined;

  const claim = await claimsService.submitClaim(req.body, userId, ipAddress);

  logger.info('Claim submitted', { claimId: claim.id, userId, policyId: req.body.policyId });

  res.status(201).json({
    success: true,
    data: { claim },
    message: 'Claim submitted successfully',
  });
});

/**
 * @swagger
 * /claims:
 *   get:
 *     summary: Get user's claims
 *     description: Retrieve all claims for the authenticated user.
 *     tags: [Claims]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *           enum: [SUBMITTED, UNDER_REVIEW, APPROVED, REJECTED, PAID, CLOSED]
 *         description: Filter by claim status
 *       - in: query
 *         name: policyId
 *         schema:
 *           type: string
 *         description: Filter by policy ID
 *     responses:
 *       200:
 *         description: Claims retrieved successfully
 */
export const getUserClaims = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const query = req.query as {
    status?: string;
    policyId?: string;
  };

  const filters: {
    status?: ClaimStatus;
    policyId?: string;
  } = {};

  if (query.status) {
    if (Object.values(ClaimStatus).includes(query.status as ClaimStatus)) {
      filters.status = query.status as ClaimStatus;
    }
  }

  if (query.policyId) {
    filters.policyId = query.policyId;
  }

  const claims = await claimsService.getUserClaims(userId, filters);

  res.json({
    success: true,
    data: { claims },
  });
});

/**
 * @swagger
 * /claims/:claimId:
 *   get:
 *     summary: Get claim by ID
 *     description: Retrieve a specific claim by its ID.
 *     tags: [Claims]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: claimId
 *         required: true
 *         schema:
 *           type: string
 *         description: Claim ID
 *     responses:
 *       200:
 *         description: Claim retrieved successfully
 *       404:
 *         description: Claim not found
 */
export const getClaim = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const { claimId } = req.params;

  const claim = await claimsService.getClaim(claimId, userId);

  res.json({
    success: true,
    data: { claim },
  });
});

/**
 * @swagger
 * /claims/:claimId/documents:
 *   post:
 *     summary: Upload claim document
 *     description: Upload a supporting document for a claim.
 *     tags: [Claims]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: claimId
 *         required: true
 *         schema:
 *           type: string
 *         description: Claim ID
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               documentType:
 *                 type: string
 *               file:
 *                 type: string
 *                 format: binary
 *     responses:
 *       201:
 *         description: Document uploaded successfully
 *       400:
 *         description: Validation error
 *       404:
 *         description: Claim not found
 */
export const uploadClaimDocument = [
  (req: AuthRequest, res: Response, next: () => void) => {
    if (upload) {
      upload.single('file')(req, res, next);
    } else {
      res.status(503).json({
        success: false,
        error: {
          code: 'SERVICE_UNAVAILABLE',
          message: 'File upload service is not available. Please install multer.',
        },
      });
    }
  },
  asyncHandler(async (req: AuthRequest, res: Response): Promise<void> => {
    const userId = req.user!.id;
    const { claimId } = req.params;
    const ipAddress = req.ip || req.socket.remoteAddress || undefined;

    // Type assertion for file property
    const file = (req as unknown as { file?: MulterFile }).file;

    if (!file) {
      res.status(400).json({
        success: false,
        error: {
          code: 'MISSING_FILE',
          message: 'No file provided',
        },
      });
      return;
    }

    const documentType = req.body.documentType || 'OTHER';

    const document = await claimsService.uploadClaimDocument(
      {
        claimId,
        documentType,
        file,
      },
      userId,
      ipAddress
    );

    logger.info('Claim document uploaded', { claimId, documentId: document.id, userId });

    res.status(201).json({
      success: true,
      data: { document },
      message: 'Document uploaded successfully',
    });
  }),
];

/**
 * @swagger
 * /claims/:claimId/status:
 *   put:
 *     summary: Update claim status
 *     description: Update the status of a claim (admin/underwriter only).
 *     tags: [Claims]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: claimId
 *         required: true
 *         schema:
 *           type: string
 *         description: Claim ID
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/UpdateClaimStatusRequest'
 *     responses:
 *       200:
 *         description: Claim status updated successfully
 *       400:
 *         description: Validation error
 *       404:
 *         description: Claim not found
 */
export const updateClaimStatus = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const { claimId } = req.params;
  const ipAddress = req.ip || req.socket.remoteAddress || undefined;

  const claim = await claimsService.updateClaimStatus(claimId, req.body, userId, ipAddress);

  logger.info('Claim status updated', {
    claimId,
    newStatus: req.body.status,
    userId,
  });

  res.json({
    success: true,
    data: { claim },
    message: 'Claim status updated successfully',
  });
});

