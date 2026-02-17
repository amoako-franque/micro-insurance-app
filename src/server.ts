import app from './app';
import config from './config';
import logger from './config/logger';
import { prisma } from './config/database';
import RedisClient from './config/redis';
import { initializeWorkers, closeQueues } from './config/queue';
import { initializeScheduledJobs, stopScheduledJobs } from './config/scheduledJobs';

const PORT = config.port;
const SHUTDOWN_TIMEOUT = 10000; // 10 seconds

let server: ReturnType<typeof app.listen>;

// ============================================================================
// Graceful Shutdown Handler
// ============================================================================
const gracefulShutdown = async (signal: string): Promise<void> => {
  logger.info(`${signal} received. Starting graceful shutdown...`);

  // Set timeout to force shutdown if graceful shutdown takes too long
  const timeout = setTimeout(() => {
    logger.error('Graceful shutdown timeout exceeded. Forcing exit...');
    process.exit(1);
  }, SHUTDOWN_TIMEOUT);

  try {
    // Stop accepting new connections
    server.close(() => {
      logger.info('HTTP server closed');
    });

    // Close database connection
    await prisma.$disconnect();
    logger.info('Database connection closed');

    // Close Redis connection
    await RedisClient.disconnect();
    logger.info('Redis connection closed');

    // Stop scheduled jobs
    stopScheduledJobs();

    // Close queues and workers
    await closeQueues();
    logger.info('Queues and workers closed');

    clearTimeout(timeout);
    logger.info('Graceful shutdown completed');
    process.exit(0);
  } catch (error) {
    clearTimeout(timeout);
    logger.error('Error during graceful shutdown:', error);
    process.exit(1);
  }
};

const validateStartup = async (): Promise<boolean> => {
  logger.info('Validating startup dependencies...');

  try {
    await prisma.$queryRaw`SELECT 1`;
    logger.info('✅ Database connection validated');
  } catch (error) {
    logger.error('❌ Database connection validation failed:', error);
    return false;
  }

  const redisConnected = await RedisClient.testConnection();
  if (redisConnected) {
    logger.info('✅ Redis connection validated');
  } else {
    logger.warn('⚠️  Redis connection failed - sessions will use database fallback');
  }

  return true;
};

validateStartup()
  .then((isValid) => {
    if (!isValid) {
      logger.error('Startup validation failed. Exiting...');
      process.exit(1);
    }
  })
  .catch((error) => {
    logger.error('Startup validation error:', error);
    process.exit(1);
  });

if (process.env.NODE_ENV !== 'test') {
  try {
    initializeWorkers();
    logger.info('✅ Queue workers initialized');
  } catch (error) {
    logger.error('Failed to initialize queue workers:', error);
  }
}

// Initialize scheduled jobs
if (process.env.NODE_ENV !== 'test') {
  try {
    initializeScheduledJobs();
    logger.info('✅ Scheduled jobs initialized');
  } catch (error) {
    logger.error('Failed to initialize scheduled jobs:', error);
  }
}

// ============================================================================
// Start Server
// ============================================================================
server = app.listen(PORT, () => {
  logger.info('='.repeat(60));
  logger.info(`🚀 Server running on port ${PORT}`);
  logger.info(`📦 Environment: ${config.env}`);
  logger.info(`🌐 API Base URL: ${config.apiBaseUrl}/api/${config.apiVersion}`);
  logger.info(`❤️  Health Check: ${config.apiBaseUrl}/health`);
  if (config.env !== 'production') {
    logger.info(`📚 API Docs: ${config.apiBaseUrl}/api-docs`);
  }
  logger.info('='.repeat(60));
});

// ============================================================================
// Process Error Handlers
// ============================================================================

// Handle unhandled promise rejections
process.on('unhandledRejection', (reason: Error | any) => {
  logger.error('Unhandled Promise Rejection:', {
    reason: reason?.message || reason,
    stack: reason?.stack,
  });

  // In production, log but don't exit (let process manager handle it)
  if (config.env === 'production') {
    logger.error('Unhandled rejection in production - consider restarting the application');
  } else {
    // In development, exit to catch issues early
    process.exit(1);
  }
});

// Handle uncaught exceptions
process.on('uncaughtException', (error: Error) => {
  logger.error('Uncaught Exception:', {
    message: error.message,
    stack: error.stack,
  });
  // Exit immediately - uncaught exceptions are serious
  process.exit(1);
});

// Graceful shutdown handlers
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

export default server;
