import Redis from 'ioredis';
import logger from './logger';
import config from './index';

// Redis Client singleton
class RedisClient {
  private static instance: Redis;

  private constructor() {}

  public static getInstance(): Redis {
    if (!RedisClient.instance) {
      const redisConfig: {
        host: string;
        port: number;
        password?: string;
        retryStrategy: (times: number) => number;
        maxRetriesPerRequest: number;
        enableReadyCheck: boolean;
        lazyConnect: boolean;
      } = {
        host: process.env.REDIS_HOST || 'localhost',
        port: parseInt(process.env.REDIS_PORT || '6379', 10),
        retryStrategy: (times: number) => {
          const delay = Math.min(times * 50, 2000);
          return delay;
        },
        maxRetriesPerRequest: 3,
        enableReadyCheck: true,
        lazyConnect: false,
      };

      // Add password if provided
      if (config.redis.password) {
        redisConfig.password = config.redis.password;
      }

      // Parse URL if provided (takes precedence)
      if (config.redis.url && config.redis.url !== 'redis://localhost:6379') {
        RedisClient.instance = new Redis(config.redis.url, redisConfig);
      } else {
        RedisClient.instance = new Redis(redisConfig);
      }

      // Event handlers
      RedisClient.instance.on('connect', () => {
        logger.info('Redis connection established');
      });

      RedisClient.instance.on('ready', () => {
        logger.info('Redis client ready');
      });

      RedisClient.instance.on('error', (error) => {
        logger.error('Redis connection error:', error);
      });

      RedisClient.instance.on('close', () => {
        logger.warn('Redis connection closed');
      });

      RedisClient.instance.on('reconnecting', () => {
        logger.info('Redis reconnecting...');
      });
    }

    return RedisClient.instance;
  }

  public static async disconnect(): Promise<void> {
    if (RedisClient.instance) {
      await RedisClient.instance.quit();
      logger.info('Redis connection closed');
    }
  }

  /**
   * Test Redis connection
   */
  public static async testConnection(): Promise<boolean> {
    try {
      const redis = RedisClient.getInstance();
      await redis.ping();
      return true;
    } catch (error) {
      logger.error('Redis connection test failed:', error);
      return false;
    }
  }
}

export const redis = RedisClient.getInstance();
export default RedisClient;
