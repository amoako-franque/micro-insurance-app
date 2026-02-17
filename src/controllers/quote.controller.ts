import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { QuoteService } from '../services/quote.service';
import { asyncHandler } from '../middleware/errorHandler';
import logger from '../config/logger';
import { QuoteStatus } from '@prisma/client';

const quoteService = new QuoteService();

/**
 * @swagger
 * /quotes/calculate:
 *   post:
 *     summary: Calculate quote premium
 *     description: Calculate insurance premium without creating a quote. Useful for preview.
 *     tags: [Quotes]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/CalculateQuoteRequest'
 *     responses:
 *       200:
 *         description: Quote calculated successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 data:
 *                   type: object
 *                   properties:
 *                     coverageAmount:
 *                       type: number
 *                     premium:
 *                       type: number
 *                     riskScore:
 *                       type: number
 *                     breakdown:
 *                       type: object
 */
export const calculateQuote = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;

  const calculation = await quoteService.calculateQuote({
    ...req.body,
    userId,
  });

  logger.debug('Quote calculated', { userId, productId: req.body.productId, premium: calculation.premium });

  res.json({
    success: true,
    data: calculation,
  });
});

/**
 * @swagger
 * /quotes:
 *   post:
 *     summary: Create a quote
 *     description: Create a new insurance quote based on product and coverage details.
 *     tags: [Quotes]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/CreateQuoteRequest'
 *     responses:
 *       201:
 *         description: Quote created successfully
 *       400:
 *         description: Validation error
 *       401:
 *         description: Unauthorized
 */
export const createQuote = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const ipAddress = req.ip || req.socket.remoteAddress || undefined;

  const quote = await quoteService.createQuote(req.body, userId, ipAddress);

  res.status(201).json({
    success: true,
    data: quote,
  });
});

/**
 * @swagger
 * /quotes:
 *   get:
 *     summary: Get user's quotes
 *     description: Retrieve all quotes for the authenticated user.
 *     tags: [Quotes]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *           enum: [PENDING, ACCEPTED, EXPIRED, REJECTED]
 *         description: Filter by quote status
 *       - in: query
 *         name: productId
 *         schema:
 *           type: string
 *         description: Filter by product ID
 *     responses:
 *       200:
 *         description: Quotes retrieved successfully
 */
export const getUserQuotes = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const query = req.query as {
    status?: string;
    productId?: string;
  };

  const filters: {
    status?: QuoteStatus;
    productId?: string;
  } = {};

  if (query.status) {
    // Validate that the status is a valid QuoteStatus
    if (Object.values(QuoteStatus).includes(query.status as QuoteStatus)) {
      filters.status = query.status as QuoteStatus;
    }
  }

  if (query.productId) {
    filters.productId = query.productId;
  }

  const quotes = await quoteService.getUserQuotes(userId, filters);

  logger.debug('User quotes retrieved', { userId, count: quotes.length });

  res.json({
    success: true,
    data: quotes,
  });
});

/**
 * @swagger
 * /quotes/{quoteId}:
 *   get:
 *     summary: Get quote by ID
 *     description: Retrieve a specific quote by its ID.
 *     tags: [Quotes]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: quoteId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Quote retrieved successfully
 *       404:
 *         description: Quote not found
 */
export const getQuote = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const { quoteId } = req.params;

  const quote = await quoteService.getQuoteById(quoteId, userId);

  logger.debug('Quote retrieved', { quoteId, userId });

  res.json({
    success: true,
    data: quote,
  });
});

/**
 * @swagger
 * /quotes/{quoteId}/accept:
 *   post:
 *     summary: Accept a quote
 *     description: Accept a pending quote. This is typically followed by policy creation.
 *     tags: [Quotes]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: quoteId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Quote accepted successfully
 *       400:
 *         description: Quote expired or invalid status
 *       404:
 *         description: Quote not found
 */
export const acceptQuote = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const { quoteId } = req.params;
  const ipAddress = req.ip || req.socket.remoteAddress || undefined;

  const quote = await quoteService.acceptQuote(quoteId, userId, ipAddress);

  res.json({
    success: true,
    data: quote,
  });
});

/**
 * @swagger
 * /quotes/{quoteId}/reject:
 *   post:
 *     summary: Reject a quote
 *     description: Reject a pending quote.
 *     tags: [Quotes]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: quoteId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Quote rejected successfully
 *       400:
 *         description: Quote cannot be rejected
 *       404:
 *         description: Quote not found
 */
export const rejectQuote = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const { quoteId } = req.params;
  const ipAddress = req.ip || req.socket.remoteAddress || undefined;

  const quote = await quoteService.rejectQuote(quoteId, userId, ipAddress);

  res.json({
    success: true,
    data: quote,
  });
});

