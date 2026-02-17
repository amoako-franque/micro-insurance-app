import { Request, Response, NextFunction } from 'express';
import { verifyAccessToken } from '../utils/security';
import { prisma } from '../config/database';
import { AppError, AuthenticationError, AuthorizationError } from './errorHandler';
import { UserRole, UserStatus } from '@prisma/client';
import logger from '../config/logger';

export interface AuthRequest extends Request {
  user?: {
    id: string;
    email: string;
    role: UserRole;
  };
}

/**
 * Authentication middleware
 * Validates JWT token and sets user context
 */
export const authenticate = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AuthenticationError('No token provided');
    }

    const token = authHeader.substring(7);

    // Verify token
    let decoded: { userId: string; role?: string };
    try {
      decoded = verifyAccessToken(token) as { userId: string; role?: string };
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Invalid token';
      if (errorMessage === 'Token expired') {
        throw new AppError('Token expired', 401, 'TOKEN_EXPIRED');
      }
      throw new AuthenticationError('Invalid token');
    }

    // Check if session exists and is active (Redis-backed)
    const { sessionService } = await import('../services/session.service');
    const session = await sessionService.getSession(token);

    if (!session) {
      throw new AuthenticationError('Invalid or expired session');
    }

    // Verify token matches session user
    if (session.userId !== decoded.userId) {
      throw new AuthenticationError('Token user mismatch');
    }

    // Get user info
    const user = await prisma.user.findUnique({
      where: { id: session.userId },
      select: {
        id: true,
        email: true,
        role: true,
        status: true,
      },
    });

    if (!user) {
      throw new AuthenticationError('User not found');
    }

    // Check if user is active
    if (user.status !== UserStatus.ACTIVE) {
      throw new AppError('Account is not active', 403, 'ACCOUNT_INACTIVE');
    }

    // Update last activity timestamp (non-blocking, Redis-backed)
    sessionService.updateSession(session.id, { lastActivityAt: new Date() }).catch((error) => {
      // Log but don't fail the request if update fails
      logger.warn('Failed to update session lastActivityAt', { sessionId: session.id, error });
    });

    // Set user context
    req.user = {
      id: user.id,
      email: user.email,
      role: user.role,
    };

    next();
  } catch (error) {
    next(error);
  }
};

/**
 * Optional authentication middleware
 * Sets user context if token is provided, but doesn't require it
 */
export const optionalAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;

    if (authHeader && authHeader.startsWith('Bearer ')) {
      // Try to authenticate, but don't fail if it doesn't work
      await authenticate(req, res, () => {
        // Continue even if auth fails
        next();
      });
    } else {
      next();
    }
  } catch (error) {
    // Continue without authentication
    next();
  }
};

/**
 * Role-based authorization middleware
 * Requires specific role(s) to access the route
 */
export const authorize = (...allowedRoles: UserRole[]) => {
  return (req: AuthRequest, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      throw new AuthenticationError('Authentication required');
    }

    if (!allowedRoles.includes(req.user.role)) {
      throw new AuthorizationError('Insufficient permissions');
    }

    next();
  };
};

/**
 * Admin only middleware
 */
export const adminOnly = authorize(UserRole.ADMIN);

/**
 * Admin or Agent middleware
 */
export const adminOrAgent = authorize(UserRole.ADMIN, UserRole.AGENT);

/**
 * Admin or Underwriter middleware
 */
export const adminOrUnderwriter = authorize(UserRole.ADMIN, UserRole.UNDERWRITER);

/**
 * Admin, Agent, or Underwriter middleware
 */
export const staffOnly = authorize(UserRole.ADMIN, UserRole.AGENT, UserRole.UNDERWRITER);
