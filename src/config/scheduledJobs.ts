import cron from 'node-cron';
import { prisma } from './database';
import logger from './logger';
import { addJob, QueueName } from './queue';
import { PolicyStatus, ClaimStatus, QuoteStatus } from '@prisma/client';

/**
 * Scheduled Jobs Configuration
 * All jobs run in UTC timezone
 */

/**
 * Check for expired policies and update their status
 * Runs daily at 2 AM UTC
 */
export const policyExpiryCheckJob = cron.schedule(
  '0 2 * * *', // 2 AM UTC daily
  async () => {
    logger.info('Starting policy expiry check job');
    try {
      const expiredPolicies = await prisma.policy.updateMany({
        where: {
          status: PolicyStatus.ACTIVE,
          endDate: {
            lt: new Date(),
          },
        },
        data: {
          status: PolicyStatus.EXPIRED,
        },
      });

      logger.info(`Policy expiry check completed: ${expiredPolicies.count} policies expired`);
    } catch (error) {
      logger.error('Policy expiry check job failed:', error);
    }
  },
  {
    scheduled: true,
    timezone: 'UTC',
  }
);

/**
 * Send renewal reminders for policies expiring soon
 * Runs daily at 9 AM UTC
 */
export const policyRenewalReminderJob = cron.schedule(
  '0 9 * * *', // 9 AM UTC daily
  async () => {
    logger.info('Starting policy renewal reminder job');
    try {
      const reminderDate = new Date();
      reminderDate.setDate(reminderDate.getDate() + 7); // 7 days before expiry

      const policiesToRenew = await prisma.policy.findMany({
        where: {
          status: PolicyStatus.ACTIVE,
          endDate: {
            gte: new Date(),
            lte: reminderDate,
          },
          autoRenew: false, // Only remind if not auto-renewing
        },
        include: {
          user: {
            select: {
              id: true,
              email: true,
              phoneNumber: true,
            },
          },
        },
      });

      for (const policy of policiesToRenew) {
        // Add notification job to queue
        await addJob(QueueName.NOTIFICATION, 'policy-renewal-reminder', {
          userId: policy.userId,
          type: 'email',
          title: 'Policy Renewal Reminder',
          message: `Your policy ${policy.policyNumber} expires on ${policy.endDate.toLocaleDateString()}. Please renew to continue coverage.`,
          data: {
            policyId: policy.id,
            policyNumber: policy.policyNumber,
            expiryDate: policy.endDate,
          },
        });

        logger.debug(`Renewal reminder queued for policy ${policy.policyNumber}`);
      }

      logger.info(`Policy renewal reminder job completed: ${policiesToRenew.length} reminders queued`);
    } catch (error) {
      logger.error('Policy renewal reminder job failed:', error);
    }
  },
  {
    scheduled: true,
    timezone: 'UTC',
  }
);

/**
 * Auto-renew policies with autoRenew enabled
 * Runs daily at 3 AM UTC
 */
export const autoRenewalJob = cron.schedule(
  '0 3 * * *', // 3 AM UTC daily
  async () => {
    logger.info('Starting auto-renewal job');
    try {
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      const policiesToRenew = await prisma.policy.findMany({
        where: {
          status: PolicyStatus.ACTIVE,
          autoRenew: true,
          endDate: {
            lte: today,
          },
        },
        include: {
          user: {
            select: {
              id: true,
              email: true,
            },
          },
          product: true,
        },
      });

      for (const policy of policiesToRenew) {
        // Add renewal job to queue
        await addJob(QueueName.POLICY_RENEWAL, 'auto-renew-policy', {
          policyId: policy.id,
          userId: policy.userId,
          renewalDate: new Date(),
        });

        logger.debug(`Auto-renewal queued for policy ${policy.policyNumber}`);
      }

      logger.info(`Auto-renewal job completed: ${policiesToRenew.length} renewals queued`);
    } catch (error) {
      logger.error('Auto-renewal job failed:', error);
    }
  },
  {
    scheduled: true,
    timezone: 'UTC',
  }
);

/**
 * Assess pending claims that need review
 * Runs every 6 hours
 */
export const claimAssessmentJob = cron.schedule(
  '0 */6 * * *', // Every 6 hours
  async () => {
    logger.info('Starting claim assessment job');
    try {
      const pendingClaims = await prisma.claim.findMany({
        where: {
          status: ClaimStatus.SUBMITTED,
          submittedAt: {
            lte: new Date(Date.now() - 24 * 60 * 60 * 1000), // Submitted more than 24 hours ago
          },
        },
        include: {
          policy: {
            include: {
              product: true,
            },
          },
        },
      });

      for (const claim of pendingClaims) {
        // Add claim assessment job to queue
        await addJob(QueueName.CLAIM_ASSESSMENT, 'assess-claim', {
          claimId: claim.id,
          policyId: claim.policyId,
          userId: claim.userId,
        });

        logger.debug(`Claim assessment queued for claim ${claim.claimNumber}`);
      }

      logger.info(`Claim assessment job completed: ${pendingClaims.length} claims queued for assessment`);
    } catch (error) {
      logger.error('Claim assessment job failed:', error);
    }
  },
  {
    scheduled: true,
    timezone: 'UTC',
  }
);

/**
 * Clean up expired quotes
 * Runs daily at 1 AM UTC
 */
export const expiredQuotesCleanupJob = cron.schedule(
  '0 1 * * *', // 1 AM UTC daily
  async () => {
    logger.info('Starting expired quotes cleanup job');
    try {
      const deletedQuotes = await prisma.quote.deleteMany({
        where: {
          expiresAt: {
            lt: new Date(),
          },
          status: {
            in: [QuoteStatus.PENDING, QuoteStatus.REJECTED],
          },
        },
      });

      logger.info(`Expired quotes cleanup completed: ${deletedQuotes.count} quotes deleted`);
    } catch (error) {
      logger.error('Expired quotes cleanup job failed:', error);
    }
  },
  {
    scheduled: true,
    timezone: 'UTC',
  }
);

/**
 * Generate daily reports
 * Runs daily at 6 AM UTC
 */
export const dailyReportJob = cron.schedule(
  '0 6 * * *', // 6 AM UTC daily
  async () => {
    logger.info('Starting daily report generation job');
    try {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      yesterday.setHours(0, 0, 0, 0);

      const today = new Date();
      today.setHours(0, 0, 0, 0);

      // Get statistics
      const [
        newPolicies,
        newClaims,
        newPayments,
        activePolicies,
        pendingClaims,
        totalRevenue,
      ] = await Promise.all([
        prisma.policy.count({
          where: {
            createdAt: {
              gte: yesterday,
              lt: today,
            },
          },
        }),
        prisma.claim.count({
          where: {
            createdAt: {
              gte: yesterday,
              lt: today,
            },
          },
        }),
        prisma.payment.count({
          where: {
            createdAt: {
              gte: yesterday,
              lt: today,
            },
            status: 'COMPLETED',
          },
        }),
        prisma.policy.count({
          where: {
            status: PolicyStatus.ACTIVE,
          },
        }),
        prisma.claim.count({
          where: {
            status: ClaimStatus.SUBMITTED,
          },
        }),
        prisma.payment.aggregate({
          where: {
            createdAt: {
              gte: yesterday,
              lt: today,
            },
            status: 'COMPLETED',
          },
          _sum: {
            amount: true,
          },
        }),
      ]);

      const report = {
        date: yesterday.toISOString().split('T')[0],
        newPolicies,
        newClaims,
        newPayments,
        activePolicies,
        pendingClaims,
        totalRevenue: totalRevenue._sum.amount || 0,
      };

      logger.info('Daily report generated:', report);

      // In production, send report to administrators via email
      // await addJob(QueueName.EMAIL, 'daily-report', {
      //   to: 'admin@insurance.com',
      //   subject: `Daily Report - ${report.date}`,
      //   template: 'daily-report',
      //   templateData: report,
      // });
    } catch (error) {
      logger.error('Daily report job failed:', error);
    }
  },
  {
    scheduled: true,
    timezone: 'UTC',
  }
);

/**
 * Initialize all scheduled jobs
 */
export const initializeScheduledJobs = () => {
  logger.info('Initializing scheduled jobs...');

  // Jobs are automatically started when created with scheduled: true
  // They are already running, just log
  logger.info('All scheduled jobs initialized and started');
};

/**
 * Stop all scheduled jobs
 */
export const stopScheduledJobs = () => {
  logger.info('Stopping scheduled jobs...');

  policyExpiryCheckJob.stop();
  policyRenewalReminderJob.stop();
  autoRenewalJob.stop();
  claimAssessmentJob.stop();
  expiredQuotesCleanupJob.stop();
  dailyReportJob.stop();

  logger.info('All scheduled jobs stopped');
};

export default {
  initializeScheduledJobs,
  stopScheduledJobs,
};

