import { prisma } from '../config/database';
import { AppError, NotFoundError, ValidationError } from '../middleware/errorHandler';
import { ProductType } from '@prisma/client';
import { Prisma } from '@prisma/client';
import logger from '../config/logger';
import { Decimal } from '@prisma/client/runtime/library';

export interface CreateProductInput {
  name: string;
  type: ProductType;
  description: string;
  baseRate: number;
  minCoverage: number;
  maxCoverage: number;
  minDuration: number;
  maxDuration: number;
  features: Record<string, unknown>;
  exclusions: Record<string, unknown>;
  termsUrl: string;
}

export interface UpdateProductInput {
  name?: string;
  description?: string;
  baseRate?: number;
  minCoverage?: number;
  maxCoverage?: number;
  minDuration?: number;
  maxDuration?: number;
  features?: Record<string, unknown>;
  exclusions?: Record<string, unknown>;
  termsUrl?: string;
  isActive?: boolean;
}

export interface CreateCoverageOptionInput {
  name: string;
  description: string;
  coverageAmount: number;
  premium: number;
  deductible: number;
  isDefault?: boolean;
}

export interface UpdateCoverageOptionInput {
  name?: string;
  description?: string;
  coverageAmount?: number;
  premium?: number;
  deductible?: number;
  isDefault?: boolean;
}

export class ProductService {
  /**
   * Get all products with optional filtering
   */
  async getProducts(filters?: { type?: ProductType; isActive?: boolean; search?: string }) {
    const where: {
      type?: ProductType;
      isActive?: boolean;
      OR?: Array<{
        name?: { contains: string; mode: 'insensitive' };
        description?: { contains: string; mode: 'insensitive' };
      }>;
    } = {};

    if (filters?.type) {
      where.type = filters.type;
    }

    if (filters?.isActive !== undefined) {
      where.isActive = filters.isActive;
    }

    if (filters?.search) {
      where.OR = [
        { name: { contains: filters.search, mode: 'insensitive' } },
        { description: { contains: filters.search, mode: 'insensitive' } },
      ];
    }

    const products = await prisma.product.findMany({
      where,
      include: {
        coverageOptions: {
          orderBy: { isDefault: 'desc' },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return products;
  }

  /**
   * Get product by ID
   */
  async getProductById(productId: string) {
    const product = await prisma.product.findUnique({
      where: { id: productId },
      include: {
        coverageOptions: {
          orderBy: { isDefault: 'desc' },
        },
      },
    });

    if (!product) {
      throw new NotFoundError('Product not found');
    }

    return product;
  }

  /**
   * Create a new product (Admin/Underwriter only)
   */
  async createProduct(input: CreateProductInput, userId: string, ipAddress?: string) {
    // Validate coverage range
    if (input.minCoverage >= input.maxCoverage) {
      throw new ValidationError('Minimum coverage must be less than maximum coverage');
    }

    // Validate duration range
    if (input.minDuration >= input.maxDuration) {
      throw new ValidationError('Minimum duration must be less than maximum duration');
    }

    // Validate base rate
    if (input.baseRate <= 0) {
      throw new ValidationError('Base rate must be greater than zero');
    }

    // Validate duration (must be positive)
    if (input.minDuration <= 0 || input.maxDuration <= 0) {
      throw new ValidationError('Duration must be greater than zero');
    }

    const product = await prisma.product.create({
      data: {
        name: input.name,
        type: input.type,
        description: input.description,
        baseRate: new Decimal(input.baseRate),
        minCoverage: new Decimal(input.minCoverage),
        maxCoverage: new Decimal(input.maxCoverage),
        minDuration: input.minDuration,
        maxDuration: input.maxDuration,
        features: input.features as Prisma.InputJsonValue,
        exclusions: input.exclusions as Prisma.InputJsonValue,
        termsUrl: input.termsUrl,
      },
      include: {
        coverageOptions: true,
      },
    });

    await this.auditLog(
      userId,
      'CREATE_PRODUCT',
      { productId: product.id, name: product.name },
      'Product',
      product.id,
      ipAddress
    );

    logger.info('Product created', { productId: product.id, name: product.name, userId });

    return product;
  }

  /**
   * Update product (Admin/Underwriter only)
   */
  async updateProduct(
    productId: string,
    input: UpdateProductInput,
    userId: string,
    ipAddress?: string
  ) {
    const existingProduct = await prisma.product.findUnique({
      where: { id: productId },
    });

    if (!existingProduct) {
      throw new NotFoundError('Product not found');
    }

    // Validate coverage range if both are provided
    if (input.minCoverage !== undefined && input.maxCoverage !== undefined) {
      if (input.minCoverage >= input.maxCoverage) {
        throw new ValidationError('Minimum coverage must be less than maximum coverage');
      }
    } else if (input.minCoverage !== undefined) {
      if (input.minCoverage >= existingProduct.maxCoverage.toNumber()) {
        throw new ValidationError('Minimum coverage must be less than maximum coverage');
      }
    } else if (input.maxCoverage !== undefined) {
      if (existingProduct.minCoverage.toNumber() >= input.maxCoverage) {
        throw new ValidationError('Minimum coverage must be less than maximum coverage');
      }
    }

    // Validate duration range if both are provided
    if (input.minDuration !== undefined && input.maxDuration !== undefined) {
      if (input.minDuration >= input.maxDuration) {
        throw new ValidationError('Minimum duration must be less than maximum duration');
      }
    } else if (input.minDuration !== undefined) {
      if (input.minDuration >= existingProduct.maxDuration) {
        throw new ValidationError('Minimum duration must be less than maximum duration');
      }
    } else if (input.maxDuration !== undefined) {
      if (existingProduct.minDuration >= input.maxDuration) {
        throw new ValidationError('Minimum duration must be less than maximum duration');
      }
    }

    const updateData: Prisma.ProductUpdateInput = {};

    if (input.name !== undefined) updateData.name = input.name;
    if (input.description !== undefined) updateData.description = input.description;
    if (input.baseRate !== undefined) updateData.baseRate = new Decimal(input.baseRate);
    if (input.minCoverage !== undefined) updateData.minCoverage = new Decimal(input.minCoverage);
    if (input.maxCoverage !== undefined) updateData.maxCoverage = new Decimal(input.maxCoverage);
    if (input.minDuration !== undefined) updateData.minDuration = input.minDuration;
    if (input.maxDuration !== undefined) updateData.maxDuration = input.maxDuration;
    if (input.features !== undefined) updateData.features = input.features as Prisma.InputJsonValue;
    if (input.exclusions !== undefined)
      updateData.exclusions = input.exclusions as Prisma.InputJsonValue;
    if (input.termsUrl !== undefined) updateData.termsUrl = input.termsUrl;
    if (input.isActive !== undefined) updateData.isActive = input.isActive;

    const updatedProduct = await prisma.product.update({
      where: { id: productId },
      data: updateData as Prisma.ProductUpdateInput,
      include: {
        coverageOptions: {
          orderBy: { isDefault: 'desc' },
        },
      },
    });

    await this.auditLog(
      userId,
      'UPDATE_PRODUCT',
      { productId, changes: input },
      'Product',
      productId,
      ipAddress
    );

    logger.info('Product updated', { productId, userId });

    return updatedProduct;
  }

  /**
   * Delete product (Admin only)
   */
  async deleteProduct(productId: string, userId: string, ipAddress?: string) {
    const product = await prisma.product.findUnique({
      where: { id: productId },
      include: {
        policies: { take: 1 },
        quotes: { take: 1 },
      },
    });

    if (!product) {
      throw new NotFoundError('Product not found');
    }

    // Prevent deletion if product has active policies or quotes
    if (product.policies.length > 0) {
      throw new AppError(
        'Cannot delete product with existing policies',
        409,
        'PRODUCT_HAS_POLICIES'
      );
    }

    if (product.quotes.length > 0) {
      throw new AppError('Cannot delete product with existing quotes', 409, 'PRODUCT_HAS_QUOTES');
    }

    await prisma.product.delete({
      where: { id: productId },
    });

    await this.auditLog(
      userId,
      'DELETE_PRODUCT',
      { productId, name: product.name },
      'Product',
      productId,
      ipAddress
    );

    logger.info('Product deleted', { productId, userId });

    return { message: 'Product deleted successfully' };
  }

  /**
   * Add coverage option to product
   */
  async addCoverageOption(
    productId: string,
    input: CreateCoverageOptionInput,
    userId: string,
    ipAddress?: string
  ) {
    const product = await prisma.product.findUnique({
      where: { id: productId },
    });

    if (!product) {
      throw new NotFoundError('Product not found');
    }

    // Validate coverage amount is within product limits
    const coverageAmount = new Decimal(input.coverageAmount);
    if (coverageAmount < product.minCoverage || coverageAmount > product.maxCoverage) {
      throw new ValidationError(
        `Coverage amount must be between ${product.minCoverage} and ${product.maxCoverage}`
      );
    }

    // Validate premium and deductible
    if (input.premium <= 0) {
      throw new ValidationError('Premium must be greater than zero');
    }

    if (input.deductible < 0) {
      throw new ValidationError('Deductible cannot be negative');
    }

    // If this is set as default, unset other defaults
    if (input.isDefault) {
      await prisma.coverageOption.updateMany({
        where: { productId, isDefault: true },
        data: { isDefault: false },
      });
    }

    const coverageOption = await prisma.coverageOption.create({
      data: {
        productId,
        name: input.name,
        description: input.description,
        coverageAmount,
        premium: new Decimal(input.premium),
        deductible: new Decimal(input.deductible),
        isDefault: input.isDefault || false,
      },
    });

    await this.auditLog(
      userId,
      'CREATE_COVERAGE_OPTION',
      { productId, coverageOptionId: coverageOption.id },
      'CoverageOption',
      coverageOption.id,
      ipAddress
    );

    logger.info('Coverage option created', {
      productId,
      coverageOptionId: coverageOption.id,
      userId,
    });

    return coverageOption;
  }

  /**
   * Update coverage option
   */
  async updateCoverageOption(
    productId: string,
    coverageOptionId: string,
    input: UpdateCoverageOptionInput,
    userId: string,
    ipAddress?: string
  ) {
    const product = await prisma.product.findUnique({
      where: { id: productId },
    });

    if (!product) {
      throw new NotFoundError('Product not found');
    }

    const coverageOption = await prisma.coverageOption.findFirst({
      where: {
        id: coverageOptionId,
        productId,
      },
    });

    if (!coverageOption) {
      throw new NotFoundError('Coverage option not found');
    }

    // Validate coverage amount if provided
    if (input.coverageAmount !== undefined) {
      const coverageAmount = new Decimal(input.coverageAmount);
      if (coverageAmount < product.minCoverage || coverageAmount > product.maxCoverage) {
        throw new ValidationError(
          `Coverage amount must be between ${product.minCoverage} and ${product.maxCoverage}`
        );
      }
    }

    // Validate premium and deductible
    if (input.premium !== undefined && input.premium <= 0) {
      throw new ValidationError('Premium must be greater than zero');
    }

    if (input.deductible !== undefined && input.deductible < 0) {
      throw new ValidationError('Deductible cannot be negative');
    }

    // If setting as default, unset other defaults
    if (input.isDefault === true) {
      await prisma.coverageOption.updateMany({
        where: { productId, isDefault: true, id: { not: coverageOptionId } },
        data: { isDefault: false },
      });
    }

    const updateData: {
      name?: string;
      description?: string;
      coverageAmount?: Decimal;
      premium?: Decimal;
      deductible?: Decimal;
      isDefault?: boolean;
    } = {};

    if (input.name !== undefined) updateData.name = input.name;
    if (input.description !== undefined) updateData.description = input.description;
    if (input.coverageAmount !== undefined)
      updateData.coverageAmount = new Decimal(input.coverageAmount);
    if (input.premium !== undefined) updateData.premium = new Decimal(input.premium);
    if (input.deductible !== undefined) updateData.deductible = new Decimal(input.deductible);
    if (input.isDefault !== undefined) updateData.isDefault = input.isDefault;

    const updatedOption = await prisma.coverageOption.update({
      where: { id: coverageOptionId },
      data: updateData,
    });

    await this.auditLog(
      userId,
      'UPDATE_COVERAGE_OPTION',
      { productId, coverageOptionId, changes: input },
      'CoverageOption',
      coverageOptionId,
      ipAddress
    );

    logger.info('Coverage option updated', { productId, coverageOptionId, userId });

    return updatedOption;
  }

  /**
   * Delete coverage option
   */
  async deleteCoverageOption(
    productId: string,
    coverageOptionId: string,
    userId: string,
    ipAddress?: string
  ) {
    const coverageOption = await prisma.coverageOption.findFirst({
      where: {
        id: coverageOptionId,
        productId,
      },
    });

    if (!coverageOption) {
      throw new NotFoundError('Coverage option not found');
    }

    await prisma.coverageOption.delete({
      where: { id: coverageOptionId },
    });

    await this.auditLog(
      userId,
      'DELETE_COVERAGE_OPTION',
      { productId, coverageOptionId },
      'CoverageOption',
      coverageOptionId,
      ipAddress
    );

    logger.info('Coverage option deleted', { productId, coverageOptionId, userId });

    return { message: 'Coverage option deleted successfully' };
  }

  /**
   * Audit log helper
   */
  private async auditLog(
    userId: string,
    action: string,
    meta?: Record<string, unknown>,
    entity?: string,
    entityId?: string,
    ipAddress?: string
  ) {
    try {
      await prisma.auditLog.create({
        data: {
          userId,
          action,
          entity: entity || 'Product',
          entityId,
          changes: meta ? JSON.stringify(meta) : undefined,
          ipAddress: ipAddress || '',
          userAgent: '',
        },
      });
    } catch (error) {
      // Don't fail the operation if audit log fails
      logger.error('Failed to create audit log', { error, userId, action });
    }
  }
}
