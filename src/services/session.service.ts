import { redis } from '../config/redis';
import { prisma } from '../config/database';
import logger from '../config/logger';

export interface SessionData {
  id: string;
  userId: string;
  token: string;
  refreshToken?: string;
  ipAddress: string;
  userAgent: string;
  deviceName?: string;
  location?: string;
  country?: string;
  city?: string;
  isSuspicious: boolean;
  isActive: boolean;
  lastActivityAt: Date;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export class SessionService {
  private static readonly REDIS_PREFIX = 'session:';
  private static readonly REDIS_REFRESH_PREFIX = 'refresh:';
  private static readonly REDIS_USER_SESSIONS_PREFIX = 'user:sessions:';
  private static readonly REDIS_TTL = 7 * 24 * 60 * 60; // 7 days in seconds

  /**
   * Store session in Redis and database
   */
  async createSession(sessionData: Omit<SessionData, 'id' | 'createdAt' | 'updatedAt'>): Promise<SessionData> {
    // Create session in database first
    const dbSession = await prisma.session.create({
      data: {
        userId: sessionData.userId,
        token: sessionData.token,
        refreshToken: sessionData.refreshToken,
        ipAddress: sessionData.ipAddress,
        userAgent: sessionData.userAgent,
        deviceName: sessionData.deviceName,
        location: sessionData.location,
        country: sessionData.country,
        city: sessionData.city,
        isSuspicious: sessionData.isSuspicious,
        isActive: sessionData.isActive,
        lastActivityAt: sessionData.lastActivityAt,
        expiresAt: sessionData.expiresAt,
      },
    });

    // Store in Redis for fast access
    try {
      const redisKey = `${SessionService.REDIS_PREFIX}${sessionData.token}`;
      const sessionJson = JSON.stringify({
        id: dbSession.id,
        userId: sessionData.userId,
        token: sessionData.token,
        refreshToken: sessionData.refreshToken,
        ipAddress: sessionData.ipAddress,
        userAgent: sessionData.userAgent,
        deviceName: sessionData.deviceName,
        location: sessionData.location,
        country: sessionData.country,
        city: sessionData.city,
        isSuspicious: sessionData.isSuspicious,
        isActive: sessionData.isActive,
        lastActivityAt: sessionData.lastActivityAt.toISOString(),
        expiresAt: sessionData.expiresAt.toISOString(),
        createdAt: dbSession.createdAt.toISOString(),
        updatedAt: dbSession.updatedAt.toISOString(),
      });

      // Calculate TTL based on expiration
      const ttl = Math.floor((sessionData.expiresAt.getTime() - Date.now()) / 1000);
      if (ttl > 0) {
        await redis.setex(redisKey, ttl, sessionJson);
      }

      // Store refresh token mapping if exists
      if (sessionData.refreshToken) {
        const refreshKey = `${SessionService.REDIS_REFRESH_PREFIX}${sessionData.refreshToken}`;
        await redis.setex(refreshKey, ttl, sessionData.token);
      }

      // Add to user's session list
      const userSessionsKey = `${SessionService.REDIS_USER_SESSIONS_PREFIX}${sessionData.userId}`;
      await redis.sadd(userSessionsKey, sessionData.token);
      await redis.expire(userSessionsKey, SessionService.REDIS_TTL);
    } catch (error) {
      // Log error but don't fail - database is the source of truth
      logger.warn('Failed to store session in Redis', { error, sessionId: dbSession.id });
    }

    return {
      id: dbSession.id,
      ...sessionData,
      createdAt: dbSession.createdAt,
      updatedAt: dbSession.updatedAt,
    };
  }

  /**
   * Get session from Redis (with database fallback)
   */
  async getSession(token: string): Promise<SessionData | null> {
    try {
      // Try Redis first
      const redisKey = `${SessionService.REDIS_PREFIX}${token}`;
      const sessionJson = await redis.get(redisKey);

      if (sessionJson) {
        const session = JSON.parse(sessionJson);
        return {
          ...session,
          lastActivityAt: new Date(session.lastActivityAt),
          expiresAt: new Date(session.expiresAt),
          createdAt: new Date(session.createdAt),
          updatedAt: new Date(session.updatedAt),
        };
      }
    } catch (error) {
      logger.warn('Failed to get session from Redis', { error, token: token.substring(0, 10) });
    }

    // Fallback to database
    const dbSession = await prisma.session.findFirst({
      where: {
        token,
        isActive: true,
        expiresAt: {
          gt: new Date(),
        },
      },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            role: true,
            status: true,
          },
        },
      },
    });

    if (!dbSession) {
      return null;
    }

    // Cache in Redis for next time
    try {
      const redisKey = `${SessionService.REDIS_PREFIX}${token}`;
      const sessionJson = JSON.stringify({
        id: dbSession.id,
        userId: dbSession.userId,
        token: dbSession.token,
        refreshToken: dbSession.refreshToken,
        ipAddress: dbSession.ipAddress,
        userAgent: dbSession.userAgent,
        deviceName: dbSession.deviceName,
        location: dbSession.location,
        country: dbSession.country,
        city: dbSession.city,
        isSuspicious: dbSession.isSuspicious,
        isActive: dbSession.isActive,
        lastActivityAt: dbSession.lastActivityAt.toISOString(),
        expiresAt: dbSession.expiresAt.toISOString(),
        createdAt: dbSession.createdAt.toISOString(),
        updatedAt: dbSession.updatedAt.toISOString(),
      });

      const ttl = Math.floor((dbSession.expiresAt.getTime() - Date.now()) / 1000);
      if (ttl > 0) {
        await redis.setex(redisKey, ttl, sessionJson);
      }
    } catch (error) {
      logger.warn('Failed to cache session in Redis', { error });
    }

    return {
      id: dbSession.id,
      userId: dbSession.userId,
      token: dbSession.token,
      refreshToken: dbSession.refreshToken || undefined,
      ipAddress: dbSession.ipAddress,
      userAgent: dbSession.userAgent,
      deviceName: dbSession.deviceName || undefined,
      location: dbSession.location || undefined,
      country: dbSession.country || undefined,
      city: dbSession.city || undefined,
      isSuspicious: dbSession.isSuspicious,
      isActive: dbSession.isActive,
      lastActivityAt: dbSession.lastActivityAt,
      expiresAt: dbSession.expiresAt,
      createdAt: dbSession.createdAt,
      updatedAt: dbSession.updatedAt,
    };
  }

  /**
   * Get session by refresh token
   */
  async getSessionByRefreshToken(refreshToken: string): Promise<SessionData | null> {
    try {
      // Try Redis first
      const refreshKey = `${SessionService.REDIS_REFRESH_PREFIX}${refreshToken}`;
      const token = await redis.get(refreshKey);

      if (token) {
        return this.getSession(token);
      }
    } catch (error) {
      logger.warn('Failed to get session by refresh token from Redis', { error });
    }

    // Fallback to database
    const dbSession = await prisma.session.findFirst({
      where: {
        refreshToken,
        isActive: true,
        expiresAt: {
          gt: new Date(),
        },
      },
    });

    if (!dbSession) {
      return null;
    }

    return this.getSession(dbSession.token);
  }

  /**
   * Update session (last activity, etc.)
   */
  async updateSession(sessionId: string, updates: Partial<SessionData>): Promise<void> {
    // Update database
    await prisma.session.update({
      where: { id: sessionId },
      data: {
        ...(updates.token && { token: updates.token }),
        ...(updates.refreshToken && { refreshToken: updates.refreshToken }),
        ...(updates.ipAddress && { ipAddress: updates.ipAddress }),
        ...(updates.userAgent && { userAgent: updates.userAgent }),
        ...(updates.deviceName !== undefined && { deviceName: updates.deviceName }),
        ...(updates.location !== undefined && { location: updates.location }),
        ...(updates.country !== undefined && { country: updates.country }),
        ...(updates.city !== undefined && { city: updates.city }),
        ...(updates.isSuspicious !== undefined && { isSuspicious: updates.isSuspicious }),
        ...(updates.isActive !== undefined && { isActive: updates.isActive }),
        ...(updates.lastActivityAt && { lastActivityAt: updates.lastActivityAt }),
        ...(updates.expiresAt && { expiresAt: updates.expiresAt }),
      },
    });

    // Update Redis if token exists
    if (updates.token) {
      try {
        const redisKey = `${SessionService.REDIS_PREFIX}${updates.token}`;
        const session = await this.getSession(updates.token);
        if (session) {
          const sessionJson = JSON.stringify({
            ...session,
            ...updates,
            lastActivityAt: (updates.lastActivityAt || session.lastActivityAt).toISOString(),
            expiresAt: (updates.expiresAt || session.expiresAt).toISOString(),
            updatedAt: new Date().toISOString(),
          });

          const ttl = Math.floor(
            ((updates.expiresAt || session.expiresAt).getTime() - Date.now()) / 1000
          );
          if (ttl > 0) {
            await redis.setex(redisKey, ttl, sessionJson);
          }
        }
      } catch (error) {
        logger.warn('Failed to update session in Redis', { error, sessionId });
      }
    }
  }

  /**
   * Invalidate session (logout)
   */
  async invalidateSession(token: string): Promise<void> {
    // Update database
    await prisma.session.updateMany({
      where: { token, isActive: true },
      data: { isActive: false },
    });

    // Remove from Redis
    try {
      const redisKey = `${SessionService.REDIS_PREFIX}${token}`;
      const sessionJson = await redis.get(redisKey);

      if (sessionJson) {
        const session = JSON.parse(sessionJson);
        await redis.del(redisKey);

        // Remove refresh token mapping
        if (session.refreshToken) {
          const refreshKey = `${SessionService.REDIS_REFRESH_PREFIX}${session.refreshToken}`;
          await redis.del(refreshKey);
        }

        // Remove from user's session list
        const userSessionsKey = `${SessionService.REDIS_USER_SESSIONS_PREFIX}${session.userId}`;
        await redis.srem(userSessionsKey, token);
      }
    } catch (error) {
      logger.warn('Failed to invalidate session in Redis', { error });
    }
  }

  /**
   * Invalidate all sessions for a user
   */
  async invalidateAllUserSessions(userId: string): Promise<void> {
    // Update database
    await prisma.session.updateMany({
      where: { userId, isActive: true },
      data: { isActive: false },
    });

    // Remove from Redis
    try {
      const userSessionsKey = `${SessionService.REDIS_USER_SESSIONS_PREFIX}${userId}`;
      const tokens = await redis.smembers(userSessionsKey);

      for (const token of tokens) {
        const redisKey = `${SessionService.REDIS_PREFIX}${token}`;
        const sessionJson = await redis.get(redisKey);

        if (sessionJson) {
          const session = JSON.parse(sessionJson);
          await redis.del(redisKey);

          if (session.refreshToken) {
            const refreshKey = `${SessionService.REDIS_REFRESH_PREFIX}${session.refreshToken}`;
            await redis.del(refreshKey);
          }
        }
      }

      await redis.del(userSessionsKey);
    } catch (error) {
      logger.warn('Failed to invalidate user sessions in Redis', { error, userId });
    }
  }

  /**
   * Get active sessions for a user
   */
  async getUserSessions(userId: string): Promise<Omit<SessionData, 'token' | 'refreshToken'>[]> {
    const sessions = await prisma.session.findMany({
      where: {
        userId,
        isActive: true,
        expiresAt: {
          gt: new Date(),
        },
      },
      select: {
        id: true,
        deviceName: true,
        location: true,
        country: true,
        city: true,
        ipAddress: true,
        userAgent: true,
        isSuspicious: true,
        lastActivityAt: true,
        createdAt: true,
        expiresAt: true,
      },
      orderBy: {
        lastActivityAt: 'desc',
      },
    });

    return sessions.map((s) => ({
      id: s.id,
      userId,
      token: '', // Don't return tokens
      ipAddress: s.ipAddress,
      userAgent: s.userAgent,
      deviceName: s.deviceName || undefined,
      location: s.location || undefined,
      country: s.country || undefined,
      city: s.city || undefined,
      isSuspicious: s.isSuspicious,
      isActive: true,
      lastActivityAt: s.lastActivityAt,
      expiresAt: s.expiresAt,
      createdAt: s.createdAt,
      updatedAt: s.createdAt, // Use createdAt as fallback
    }));
  }
}

export const sessionService = new SessionService();

