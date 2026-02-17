import { prisma } from '../config/database';
import { NotFoundError, ValidationError } from '../middleware/errorHandler';
import { ProductType, QuoteStatus, UserRole } from '@prisma/client';
import logger from '../config/logger';
import { Decimal } from '@prisma/client/runtime/library';

export interface CreateQuoteInput {
  productId: string;
  coverageAmount: number;
  duration: number;
  startDate: Date;
  metadata?: Record<string, unknown>;
}

export interface AcceptQuoteInput {
  quoteId: string;
}

export interface CalculateQuoteInput {
  productId: string;
  coverageAmount: number;
  duration: number;
  startDate: Date;
  userId?: string;
  metadata?: Record<string, unknown>;
}

export interface QuoteCalculationResult {
  coverageAmount: number;
  premium: number;
  baseRate: number;
  riskMultiplier: number;
  coverageFactor: number;
  durationFactor: number;
  riskScore: number;
  breakdown: {
    basePremium: number;
    riskAdjustment: number;
    coverageAdjustment: number;
    durationAdjustment: number;
  };
}

export class QuoteService {
  /**
   * Calculate quote premium with risk assessment
   */
  async calculateQuote(input: CalculateQuoteInput): Promise<QuoteCalculationResult> {
    const product = await prisma.product.findUnique({
      where: { id: input.productId },
      include: {
        coverageOptions: true,
      },
    });

    if (!product) {
      throw new NotFoundError('Product not found');
    }

    if (!product.isActive) {
      throw new ValidationError('Product is not active');
    }

    // Validate coverage amount
    const coverageAmount = new Decimal(input.coverageAmount);
    if (coverageAmount < product.minCoverage || coverageAmount > product.maxCoverage) {
      throw new ValidationError(
        `Coverage amount must be between ${product.minCoverage} and ${product.maxCoverage}`
      );
    }

    // Validate duration
    if (input.duration < product.minDuration || input.duration > product.maxDuration) {
      throw new ValidationError(
        `Duration must be between ${product.minDuration} and ${product.maxDuration} days`
      );
    }

    // Validate start date
    const startDate = new Date(input.startDate);
    const now = new Date();
    if (startDate < now) {
      throw new ValidationError('Start date cannot be in the past');
    }

    // Calculate base premium
    const baseRate = product.baseRate.toNumber();
    const basePremium = baseRate;

    // Calculate risk score and multiplier
    const riskAssessment = await this.calculateRiskScore(
      input.productId,
      input.userId,
      input.metadata
    );
    const riskScore = riskAssessment.score;
    const riskMultiplier = riskAssessment.multiplier;

    // Calculate coverage factor (higher coverage = higher premium)
    const coverageRange = product.maxCoverage.toNumber() - product.minCoverage.toNumber();
    const coveragePosition = coverageAmount.toNumber() - product.minCoverage.toNumber();
    const coverageRatio = coverageRange > 0 ? coveragePosition / coverageRange : 0;
    // Coverage factor: 0.8 to 1.5 (linear scaling)
    const coverageFactor = 0.8 + coverageRatio * 0.7;

    // Calculate duration factor (longer duration = lower per-day rate)
    const durationRange = product.maxDuration - product.minDuration;
    const durationPosition = input.duration - product.minDuration;
    const durationRatio = durationRange > 0 ? durationPosition / durationRange : 0;
    // Duration factor: 1.2 to 0.9 (longer = cheaper per day)
    const durationFactor = 1.2 - durationRatio * 0.3;

    // Calculate final premium
    // Premium = Base Rate × Risk Multiplier × Coverage Factor × Duration Factor
    const premium = basePremium * riskMultiplier * coverageFactor * durationFactor;

    // Calculate adjustments
    const riskAdjustment = basePremium * (riskMultiplier - 1);
    const coverageAdjustment = basePremium * (coverageFactor - 1);
    const durationAdjustment = basePremium * (durationFactor - 1);

    return {
      coverageAmount: coverageAmount.toNumber(),
      premium: Math.round(premium * 100) / 100, // Round to 2 decimal places
      baseRate,
      riskMultiplier,
      coverageFactor,
      durationFactor,
      riskScore,
      breakdown: {
        basePremium,
        riskAdjustment: Math.round(riskAdjustment * 100) / 100,
        coverageAdjustment: Math.round(coverageAdjustment * 100) / 100,
        durationAdjustment: Math.round(durationAdjustment * 100) / 100,
      },
    };
  }

  /**
   * Calculate risk score based on user profile and product type
   */
  private async calculateRiskScore(
    productId: string,
    userId?: string,
    metadata?: Record<string, unknown>
  ): Promise<{ score: number; multiplier: number }> {
    const product = await prisma.product.findUnique({
      where: { id: productId },
    });

    if (!product) {
      throw new NotFoundError('Product not found');
    }

    let riskScore = 50; // Base risk score (0-100 scale)
    let riskMultiplier = 1.0; // Base multiplier

    // Get user profile if userId provided
    let user = null;
    if (userId) {
      user = await prisma.user.findUnique({
        where: { id: userId },
        include: {
          kycDocuments: true,
          policies: {
            where: {
              status: {
                in: ['ACTIVE', 'EXPIRED'],
              },
            },
          },
          claims: true,
        },
      });
    }

    // Product-specific risk factors
    const riskFactors = await prisma.riskFactor.findMany({
      where: {
        productType: product.type,
        isActive: true,
      },
    });

    // Apply risk factors from metadata
    if (metadata) {
      for (const factor of riskFactors) {
        const factorValue = metadata[factor.factorName];
        if (factorValue && String(factorValue) === factor.factorValue) {
          riskMultiplier *= factor.multiplier.toNumber();
        }
      }
    }

    // User profile-based risk assessment
    if (user) {
      // KYC status impact
      if (user.kycStatus === 'APPROVED') {
        riskScore -= 10; // Lower risk for verified users
        riskMultiplier *= 0.95;
      } else if (user.kycStatus === 'NOT_STARTED' || user.kycStatus === 'PENDING') {
        riskScore += 15; // Higher risk for unverified users
        riskMultiplier *= 1.15;
      }

      // Profile completion impact
      if (user.profileCompleted) {
        riskScore -= 5;
        riskMultiplier *= 0.98;
      } else {
        riskScore += 10;
        riskMultiplier *= 1.1;
      }

      // Claims history impact
      const claimCount = user.claims.length;
      if (claimCount > 0) {
        const approvedClaims = user.claims.filter((c) => c.status === 'APPROVED').length;
        const rejectedClaims = user.claims.filter((c) => c.status === 'REJECTED').length;

        // High rejection rate increases risk
        if (rejectedClaims > 0 && rejectedClaims / claimCount > 0.3) {
          riskScore += 20;
          riskMultiplier *= 1.2;
        }

        // Many approved claims also increase risk slightly
        if (approvedClaims > 3) {
          riskScore += 10;
          riskMultiplier *= 1.1;
        }
      }

      // Policy history impact
      const activePolicies = user.policies.filter((p) => p.status === 'ACTIVE').length;
      if (activePolicies > 0) {
        riskScore -= 5; // Existing customers get slight discount
        riskMultiplier *= 0.97;
      }

      // Age-based risk (if dateOfBirth available)
      if (user.dateOfBirth) {
        const age = new Date().getFullYear() - new Date(user.dateOfBirth).getFullYear();
        if (product.type === ProductType.TRAVEL) {
          // Travel insurance: older travelers may have higher risk
          if (age > 65) {
            riskScore += 15;
            riskMultiplier *= 1.15;
          } else if (age < 25) {
            riskScore += 10;
            riskMultiplier *= 1.1;
          }
        } else if (product.type === ProductType.HEALTH_TOPUP) {
          // Health insurance: age significantly impacts risk
          if (age > 60) {
            riskScore += 25;
            riskMultiplier *= 1.25;
          } else if (age < 30) {
            riskScore -= 5;
            riskMultiplier *= 0.95;
          }
        }
      }
    }

    // Product-specific risk adjustments
    switch (product.type) {
      case ProductType.TRAVEL:
        // Travel-specific: destination risk from metadata
        if (metadata?.destination) {
          // High-risk destinations increase premium
          const highRiskDestinations = ['AFGHANISTAN', 'SYRIA', 'YEMEN', 'LIBYA'];
          if (highRiskDestinations.includes(String(metadata.destination).toUpperCase())) {
            riskScore += 30;
            riskMultiplier *= 1.3;
          }
        }
        break;

      case ProductType.DEVICE:
        // Device insurance: device value and type from metadata
        if (metadata?.deviceValue) {
          const deviceValue = Number(metadata.deviceValue);
          if (deviceValue > 2000) {
            riskScore += 10;
            riskMultiplier *= 1.1;
          }
        }
        break;

      case ProductType.GIG_WORKER:
        // Gig worker: occupation and work frequency
        if (user?.occupation) {
          const highRiskOccupations = ['DELIVERY', 'RIDE_SHARE', 'FOOD_DELIVERY'];
          if (highRiskOccupations.includes(user.occupation.toUpperCase())) {
            riskScore += 15;
            riskMultiplier *= 1.15;
          }
        }
        break;
    }

    // Normalize risk score to 0-100 range
    riskScore = Math.max(0, Math.min(100, riskScore));

    // Ensure multiplier is within reasonable bounds (0.5 to 2.0)
    riskMultiplier = Math.max(0.5, Math.min(2.0, riskMultiplier));

    return {
      score: Math.round(riskScore * 100) / 100,
      multiplier: Math.round(riskMultiplier * 10000) / 10000, // 4 decimal places
    };
  }

  /**
   * Create a quote
   */
  async createQuote(input: CreateQuoteInput, userId: string, ipAddress?: string) {
    // Calculate quote
    const calculation = await this.calculateQuote({
      productId: input.productId,
      coverageAmount: input.coverageAmount,
      duration: input.duration,
      startDate: input.startDate,
      userId,
      metadata: input.metadata,
    });

    // Calculate end date
    const startDate = new Date(input.startDate);
    const endDate = new Date(startDate);
    endDate.setDate(endDate.getDate() + input.duration);

    // Quote expires in 7 days
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);

    const quote = await prisma.quote.create({
      data: {
        userId,
        productId: input.productId,
        coverageAmount: new Decimal(calculation.coverageAmount),
        premium: new Decimal(calculation.premium),
        duration: input.duration,
        startDate,
        endDate,
        riskScore: new Decimal(calculation.riskScore),
        metadata: {
          ...input.metadata,
          calculation: calculation.breakdown,
          riskMultiplier: calculation.riskMultiplier,
          coverageFactor: calculation.coverageFactor,
          durationFactor: calculation.durationFactor,
        },
        expiresAt,
        status: QuoteStatus.PENDING,
      },
      include: {
        product: {
          include: {
            coverageOptions: true,
          },
        },
        user: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
          },
        },
      },
    });

    await this.auditLog(
      userId,
      'CREATE_QUOTE',
      { quoteId: quote.id, productId: input.productId },
      'Quote',
      quote.id,
      ipAddress
    );

    logger.info('Quote created', {
      quoteId: quote.id,
      userId,
      productId: input.productId,
      premium: calculation.premium,
    });

    return quote;
  }

  /**
   * Get quote by ID
   */
  async getQuoteById(quoteId: string, userId?: string) {
    const quote = await prisma.quote.findUnique({
      where: { id: quoteId },
      include: {
        product: {
          include: {
            coverageOptions: true,
          },
        },
        user: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
          },
        },
      },
    });

    if (!quote) {
      throw new NotFoundError('Quote not found');
    }

    // Check if quote is expired
    if (new Date() > quote.expiresAt && quote.status === QuoteStatus.PENDING) {
      await prisma.quote.update({
        where: { id: quoteId },
        data: { status: QuoteStatus.EXPIRED },
      });
      quote.status = QuoteStatus.EXPIRED;
    }

    // Users can only view their own quotes (unless admin)
    if (userId && quote.userId !== userId) {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { role: true },
      });

      if (!user || (user.role !== UserRole.ADMIN && user.role !== UserRole.UNDERWRITER)) {
        throw new NotFoundError('Quote not found');
      }
    }

    return quote;
  }

  /**
   * Get user's quotes
   */
  async getUserQuotes(userId: string, filters?: { status?: QuoteStatus; productId?: string }) {
    const where: {
      userId: string;
      status?: QuoteStatus;
      productId?: string;
    } = {
      userId,
    };

    if (filters?.status) {
      where.status = filters.status;
    }

    if (filters?.productId) {
      where.productId = filters.productId;
    }

    const quotes = await prisma.quote.findMany({
      where,
      include: {
        product: {
          select: {
            id: true,
            name: true,
            type: true,
            description: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    // Check and update expired quotes
    const now = new Date();
    const expiredQuotes = quotes.filter(
      (q) => q.status === QuoteStatus.PENDING && new Date(q.expiresAt) < now
    );

    if (expiredQuotes.length > 0) {
      await prisma.quote.updateMany({
        where: {
          id: { in: expiredQuotes.map((q) => q.id) },
        },
        data: { status: QuoteStatus.EXPIRED },
      });

      // Update local objects
      expiredQuotes.forEach((q) => {
        q.status = QuoteStatus.EXPIRED;
      });
    }

    return quotes;
  }

  /**
   * Accept a quote
   */
  async acceptQuote(quoteId: string, userId: string, ipAddress?: string) {
    const quote = await prisma.quote.findUnique({
      where: { id: quoteId },
      include: {
        product: true,
      },
    });

    if (!quote) {
      throw new NotFoundError('Quote not found');
    }

    if (quote.userId !== userId) {
      throw new NotFoundError('Quote not found');
    }

    // Check if quote is expired
    if (new Date() > quote.expiresAt) {
      await prisma.quote.update({
        where: { id: quoteId },
        data: { status: QuoteStatus.EXPIRED },
      });
      throw new ValidationError('Quote has expired');
    }

    if (quote.status !== QuoteStatus.PENDING) {
      throw new ValidationError(`Quote cannot be accepted. Current status: ${quote.status}`);
    }

    // Update quote status
    const updatedQuote = await prisma.quote.update({
      where: { id: quoteId },
      data: { status: QuoteStatus.ACCEPTED },
      include: {
        product: true,
        user: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
          },
        },
      },
    });

    await this.auditLog(userId, 'ACCEPT_QUOTE', { quoteId }, 'Quote', quoteId, ipAddress);

    logger.info('Quote accepted', { quoteId, userId });

    return updatedQuote;
  }

  /**
   * Reject a quote
   */
  async rejectQuote(quoteId: string, userId: string, ipAddress?: string) {
    const quote = await prisma.quote.findUnique({
      where: { id: quoteId },
    });

    if (!quote) {
      throw new NotFoundError('Quote not found');
    }

    if (quote.userId !== userId) {
      throw new NotFoundError('Quote not found');
    }

    if (quote.status !== QuoteStatus.PENDING) {
      throw new ValidationError(`Quote cannot be rejected. Current status: ${quote.status}`);
    }

    const updatedQuote = await prisma.quote.update({
      where: { id: quoteId },
      data: { status: QuoteStatus.REJECTED },
    });

    await this.auditLog(userId, 'REJECT_QUOTE', { quoteId }, 'Quote', quoteId, ipAddress);

    logger.info('Quote rejected', { quoteId, userId });

    return updatedQuote;
  }

  /**
   * Cleanup expired quotes (scheduled job)
   */
  async cleanupExpiredQuotes() {
    const now = new Date();
    const result = await prisma.quote.updateMany({
      where: {
        status: QuoteStatus.PENDING,
        expiresAt: { lt: now },
      },
      data: { status: QuoteStatus.EXPIRED },
    });

    logger.info('Expired quotes cleaned up', { count: result.count });

    return result.count;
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
          entity: entity || 'Quote',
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
