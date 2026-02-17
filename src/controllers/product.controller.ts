import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { ProductService } from '../services/product.service';
import { asyncHandler } from '../middleware/errorHandler';
import logger from '../config/logger';
import { ProductType } from '@prisma/client';

const productService = new ProductService();

/**
 * @swagger
 * /products:
 *   get:
 *     summary: Get all products
 *     description: Retrieve all products with optional filtering.
 *     tags: [Products]
 *     parameters:
 *       - in: query
 *         name: type
 *         schema:
 *           type: string
 *           enum: [TRAVEL, HEALTH_TOPUP, DEVICE, GIG_WORKER]
 *         description: Filter by product type
 *       - in: query
 *         name: isActive
 *         schema:
 *           type: boolean
 *         description: Filter by active status
 *       - in: query
 *         name: search
 *         schema:
 *           type: string
 *         description: Search in product name and description
 *     responses:
 *       200:
 *         description: Products retrieved successfully
 */
export const getProducts = asyncHandler(async (req: AuthRequest, res: Response) => {
  const query = req.query as {
    type?: string;
    isActive?: string;
    search?: string;
  };

  const filters: {
    type?: ProductType;
    isActive?: boolean;
    search?: string;
  } = {};

  if (query.type) {
    // Validate that the type is a valid ProductType
    if (Object.values(ProductType).includes(query.type as ProductType)) {
      filters.type = query.type as ProductType;
    }
  }

  if (query.isActive !== undefined) {
    filters.isActive = query.isActive === 'true';
  }

  if (query.search) {
    filters.search = query.search;
  }

  const products = await productService.getProducts(filters);

  logger.debug('Products retrieved', { count: products.length, filters });

  res.json({
    success: true,
    data: products,
  });
});

/**
 * @swagger
 * /products/{productId}:
 *   get:
 *     summary: Get product by ID
 *     description: Retrieve a specific product by its ID.
 *     tags: [Products]
 *     parameters:
 *       - in: path
 *         name: productId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Product retrieved successfully
 *       404:
 *         description: Product not found
 */
export const getProduct = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { productId } = req.params;

  const product = await productService.getProductById(productId);

  logger.debug('Product retrieved', { productId });

  res.json({
    success: true,
    data: product,
  });
});

/**
 * @swagger
 * /products:
 *   post:
 *     summary: Create a new product
 *     description: Create a new insurance product (Admin/Underwriter only).
 *     tags: [Products]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/CreateProductRequest'
 *     responses:
 *       201:
 *         description: Product created successfully
 *       400:
 *         description: Validation error
 *       401:
 *         description: Unauthorized
 *       403:
 *         description: Forbidden (Admin/Underwriter only)
 */
export const createProduct = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const ipAddress = req.ip || req.socket.remoteAddress || undefined;

  const product = await productService.createProduct(req.body, userId, ipAddress);

  res.status(201).json({
    success: true,
    data: product,
  });
});

/**
 * @swagger
 * /products/{productId}:
 *   put:
 *     summary: Update product
 *     description: Update an existing product (Admin/Underwriter only).
 *     tags: [Products]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: productId
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/UpdateProductRequest'
 *     responses:
 *       200:
 *         description: Product updated successfully
 *       400:
 *         description: Validation error
 *       401:
 *         description: Unauthorized
 *       403:
 *         description: Forbidden
 *       404:
 *         description: Product not found
 */
export const updateProduct = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const { productId } = req.params;
  const ipAddress = req.ip || req.socket.remoteAddress || undefined;

  const product = await productService.updateProduct(productId, req.body, userId, ipAddress);

  res.json({
    success: true,
    data: product,
  });
});

/**
 * @swagger
 * /products/{productId}:
 *   delete:
 *     summary: Delete product
 *     description: Delete a product (Admin only).
 *     tags: [Products]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: productId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Product deleted successfully
 *       401:
 *         description: Unauthorized
 *       403:
 *         description: Forbidden
 *       404:
 *         description: Product not found
 *       409:
 *         description: Product has existing policies or quotes
 */
export const deleteProduct = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const { productId } = req.params;
  const ipAddress = req.ip || req.socket.remoteAddress || undefined;

  const result = await productService.deleteProduct(productId, userId, ipAddress);

  res.json({
    success: true,
    data: result,
  });
});

/**
 * @swagger
 * /products/{productId}/coverage-options:
 *   post:
 *     summary: Add coverage option to product
 *     description: Add a coverage option to a product (Admin/Underwriter only).
 *     tags: [Products]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: productId
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/CreateCoverageOptionRequest'
 *     responses:
 *       201:
 *         description: Coverage option created successfully
 */
export const addCoverageOption = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const { productId } = req.params;
  const ipAddress = req.ip || req.socket.remoteAddress || undefined;

  const coverageOption = await productService.addCoverageOption(
    productId,
    req.body,
    userId,
    ipAddress
  );

  res.status(201).json({
    success: true,
    data: coverageOption,
  });
});

/**
 * @swagger
 * /products/{productId}/coverage-options/{coverageOptionId}:
 *   put:
 *     summary: Update coverage option
 *     description: Update a coverage option (Admin/Underwriter only).
 *     tags: [Products]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: productId
 *         required: true
 *         schema:
 *           type: string
 *       - in: path
 *         name: coverageOptionId
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/UpdateCoverageOptionRequest'
 *     responses:
 *       200:
 *         description: Coverage option updated successfully
 */
export const updateCoverageOption = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const { productId, coverageOptionId } = req.params;
  const ipAddress = req.ip || req.socket.remoteAddress || undefined;

  const coverageOption = await productService.updateCoverageOption(
    productId,
    coverageOptionId,
    req.body,
    userId,
    ipAddress
  );

  res.json({
    success: true,
    data: coverageOption,
  });
});

/**
 * @swagger
 * /products/{productId}/coverage-options/{coverageOptionId}:
 *   delete:
 *     summary: Delete coverage option
 *     description: Delete a coverage option (Admin/Underwriter only).
 *     tags: [Products]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: productId
 *         required: true
 *         schema:
 *           type: string
 *       - in: path
 *         name: coverageOptionId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Coverage option deleted successfully
 */
export const deleteCoverageOption = asyncHandler(async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const { productId, coverageOptionId } = req.params;
  const ipAddress = req.ip || req.socket.remoteAddress || undefined;

  const result = await productService.deleteCoverageOption(
    productId,
    coverageOptionId,
    userId,
    ipAddress
  );

  res.json({
    success: true,
    data: result,
  });
});
