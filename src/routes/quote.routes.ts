import { Router } from 'express';
import * as quoteController from '../controllers/quote.controller';
import { authenticate } from '../middleware/auth';
import { validate } from '../middleware/validator';
import {
  calculateQuoteSchema,
  createQuoteSchema,
  getQuoteSchema,
  getUserQuotesSchema,
  acceptQuoteSchema,
  rejectQuoteSchema,
} from '../validators/quote.validator';

const router = Router();

// All quote routes require authentication
router.use(authenticate);

// Quote calculation and management
router.post('/calculate', validate(calculateQuoteSchema), quoteController.calculateQuote);
router.post('/', validate(createQuoteSchema), quoteController.createQuote);
router.get('/', validate(getUserQuotesSchema), quoteController.getUserQuotes);
router.get('/:quoteId', validate(getQuoteSchema), quoteController.getQuote);
router.post('/:quoteId/accept', validate(acceptQuoteSchema), quoteController.acceptQuote);
router.post('/:quoteId/reject', validate(rejectQuoteSchema), quoteController.rejectQuote);

export default router;

