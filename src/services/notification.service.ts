import sgMail from '@sendgrid/mail';
import twilio from 'twilio';
import config from '../config';
import { prisma } from '../config/database';
import logger from '../config/logger';
import { createQueue, EmailJobData, QueueName, SMSJobData } from '../config/queue';
import { NotFoundError } from '../middleware/errorHandler';

// Initialize SendGrid
if (config.email.apiKey) {
  sgMail.setApiKey(config.email.apiKey);
}

// Initialize Twilio (only if valid credentials are provided)
let twilioClient: twilio.Twilio | null = null;
if (
  config.sms.accountSid &&
  config.sms.authToken &&
  config.sms.accountSid.startsWith('AC')
) {
  try {
    twilioClient = twilio(config.sms.accountSid, config.sms.authToken);
  } catch (error) {
    logger.warn('Failed to initialize Twilio client', { error });
  }
}

export type NotificationType = 'policy' | 'claim' | 'payment' | 'marketing' | 'system';

export interface SendEmailInput {
  to: string;
  subject: string;
  html?: string;
  text?: string;
  template?: string;
  templateData?: Record<string, unknown>;
}

export interface SendSMSInput {
  to: string;
  message: string;
}

export interface SendNotificationInput {
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  emailSubject?: string;
  emailHtml?: string;
  smsMessage?: string;
  data?: Record<string, unknown>;
}

export class NotificationService {
  /**
   * Get user notification preferences
   */
  private async getUserPreferences(userId: string) {
    let preferences = await prisma.notificationPreference.findUnique({
      where: { userId },
    });

    // Create default preferences if they don't exist
    if (!preferences) {
      preferences = await prisma.notificationPreference.create({
        data: {
          userId,
          emailEnabled: true,
          emailPolicyUpdates: true,
          emailClaimUpdates: true,
          emailPaymentUpdates: true,
          emailMarketing: false,
          smsEnabled: true,
          smsPolicyUpdates: true,
          smsClaimUpdates: true,
          smsPaymentUpdates: true,
          smsMarketing: false,
          pushEnabled: false,
          pushPolicyUpdates: true,
          pushClaimUpdates: true,
          pushPaymentUpdates: true,
        },
      });
    }

    return preferences;
  }

  /**
   * Send email notification
   */
  async sendEmail(input: SendEmailInput, useQueue: boolean = true): Promise<{ success: boolean; messageId?: string }> {
    if (!config.email.apiKey) {
      logger.warn('SendGrid API key not configured. Email not sent.', { to: input.to });
      return { success: false };
    }

    if (useQueue) {
      // Queue email for async processing
      const emailQueue = createQueue(QueueName.EMAIL);
      await emailQueue.add('send-email', {
        to: input.to,
        subject: input.subject,
        html: input.html,
        text: input.text,
        template: input.template,
        templateData: input.templateData,
      } as EmailJobData);

      logger.info('Email queued for sending', { to: input.to, subject: input.subject });
      return { success: true };
    }

    // Send email immediately
    try {
      // Ensure we have content - SendGrid requires at least html, text, or content
      const htmlContent = input.html || input.text || '';
      const textContent = input.text || '';

      const msg = {
        to: input.to,
        from: {
          email: config.email.fromEmail,
          name: config.email.fromName,
        },
        subject: input.subject,
        html: htmlContent,
        text: textContent,
      };

      const [response] = await sgMail.send(msg);

      logger.info('Email sent successfully', {
        to: input.to,
        subject: input.subject,
        messageId: response.headers['x-message-id'],
      });

      return {
        success: true,
        messageId: response.headers['x-message-id'] as string,
      };
    } catch (error) {
      logger.error('Failed to send email', { error, to: input.to, subject: input.subject });
      throw error;
    }
  }

  /**
   * Send SMS notification
   */
  async sendSMS(input: SendSMSInput, useQueue: boolean = true): Promise<{ success: boolean; messageId?: string }> {
    if (!twilioClient) {
      logger.warn('Twilio not configured. SMS not sent.', { to: input.to });
      return { success: false };
    }

    if (useQueue) {
      // Queue SMS for async processing
      const smsQueue = createQueue(QueueName.SMS);
      await smsQueue.add('send-sms', {
        to: input.to,
        message: input.message,
      } as SMSJobData);

      logger.info('SMS queued for sending', { to: input.to });
      return { success: true };
    }

    // Send SMS immediately
    try {
      const message = await twilioClient.messages.create({
        body: input.message,
        from: config.sms.phoneNumber,
        to: input.to,
      });

      logger.info('SMS sent successfully', {
        to: input.to,
        messageId: message.sid,
      });

      return {
        success: true,
        messageId: message.sid,
      };
    } catch (error) {
      logger.error('Failed to send SMS', { error, to: input.to });
      throw error;
    }
  }

  /**
   * Send notification (email, SMS, or both) based on user preferences
   */
  async sendNotification(input: SendNotificationInput): Promise<{
    emailSent: boolean;
    smsSent: boolean;
  }> {
    const user = await prisma.user.findUnique({
      where: { id: input.userId },
      select: { email: true, phoneNumber: true },
    });

    if (!user) {
      throw new NotFoundError('User not found');
    }

    const preferences = await this.getUserPreferences(input.userId);

    let emailSent = false;
    let smsSent = false;

    // Determine which notification channels to use based on type
    const shouldSendEmail =
      preferences.emailEnabled &&
      (input.type === 'policy' ? preferences.emailPolicyUpdates : true) &&
      (input.type === 'claim' ? preferences.emailClaimUpdates : true) &&
      (input.type === 'payment' ? preferences.emailPaymentUpdates : true) &&
      (input.type === 'marketing' ? preferences.emailMarketing : true);

    const shouldSendSMS =
      preferences.smsEnabled &&
      (input.type === 'policy' ? preferences.smsPolicyUpdates : true) &&
      (input.type === 'claim' ? preferences.smsClaimUpdates : true) &&
      (input.type === 'payment' ? preferences.smsPaymentUpdates : true) &&
      (input.type === 'marketing' ? preferences.smsMarketing : true);

    // Send email if enabled and user has email
    if (shouldSendEmail && user.email) {
      try {
        const emailSubject = input.emailSubject || input.title;
        const emailHtml = input.emailHtml || this.generateEmailTemplate(input.title, input.message, input.data);
        await this.sendEmail({
          to: user.email,
          subject: emailSubject,
          html: emailHtml,
          text: input.message,
        });
        emailSent = true;
      } catch (error) {
        logger.error('Failed to send notification email', { error, userId: input.userId });
      }
    }

    // Send SMS if enabled and user has phone number
    if (shouldSendSMS && user.phoneNumber) {
      try {
        const smsMessage = input.smsMessage || input.message;
        await this.sendSMS({
          to: user.phoneNumber,
          message: smsMessage,
        });
        smsSent = true;
      } catch (error) {
        logger.error('Failed to send notification SMS', { error, userId: input.userId });
      }
    }

    logger.info('Notification sent', {
      userId: input.userId,
      type: input.type,
      emailSent,
      smsSent,
    });

    return { emailSent, smsSent };
  }

  /**
   * Generate simple email template
   */
  private generateEmailTemplate(title: string, message: string, data?: Record<string, unknown>): string {
    return `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <title>${title}</title>
        </head>
        <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
          <div style="background-color: #f4f4f4; padding: 20px; border-radius: 5px; margin-bottom: 20px;">
            <h1 style="color: #2c3e50; margin: 0;">${config.email.fromName}</h1>
          </div>
          <div style="background-color: #fff; padding: 20px; border-radius: 5px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
            <h2 style="color: #2c3e50; margin-top: 0;">${title}</h2>
            <p>${message}</p>
            ${data ? this.formatEmailData(data) : ''}
          </div>
          <div style="margin-top: 20px; padding: 20px; text-align: center; color: #666; font-size: 12px;">
            <p>This is an automated message from ${config.email.fromName}.</p>
            <p>Please do not reply to this email.</p>
          </div>
        </body>
      </html>
    `;
  }

  /**
   * Format additional data for email template
   */
  private formatEmailData(data: Record<string, unknown>): string {
    let html = '<div style="margin-top: 20px; padding: 15px; background-color: #f9f9f9; border-radius: 5px;">';
    html += '<h3 style="margin-top: 0; color: #2c3e50;">Details:</h3>';
    html += '<ul style="list-style: none; padding: 0;">';

    for (const [key, value] of Object.entries(data)) {
      const formattedKey = key
        .replace(/([A-Z])/g, ' $1')
        .replace(/^./, (str) => str.toUpperCase())
        .trim();
      html += `<li style="margin-bottom: 10px;"><strong>${formattedKey}:</strong> ${String(value)}</li>`;
    }

    html += '</ul></div>';
    return html;
  }

  /**
   * Update notification preferences
   */
  async updatePreferences(
    userId: string,
    preferences: {
      emailEnabled?: boolean;
      emailPolicyUpdates?: boolean;
      emailClaimUpdates?: boolean;
      emailPaymentUpdates?: boolean;
      emailMarketing?: boolean;
      smsEnabled?: boolean;
      smsPolicyUpdates?: boolean;
      smsClaimUpdates?: boolean;
      smsPaymentUpdates?: boolean;
      smsMarketing?: boolean;
      pushEnabled?: boolean;
      pushPolicyUpdates?: boolean;
      pushClaimUpdates?: boolean;
      pushPaymentUpdates?: boolean;
    }
  ) {
    const existing = await prisma.notificationPreference.findUnique({
      where: { userId },
    });

    if (existing) {
      return await prisma.notificationPreference.update({
        where: { userId },
        data: preferences,
      });
    } else {
      return await prisma.notificationPreference.create({
        data: {
          userId,
          ...preferences,
        },
      });
    }
  }

  /**
   * Get notification preferences
   */
  async getPreferences(userId: string) {
    let preferences = await prisma.notificationPreference.findUnique({
      where: { userId },
    });

    if (!preferences) {
      // Create default preferences
      preferences = await prisma.notificationPreference.create({
        data: {
          userId,
          emailEnabled: true,
          emailPolicyUpdates: true,
          emailClaimUpdates: true,
          emailPaymentUpdates: true,
          emailMarketing: false,
          smsEnabled: true,
          smsPolicyUpdates: true,
          smsClaimUpdates: true,
          smsPaymentUpdates: true,
          smsMarketing: false,
          pushEnabled: false,
          pushPolicyUpdates: true,
          pushClaimUpdates: true,
          pushPaymentUpdates: true,
        },
      });
    }

    return preferences;
  }

  /**
   * Send policy-related notifications
   */
  async notifyPolicyUpdate(
    userId: string,
    action: 'created' | 'activated' | 'renewed' | 'cancelled' | 'expired',
    policyNumber: string,
    additionalData?: Record<string, unknown>
  ) {
    const messages: Record<string, { title: string; message: string }> = {
      created: {
        title: 'Policy Created',
        message: `Your policy ${policyNumber} has been created successfully.`,
      },
      activated: {
        title: 'Policy Activated',
        message: `Your policy ${policyNumber} has been activated and is now in effect.`,
      },
      renewed: {
        title: 'Policy Renewed',
        message: `Your policy ${policyNumber} has been renewed successfully.`,
      },
      cancelled: {
        title: 'Policy Cancelled',
        message: `Your policy ${policyNumber} has been cancelled.`,
      },
      expired: {
        title: 'Policy Expired',
        message: `Your policy ${policyNumber} has expired. Please renew to continue coverage.`,
      },
    };

    const notification = messages[action] || messages.created;

    return await this.sendNotification({
      userId,
      type: 'policy',
      title: notification.title,
      message: notification.message,
      data: {
        policyNumber,
        action,
        ...additionalData,
      },
    });
  }

  /**
   * Send claim-related notifications
   */
  async notifyClaimUpdate(
    userId: string,
    action: 'submitted' | 'under_review' | 'approved' | 'rejected' | 'paid',
    claimNumber: string,
    additionalData?: Record<string, unknown>
  ) {
    const messages: Record<string, { title: string; message: string }> = {
      submitted: {
        title: 'Claim Submitted',
        message: `Your claim ${claimNumber} has been submitted and is being reviewed.`,
      },
      under_review: {
        title: 'Claim Under Review',
        message: `Your claim ${claimNumber} is currently under review.`,
      },
      approved: {
        title: 'Claim Approved',
        message: `Your claim ${claimNumber} has been approved. Payment will be processed shortly.`,
      },
      rejected: {
        title: 'Claim Rejected',
        message: `Your claim ${claimNumber} has been rejected. Please check your account for details.`,
      },
      paid: {
        title: 'Claim Paid',
        message: `Payment for your claim ${claimNumber} has been processed.`,
      },
    };

    const notification = messages[action] || messages.submitted;

    return await this.sendNotification({
      userId,
      type: 'claim',
      title: notification.title,
      message: notification.message,
      data: {
        claimNumber,
        action,
        ...additionalData,
      },
    });
  }

  /**
   * Send payment-related notifications
   */
  async notifyPaymentUpdate(
    userId: string,
    action: 'completed' | 'failed' | 'refunded',
    amount: number,
    currency: string,
    additionalData?: Record<string, unknown>
  ) {
    const messages: Record<string, { title: string; message: string }> = {
      completed: {
        title: 'Payment Completed',
        message: `Your payment of ${currency} ${amount} has been completed successfully.`,
      },
      failed: {
        title: 'Payment Failed',
        message: `Your payment of ${currency} ${amount} has failed. Please try again.`,
      },
      refunded: {
        title: 'Payment Refunded',
        message: `A refund of ${currency} ${amount} has been processed.`,
      },
    };

    const notification = messages[action] || messages.completed;

    return await this.sendNotification({
      userId,
      type: 'payment',
      title: notification.title,
      message: notification.message,
      data: {
        amount,
        currency,
        action,
        ...additionalData,
      },
    });
  }
}

