import { Queue, Worker, QueueEvents } from 'bullmq';
import logger from './logger';
import config from './index';

// Queue names
export enum QueueName {
  EMAIL = 'email',
  SMS = 'sms',
  NOTIFICATION = 'notification',
  DOCUMENT_PROCESSING = 'document-processing',
  CLAIM_ASSESSMENT = 'claim-assessment',
  POLICY_RENEWAL = 'policy-renewal',
}

// Job data interfaces
export interface EmailJobData {
  to: string;
  subject: string;
  html?: string;
  text?: string;
  template?: string;
  templateData?: Record<string, unknown>;
}

export interface SMSJobData {
  to: string;
  message: string;
}

export interface NotificationJobData {
  userId: string;
  type: 'email' | 'sms' | 'push';
  title: string;
  message: string;
  data?: Record<string, unknown>;
}

export interface DocumentProcessingJobData {
  documentId: string;
  userId: string;
  documentType: string;
  fileUrl: string;
}

export interface ClaimAssessmentJobData {
  claimId: string;
  policyId: string;
  userId: string;
}

export interface PolicyRenewalJobData {
  policyId: string;
  userId: string;
  renewalDate: Date;
}

// Queue instances
const queues: Map<QueueName, Queue> = new Map();
const workers: Map<QueueName, Worker> = new Map();
const queueEvents: Map<QueueName, QueueEvents> = new Map();

/**
 * Initialize a queue
 */
export const createQueue = (name: QueueName): Queue => {
  if (queues.has(name)) {
    return queues.get(name)!;
  }

  const queue = new Queue(name, {
    connection: {
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379', 10),
      password: config.redis.password,
    },
    defaultJobOptions: {
      attempts: 3,
      backoff: {
        type: 'exponential',
        delay: 2000,
      },
      removeOnComplete: {
        age: 24 * 3600, // Keep completed jobs for 24 hours
        count: 1000, // Keep last 1000 completed jobs
      },
      removeOnFail: {
        age: 7 * 24 * 3600, // Keep failed jobs for 7 days
      },
    },
  });

  queues.set(name, queue);
  logger.info(`Queue created: ${name}`);

  // Set up queue events
  const events = new QueueEvents(name, {
    connection: {
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379', 10),
      password: config.redis.password,
    },
  });

  events.on('completed', ({ jobId }) => {
    logger.debug(`Job ${jobId} completed in queue ${name}`);
  });

  events.on('failed', ({ jobId, failedReason }) => {
    logger.error(`Job ${jobId} failed in queue ${name}:`, { failedReason });
  });

  events.on('stalled', ({ jobId }) => {
    logger.warn(`Job ${jobId} stalled in queue ${name}`);
  });

  queueEvents.set(name, events);

  return queue;
};

/**
 * Get or create a queue
 */
export const getQueue = (name: QueueName): Queue => {
  return queues.get(name) || createQueue(name);
};

/**
 * Initialize workers for all queues
 * Workers should be initialized in a separate process in production
 */
export const initializeWorkers = () => {
  // Email worker
  const emailWorker = new Worker<EmailJobData>(
    QueueName.EMAIL,
    async (job) => {
      logger.info(`Processing email job ${job.id}`, { data: job.data });
      try {
        // Import notification service dynamically to avoid circular dependencies
        const { NotificationService } = await import('../services/notification.service');
        const notificationService = new NotificationService();
        const result = await notificationService.sendEmail(job.data, false); // false = send immediately, not queue
        return result;
      } catch (error) {
        logger.error(`Email job ${job.id} failed:`, error);
        throw error;
      }
    },
    {
      connection: {
        host: process.env.REDIS_HOST || 'localhost',
        port: parseInt(process.env.REDIS_PORT || '6379', 10),
        password: config.redis.password,
      },
      concurrency: 5,
      limiter: {
        max: 100,
        duration: 60000, // 100 emails per minute
      },
    }
  );

  emailWorker.on('completed', (job) => {
    logger.info(`Email job ${job.id} completed`);
  });

  emailWorker.on('failed', (job, err) => {
    logger.error(`Email job ${job?.id} failed:`, err);
  });

  workers.set(QueueName.EMAIL, emailWorker);

  // SMS worker
  const smsWorker = new Worker<SMSJobData>(
    QueueName.SMS,
    async (job) => {
      logger.info(`Processing SMS job ${job.id}`, { data: job.data });
      try {
        // Import notification service dynamically to avoid circular dependencies
        const { NotificationService } = await import('../services/notification.service');
        const notificationService = new NotificationService();
        const result = await notificationService.sendSMS(job.data, false); // false = send immediately, not queue
        return result;
      } catch (error) {
        logger.error(`SMS job ${job.id} failed:`, error);
        throw error;
      }
    },
    {
      connection: {
        host: process.env.REDIS_HOST || 'localhost',
        port: parseInt(process.env.REDIS_PORT || '6379', 10),
        password: config.redis.password,
      },
      concurrency: 10,
      limiter: {
        max: 200,
        duration: 60000, // 200 SMS per minute
      },
    }
  );

  smsWorker.on('completed', (job) => {
    logger.info(`SMS job ${job.id} completed`);
  });

  smsWorker.on('failed', (job, err) => {
    logger.error(`SMS job ${job?.id} failed:`, err);
  });

  workers.set(QueueName.SMS, smsWorker);

  // Notification worker
  const notificationWorker = new Worker<NotificationJobData>(
    QueueName.NOTIFICATION,
    async (job) => {
      logger.info(`Processing notification job ${job.id}`, { data: job.data });
      try {
        // Import notification service dynamically to avoid circular dependencies
        const { NotificationService } = await import('../services/notification.service');
        const notificationService = new NotificationService();
        const result = await notificationService.sendNotification({
          userId: job.data.userId,
          type: job.data.type as 'policy' | 'claim' | 'payment' | 'marketing' | 'system',
          title: job.data.title,
          message: job.data.message,
          data: job.data.data,
        });
        return { success: true, ...result };
      } catch (error) {
        logger.error(`Notification job ${job.id} failed:`, error);
        throw error;
      }
    },
    {
      connection: {
        host: process.env.REDIS_HOST || 'localhost',
        port: parseInt(process.env.REDIS_PORT || '6379', 10),
        password: config.redis.password,
      },
      concurrency: 10,
    }
  );

  notificationWorker.on('completed', (job) => {
    logger.info(`Notification job ${job.id} completed`);
  });

  notificationWorker.on('failed', (job, err) => {
    logger.error(`Notification job ${job?.id} failed:`, err);
  });

  workers.set(QueueName.NOTIFICATION, notificationWorker);

  // Document processing worker
  const documentWorker = new Worker<DocumentProcessingJobData>(
    QueueName.DOCUMENT_PROCESSING,
    async (job) => {
      logger.info(`Processing document job ${job.id}`, { data: job.data });
      // Document processing logic will be implemented in document service
      return { success: true, processedDocumentId: `doc_${job.id}` };
    },
    {
      connection: {
        host: process.env.REDIS_HOST || 'localhost',
        port: parseInt(process.env.REDIS_PORT || '6379', 10),
        password: config.redis.password,
      },
      concurrency: 3,
    }
  );

  documentWorker.on('completed', (job) => {
    logger.info(`Document processing job ${job.id} completed`);
  });

  documentWorker.on('failed', (job, err) => {
    logger.error(`Document processing job ${job?.id} failed:`, err);
  });

  workers.set(QueueName.DOCUMENT_PROCESSING, documentWorker);

  // Claim assessment worker
  const claimWorker = new Worker<ClaimAssessmentJobData>(
    QueueName.CLAIM_ASSESSMENT,
    async (job) => {
      logger.info(`Processing claim assessment job ${job.id}`, { data: job.data });
      // Claim assessment logic will be implemented in claims service
      return { success: true, assessmentId: `claim_${job.id}` };
    },
    {
      connection: {
        host: process.env.REDIS_HOST || 'localhost',
        port: parseInt(process.env.REDIS_PORT || '6379', 10),
        password: config.redis.password,
      },
      concurrency: 2,
    }
  );

  claimWorker.on('completed', (job) => {
    logger.info(`Claim assessment job ${job.id} completed`);
  });

  claimWorker.on('failed', (job, err) => {
    logger.error(`Claim assessment job ${job?.id} failed:`, err);
  });

  workers.set(QueueName.CLAIM_ASSESSMENT, claimWorker);

  // Policy renewal worker
  const renewalWorker = new Worker<PolicyRenewalJobData>(
    QueueName.POLICY_RENEWAL,
    async (job) => {
      logger.info(`Processing policy renewal job ${job.id}`, { data: job.data });
      // Policy renewal logic will be implemented in policy service
      return { success: true, renewalId: `renewal_${job.id}` };
    },
    {
      connection: {
        host: process.env.REDIS_HOST || 'localhost',
        port: parseInt(process.env.REDIS_PORT || '6379', 10),
        password: config.redis.password,
      },
      concurrency: 5,
    }
  );

  renewalWorker.on('completed', (job) => {
    logger.info(`Policy renewal job ${job.id} completed`);
  });

  renewalWorker.on('failed', (job, err) => {
    logger.error(`Policy renewal job ${job?.id} failed:`, err);
  });

  workers.set(QueueName.POLICY_RENEWAL, renewalWorker);

  logger.info('All queue workers initialized');
};

/**
 * Close all queues and workers
 */
export const closeQueues = async (): Promise<void> => {
  // Close all workers
  for (const [name, worker] of workers.entries()) {
    await worker.close();
    logger.info(`Worker closed: ${name}`);
  }
  workers.clear();

  // Close all queue events
  for (const [name, events] of queueEvents.entries()) {
    await events.close();
    logger.info(`Queue events closed: ${name}`);
  }
  queueEvents.clear();

  // Close all queues
  for (const [name, queue] of queues.entries()) {
    await queue.close();
    logger.info(`Queue closed: ${name}`);
  }
  queues.clear();
};

/**
 * Add job to queue
 */
export const addJob = async <T>(
  queueName: QueueName,
  jobName: string,
  data: T,
  options?: {
    delay?: number;
    priority?: number;
    attempts?: number;
  }
) => {
  const queue = getQueue(queueName);
  const job = await queue.add(jobName, data, {
    ...options,
  });
  logger.debug(`Job added to queue ${queueName}:`, { jobId: job.id, jobName });
  return job;
};

export default {
  createQueue,
  getQueue,
  initializeWorkers,
  closeQueues,
  addJob,
  QueueName,
};
