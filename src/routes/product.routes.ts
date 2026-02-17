import { Router } from 'express';
import * as productController from '../controllers/product.controller';
import { authenticate, adminOrUnderwriter, adminOnly } from '../middleware/auth';
import { validate } from '../middleware/validator';
import {
  getProductsSchema,
  getProductSchema,
  createProductSchema,
  updateProductSchema,
  deleteProductSchema,
  createCoverageOptionSchema,
  updateCoverageOptionSchema,
  deleteCoverageOptionSchema,
} from '../validators/product.validator';

const router = Router();

router.get('/', validate(getProductsSchema), productController.getProducts);
router.get('/:productId', validate(getProductSchema), productController.getProduct);

router.use(authenticate);

router.post(
  '/',
  adminOrUnderwriter,
  validate(createProductSchema),
  productController.createProduct
);
router.put(
  '/:productId',
  adminOrUnderwriter,
  validate(updateProductSchema),
  productController.updateProduct
);
router.delete(
  '/:productId',
  adminOnly,
  validate(deleteProductSchema),
  productController.deleteProduct
);

router.post(
  '/:productId/coverage-options',
  adminOrUnderwriter,
  validate(createCoverageOptionSchema),
  productController.addCoverageOption
);
router.put(
  '/:productId/coverage-options/:coverageOptionId',
  adminOrUnderwriter,
  validate(updateCoverageOptionSchema),
  productController.updateCoverageOption
);
router.delete(
  '/:productId/coverage-options/:coverageOptionId',
  adminOrUnderwriter,
  validate(deleteCoverageOptionSchema),
  productController.deleteCoverageOption
);

export default router;
