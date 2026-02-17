import { prisma } from '../config/database';
import { NotFoundError, ValidationError } from '../middleware/errorHandler';
import logger from '../config/logger';
import { Prisma } from '@prisma/client';

export class AccountService {
  /**
   * Get user's linked accounts
   */
  async getLinkedAccounts(userId: string) {
    const linkedAccounts = await prisma.linkedAccount.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });

    return linkedAccounts;
  }

  /**
   * Unlink an OAuth account
   */
  async unlinkAccount(linkedAccountId: string, userId: string, ipAddress?: string) {
    const linkedAccount = await prisma.linkedAccount.findUnique({
      where: { id: linkedAccountId },
      include: {
        user: {
          include: {
            linkedAccounts: true,
            securitySettings: true,
          },
        },
      },
    });

    if (!linkedAccount) {
      throw new NotFoundError('Linked account not found');
    }

    if (linkedAccount.userId !== userId) {
      throw new NotFoundError('Linked account not found');
    }

    // Prevent unlinking if it's the only authentication method and user has no password
    const user = linkedAccount.user;
    const hasPassword = user.securitySettings?.hasPassword || false;
    const linkedAccountsCount = user.linkedAccounts.length;

    if (linkedAccountsCount === 1 && !hasPassword) {
      throw new ValidationError(
        'Cannot unlink account. This is your only authentication method. Please set a password first.'
      );
    }

    // If this is the primary OAuth provider, update user's oauthProvider field
    if (user.oauthProvider === linkedAccount.provider && linkedAccountsCount > 1) {
      const remainingAccount = user.linkedAccounts.find((la) => la.id !== linkedAccountId);
      if (remainingAccount) {
        await prisma.user.update({
          where: { id: userId },
          data: { oauthProvider: remainingAccount.provider },
        });
      } else {
        await prisma.user.update({
          where: { id: userId },
          data: { oauthProvider: null },
        });
      }
    } else if (user.oauthProvider === linkedAccount.provider && linkedAccountsCount === 1) {
      await prisma.user.update({
        where: { id: userId },
        data: { oauthProvider: null },
      });
    }

    // Delete linked account
    await prisma.linkedAccount.delete({
      where: { id: linkedAccountId },
    });

    // Audit log
    await this.auditLog(
      userId,
      'UNLINK_ACCOUNT',
      {
        linkedAccountId,
        provider: linkedAccount.provider,
      },
      'LinkedAccount',
      linkedAccountId,
      ipAddress
    );

    logger.info('Account unlinked', {
      linkedAccountId,
      userId,
      provider: linkedAccount.provider,
    });

    return { success: true, message: 'Account unlinked successfully' };
  }

  /**
   * Get OAuth analytics for user (admin only)
   */
  async getOAuthAnalytics(filters?: {
    provider?: string;
    action?: string;
    success?: boolean;
    startDate?: Date;
    endDate?: Date;
  }) {
    const where: Prisma.OAuthAnalyticsWhereInput = {};

    if (filters?.provider) {
      where.provider = filters.provider;
    }

    if (filters?.action) {
      where.action = filters.action;
    }

    if (filters?.success !== undefined) {
      where.success = filters.success;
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

    const analytics = await prisma.oAuthAnalytics.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 1000, // Limit to prevent large queries
    });

    // Calculate summary statistics
    const total = analytics.length;
    const byProvider = analytics.reduce((acc, item) => {
      acc[item.provider] = (acc[item.provider] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    const byAction = analytics.reduce((acc, item) => {
      acc[item.action] = (acc[item.action] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    const successCount = analytics.filter((a) => a.success).length;
    const failureCount = total - successCount;

    return {
      total,
      successCount,
      failureCount,
      byProvider,
      byAction,
      analytics: analytics.slice(0, 100), // Return first 100 for detailed view
    };
  }

  /**
   * Audit log helper
   */
  private async auditLog(
    userId: string,
    action: string,
    changes: Record<string, unknown>,
    entity: string,
    entityId: string,
    ipAddress?: string
  ) {
    try {
      await prisma.auditLog.create({
        data: {
          userId,
          action,
          entity,
          entityId,
          changes: changes ? (JSON.parse(JSON.stringify(changes)) as Prisma.InputJsonValue) : undefined,
          ipAddress: ipAddress || 'system',
          userAgent: 'system',
        },
      });
    } catch (error) {
      logger.error('Failed to create audit log', { error, userId, action, entity, entityId });
    }
  }
}

