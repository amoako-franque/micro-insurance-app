import { prisma } from '../config/database';
import { NotFoundError, ValidationError } from '../middleware/errorHandler';
import logger from '../config/logger';
import { Prisma } from '@prisma/client';

export interface UpdateSecuritySettingsInput {
  recoveryEmail?: string;
  recoveryPhone?: string;
}

export class SecurityService {
  /**
   * Get user's security settings
   */
  async getSecuritySettings(userId: string) {
    let settings = await prisma.securitySettings.findUnique({
      where: { userId },
    });

    // Create default settings if they don't exist
    if (!settings) {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { passwordHash: true },
      });

      settings = await prisma.securitySettings.create({
        data: {
          userId,
          hasPassword: !!user?.passwordHash,
          passwordSetAt: user?.passwordHash ? new Date() : null,
        },
      });
    }

    return settings;
  }

  /**
   * Update security settings
   */
  async updateSecuritySettings(
    userId: string,
    input: UpdateSecuritySettingsInput,
    ipAddress?: string
  ) {
    // Validate recovery email format if provided
    if (input.recoveryEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.recoveryEmail)) {
      throw new ValidationError('Invalid recovery email format');
    }

    // Validate recovery phone format if provided
    if (input.recoveryPhone && input.recoveryPhone.length < 10) {
      throw new ValidationError('Recovery phone number must be at least 10 characters');
    }

    // Get or create security settings
    let settings = await prisma.securitySettings.findUnique({
      where: { userId },
    });

    if (!settings) {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { passwordHash: true },
      });

      settings = await prisma.securitySettings.create({
        data: {
          userId,
          hasPassword: !!user?.passwordHash,
          passwordSetAt: user?.passwordHash ? new Date() : null,
          recoveryEmail: input.recoveryEmail,
          recoveryPhone: input.recoveryPhone,
        },
      });
    } else {
      settings = await prisma.securitySettings.update({
        where: { userId },
        data: {
          recoveryEmail: input.recoveryEmail !== undefined ? input.recoveryEmail : settings.recoveryEmail,
          recoveryPhone: input.recoveryPhone !== undefined ? input.recoveryPhone : settings.recoveryPhone,
        },
      });
    }

    // Audit log
    await this.auditLog(
      userId,
      'UPDATE_SECURITY_SETTINGS',
      {
        changes: input,
      },
      'SecuritySettings',
      settings.id,
      ipAddress
    );

    logger.info('Security settings updated', { userId });

    return settings;
  }

  /**
   * Get security summary (password status, 2FA, linked accounts, etc.)
   */
  async getSecuritySummary(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        securitySettings: true,
        linkedAccounts: true,
      },
    });

    if (!user) {
      throw new NotFoundError('User not found');
    }

    const settings = user.securitySettings || (await this.getSecuritySettings(userId));

    return {
      hasPassword: settings.hasPassword,
      twoFactorEnabled: user.twoFactorEnabled,
      linkedAccountsCount: user.linkedAccounts.length,
      linkedAccounts: user.linkedAccounts.map((la) => ({
        provider: la.provider,
        email: la.email,
        displayName: la.displayName,
        linkedAt: la.createdAt,
      })),
      recoveryEmail: settings.recoveryEmail,
      recoveryPhone: settings.recoveryPhone,
      accountLocked: settings.lockedUntil ? settings.lockedUntil > new Date() : false,
      lockedUntil: settings.lockedUntil,
      lastPasswordChange: settings.lastPasswordChange,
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

