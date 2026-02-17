import { PrismaClient } from '@prisma/client';
import logger from './logger';

// Prisma Client singleton
class DatabaseClient {
  private static instance: PrismaClient;

  private constructor() {}

  public static getInstance(): PrismaClient {
    if (!DatabaseClient.instance) {
      DatabaseClient.instance = new PrismaClient({
        log: [
          { level: 'query', emit: 'event' },
          { level: 'error', emit: 'event' },
          { level: 'warn', emit: 'event' },
        ],
      });

      // Log queries in development
      if (process.env.NODE_ENV === 'development') {
        DatabaseClient.instance.$on('query' as never, (e: any) => {
          logger.debug('Query:', { query: e.query, duration: `${e.duration}ms` });
        });
      }

      // Log errors
      DatabaseClient.instance.$on('error' as never, (e: any) => {
        logger.error('Database error:', e);
      });

      // Log warnings
      DatabaseClient.instance.$on('warn' as never, (e: any) => {
        logger.warn('Database warning:', e);
      });

      logger.info('Database connection established');
    }

    return DatabaseClient.instance;
  }

  public static async disconnect(): Promise<void> {
    if (DatabaseClient.instance) {
      await DatabaseClient.instance.$disconnect();
      logger.info('Database connection closed');
    }
  }
}

export const prisma = DatabaseClient.getInstance();
export default DatabaseClient;
