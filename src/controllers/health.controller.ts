import { Request, Response } from 'express';
import { prisma } from '../config/database';
import RedisClient from '../config/redis';
import { asyncHandler } from '../middleware/errorHandler';
import logger from '../config/logger';
import config from '../config';

interface HealthCheckResult {
  status: 'healthy' | 'degraded' | 'unhealthy';
  timestamp: string;
  uptime: number;
  environment: string;
  version: string;
  services: {
    database: {
      status: 'healthy' | 'unhealthy';
      responseTime?: number;
      error?: string;
    };
    redis: {
      status: 'healthy' | 'unhealthy';
      responseTime?: number;
      error?: string;
    };
    memory: {
      used: number;
      total: number;
      percentage: number;
    };
  };
}

/**
 * @swagger
 * /health:
 *   get:
 *     summary: Health check endpoint
 *     description: Comprehensive health check that verifies database, Redis, and memory status. Used by load balancers, monitoring systems, and Kubernetes probes.
 *     tags: [Health]
 *     responses:
 *       200:
 *         description: Service is healthy or degraded
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 data:
 *                   type: object
 *                   properties:
 *                     status:
 *                       type: string
 *                       enum: [healthy, degraded, unhealthy]
 *                     timestamp:
 *                       type: string
 *                       format: date-time
 *                     uptime:
 *                       type: number
 *                     environment:
 *                       type: string
 *                     version:
 *                       type: string
 *                     services:
 *                       type: object
 *       503:
 *         description: Service is unhealthy
 */
export const healthCheck = asyncHandler(async (_req: Request, res: Response) => {
  const startTime = Date.now();
  const healthStatus: HealthCheckResult = {
    status: 'healthy',
    timestamp: new Date().toISOString(),
    uptime: Math.floor(process.uptime()),
    environment: config.env,
    version: '1.0.0',
    services: {
      database: { status: 'unhealthy' },
      redis: { status: 'unhealthy' },
      memory: {
        used: 0,
        total: 0,
        percentage: 0,
      },
    },
  };

  // Check database connection
  try {
    const dbStartTime = Date.now();
    await prisma.$queryRaw`SELECT 1`;
    const dbResponseTime = Date.now() - dbStartTime;
    healthStatus.services.database = {
      status: 'healthy',
      responseTime: dbResponseTime,
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    healthStatus.services.database = {
      status: 'unhealthy',
      error: errorMessage,
    };
    healthStatus.status = 'unhealthy';
    logger.error('Database health check failed:', error);
  }

  // Check Redis connection
  try {
    const redisStartTime = Date.now();
    const isConnected = await RedisClient.testConnection();
    const redisResponseTime = Date.now() - redisStartTime;
    healthStatus.services.redis = {
      status: isConnected ? 'healthy' : 'unhealthy',
      responseTime: redisResponseTime,
    };
    if (!isConnected) {
      healthStatus.status = 'degraded'; // Degraded, not unhealthy (can use DB fallback)
    }
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    healthStatus.services.redis = {
      status: 'unhealthy',
      error: errorMessage,
    };
    // Redis failure doesn't make system unhealthy (we have DB fallback)
    if (healthStatus.status === 'healthy') {
      healthStatus.status = 'degraded';
    }
    logger.warn('Redis health check failed:', error);
  }

  // Check memory usage
  const memoryUsage = process.memoryUsage();
  const totalMemory = memoryUsage.heapTotal;
  const usedMemory = memoryUsage.heapUsed;
  const memoryPercentage = (usedMemory / totalMemory) * 100;

  healthStatus.services.memory = {
    used: Math.round(usedMemory / 1024 / 1024), // MB
    total: Math.round(totalMemory / 1024 / 1024), // MB
    percentage: Math.round(memoryPercentage * 100) / 100,
  };

  // Warn if memory usage is high
  if (memoryPercentage > 90) {
    logger.warn('High memory usage detected', {
      percentage: memoryPercentage,
      used: healthStatus.services.memory.used,
      total: healthStatus.services.memory.total,
    });
    if (healthStatus.status === 'healthy') {
      healthStatus.status = 'degraded';
    }
  }

  const totalResponseTime = Date.now() - startTime;
  const statusCode = healthStatus.status === 'healthy' ? 200 : healthStatus.status === 'degraded' ? 200 : 503;

  // Add response time header
  res.setHeader('X-Response-Time', `${totalResponseTime}ms`);

  res.status(statusCode).json({
    success: healthStatus.status !== 'unhealthy',
    data: healthStatus,
  });
});

/**
 * @swagger
 * /health/readiness:
 *   get:
 *     summary: Readiness probe
 *     description: Kubernetes readiness probe to determine if the application is ready to receive traffic
 *     tags: [Health]
 *     responses:
 *       200:
 *         description: Application is ready
 *       503:
 *         description: Application is not ready
 */
export const readinessProbe = asyncHandler(async (_req: Request, res: Response) => {
  try {
    // Check critical dependencies
    await prisma.$queryRaw`SELECT 1`;

    res.status(200).json({
      success: true,
      data: {
        status: 'ready',
        timestamp: new Date().toISOString(),
      },
    });
  } catch (error) {
    logger.error('Readiness check failed:', error);
    res.status(503).json({
      success: false,
      error: {
        code: 'NOT_READY',
        message: 'Application is not ready to serve traffic',
      },
    });
  }
});

/**
 * @swagger
 * /health/liveness:
 *   get:
 *     summary: Liveness probe
 *     description: Kubernetes liveness probe to determine if the application is alive
 *     tags: [Health]
 *     responses:
 *       200:
 *         description: Application is alive
 */
export const livenessProbe = asyncHandler(async (_req: Request, res: Response) => {
  res.status(200).json({
    success: true,
    data: {
      status: 'alive',
      timestamp: new Date().toISOString(),
      uptime: Math.floor(process.uptime()),
    },
  });
});

