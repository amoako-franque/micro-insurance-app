import { ClaimStatus, PaymentStatus, PolicyStatus } from '@prisma/client';
import { prisma } from '../config/database';
import { NotFoundError } from '../middleware/errorHandler';

export interface AnalyticsFilters {
  startDate?: Date;
  endDate?: Date;
  userId?: string;
}

export class AnalyticsService {
  /**
   * Get dashboard analytics (admin only)
   */
  async getDashboardAnalytics(filters?: AnalyticsFilters) {
    const dateFilter = filters?.startDate || filters?.endDate
      ? {
        createdAt: {
          ...(filters.startDate ? { gte: filters.startDate } : {}),
          ...(filters.endDate ? { lte: filters.endDate } : {}),
        },
      }
      : {};

    // User statistics
    const totalUsers = await prisma.user.count({
      where: {
        ...dateFilter,
        ...(filters?.userId ? { id: filters.userId } : {}),
      },
    });

    const activeUsers = await prisma.user.count({
      where: {
        status: 'ACTIVE',
        ...dateFilter,
        ...(filters?.userId ? { id: filters.userId } : {}),
      },
    });

    // Policy statistics
    const totalPolicies = await prisma.policy.count({
      where: {
        ...dateFilter,
        ...(filters?.userId ? { userId: filters.userId } : {}),
      },
    });

    const activePolicies = await prisma.policy.count({
      where: {
        status: PolicyStatus.ACTIVE,
        ...dateFilter,
        ...(filters?.userId ? { userId: filters.userId } : {}),
      },
    });

    // Claim statistics
    const totalClaims = await prisma.claim.count({
      where: {
        ...dateFilter,
        ...(filters?.userId ? { userId: filters.userId } : {}),
      },
    });

    const approvedClaims = await prisma.claim.count({
      where: {
        status: ClaimStatus.APPROVED,
        ...dateFilter,
        ...(filters?.userId ? { userId: filters.userId } : {}),
      },
    });

    const paidClaims = await prisma.claim.count({
      where: {
        status: ClaimStatus.PAID,
        ...dateFilter,
        ...(filters?.userId ? { userId: filters.userId } : {}),
      },
    });

    // Payment statistics
    const totalPayments = await prisma.payment.count({
      where: {
        ...dateFilter,
        ...(filters?.userId ? { userId: filters.userId } : {}),
      },
    });

    const completedPayments = await prisma.payment.findMany({
      where: {
        status: PaymentStatus.COMPLETED,
        ...dateFilter,
        ...(filters?.userId ? { userId: filters.userId } : {}),
      },
      select: {
        amount: true,
        currency: true,
      },
    });

    const totalRevenue = completedPayments.reduce(
      (sum, payment) => sum + payment.amount.toNumber(),
      0
    );

    // Claim amounts
    const claims = await prisma.claim.findMany({
      where: {
        ...dateFilter,
        ...(filters?.userId ? { userId: filters.userId } : {}),
      },
      select: {
        claimAmount: true,
        approvedAmount: true,
        status: true,
      },
    });

    const totalClaimAmount = claims.reduce(
      (sum, claim) => sum + claim.claimAmount.toNumber(),
      0
    );

    const totalApprovedAmount = claims
      .filter((c) => c.approvedAmount)
      .reduce((sum, claim) => sum + (claim.approvedAmount?.toNumber() || 0), 0);

    // Product statistics
    const products = await prisma.product.findMany({
      include: {
        policies: {
          where: {
            ...dateFilter,
            ...(filters?.userId ? { userId: filters.userId } : {}),
          },
        },
      },
    });

    const productStats = products.map((product) => ({
      productId: product.id,
      productName: product.name,
      productType: product.type,
      policyCount: product.policies.length,
    }));

    return {
      users: {
        total: totalUsers,
        active: activeUsers,
      },
      policies: {
        total: totalPolicies,
        active: activePolicies,
      },
      claims: {
        total: totalClaims,
        approved: approvedClaims,
        paid: paidClaims,
        totalAmount: totalClaimAmount,
        approvedAmount: totalApprovedAmount,
      },
      payments: {
        total: totalPayments,
        completed: completedPayments.length,
        totalRevenue,
      },
      products: productStats,
    };
  }

  /**
   * Get user-specific analytics
   */
  async getUserAnalytics(userId: string, filters?: { startDate?: Date; endDate?: Date }) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new NotFoundError('User not found');
    }

    const dateFilter = filters?.startDate || filters?.endDate
      ? {
        createdAt: {
          ...(filters.startDate ? { gte: filters.startDate } : {}),
          ...(filters.endDate ? { lte: filters.endDate } : {}),
        },
      }
      : {};

    // User's policies
    const policies = await prisma.policy.findMany({
      where: {
        userId,
        ...dateFilter,
      },
      include: {
        product: {
          select: {
            name: true,
            type: true,
          },
        },
      },
    });

    // User's claims
    const claims = await prisma.claim.findMany({
      where: {
        userId,
        ...dateFilter,
      },
    });

    // User's payments
    const payments = await prisma.payment.findMany({
      where: {
        userId,
        ...dateFilter,
      },
    });

    const totalPaid = payments
      .filter((p) => p.status === PaymentStatus.COMPLETED)
      .reduce((sum, payment) => sum + payment.amount.toNumber(), 0);

    const totalClaimed = claims.reduce(
      (sum, claim) => sum + claim.claimAmount.toNumber(),
      0
    );

    const totalApproved = claims
      .filter((c) => c.approvedAmount)
      .reduce((sum, claim) => sum + (claim.approvedAmount?.toNumber() || 0), 0);

    return {
      policies: {
        total: policies.length,
        active: policies.filter((p) => p.status === PolicyStatus.ACTIVE).length,
        byProduct: policies.reduce(
          (acc, policy) => {
            const key = policy.product.name;
            acc[key] = (acc[key] || 0) + 1;
            return acc;
          },
          {} as Record<string, number>
        ),
      },
      claims: {
        total: claims.length,
        byStatus: claims.reduce(
          (acc, claim) => {
            acc[claim.status] = (acc[claim.status] || 0) + 1;
            return acc;
          },
          {} as Record<string, number>
        ),
        totalClaimed,
        totalApproved,
      },
      payments: {
        total: payments.length,
        completed: payments.filter((p) => p.status === PaymentStatus.COMPLETED).length,
        totalPaid,
      },
    };
  }

  /**
   * Get audit logs
   */
  async getAuditLogs(
    userId?: string,
    filters?: {
      entity?: string;
      action?: string;
      startDate?: Date;
      endDate?: Date;
      limit?: number;
    }
  ) {
    const where: {
      userId?: string;
      entity?: string;
      action?: string;
      createdAt?: {
        gte?: Date;
        lte?: Date;
      };
    } = {};

    if (userId) {
      where.userId = userId;
    }

    if (filters?.entity) {
      where.entity = filters.entity;
    }

    if (filters?.action) {
      where.action = filters.action;
    }

    if (filters?.startDate || filters?.endDate) {
      where.createdAt = {};
      if (filters.startDate) {
        where.createdAt.gte = filters.startDate;
      }
      if (filters.endDate) {
        where.createdAt.lte = filters.endDate;
      }
    }

    const logs = await prisma.auditLog.findMany({
      where,
      include: {
        user: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: filters?.limit || 100,
    });

    return logs;
  }
}

