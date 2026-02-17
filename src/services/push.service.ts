import * as admin from 'firebase-admin';
import { prisma } from '../config/database';
import logger from '../config/logger';

/**
 * Push Notification Service using Firebase Cloud Messaging
 * @see https://firebase.google.com/docs/cloud-messaging/server
 */
class PushNotificationService {
    private firebaseApp: admin.app.App | null = null;
    private messaging: admin.messaging.Messaging | null = null;

    constructor() {
        this.initialize();
    }

    /**
     * Initialize Firebase Admin SDK
     */
    private initialize(): void {
        const projectId = process.env.FIREBASE_PROJECT_ID;
        const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');
        const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;

        if (!projectId || !privateKey || !clientEmail) {
            logger.warn('Firebase credentials not configured. Push notifications will be disabled.');
            return;
        }

        try {
            this.firebaseApp = admin.initializeApp({
                credential: admin.credential.cert({
                    projectId,
                    privateKey,
                    clientEmail,
                }),
            });
            this.messaging = admin.messaging(this.firebaseApp);
            logger.info('Firebase Admin SDK initialized for push notifications');
        } catch (error) {
            logger.error('Failed to initialize Firebase Admin SDK', { error });
        }
    }

    /**
     * Check if push notifications are configured
     */
    isConfigured(): boolean {
        return this.messaging !== null;
    }

    /**
     * Register a device token for a user
     */
    async registerDeviceToken(
        userId: string,
        token: string,
        platform: 'ios' | 'android' | 'web'
    ): Promise<void> {
        try {
            // Check if token already exists
            const existing = await prisma.deviceToken.findUnique({
                where: { token },
            });

            if (existing) {
                // Update existing token with new userId if different
                if (existing.userId !== userId) {
                    await prisma.deviceToken.update({
                        where: { token },
                        data: { userId, platform },
                    });
                    logger.info('Device token reassigned', { userId, platform });
                }
            } else {
                // Create new token
                await prisma.deviceToken.create({
                    data: {
                        userId,
                        token,
                        platform,
                    },
                });
                logger.info('Device token registered', { userId, platform });
            }
        } catch (error) {
            logger.error('Failed to register device token', { error, userId });
            throw error;
        }
    }

    /**
     * Unregister a device token
     */
    async unregisterDeviceToken(token: string): Promise<void> {
        try {
            await prisma.deviceToken.delete({
                where: { token },
            });
            logger.info('Device token unregistered', { token: token.substring(0, 20) + '...' });
        } catch (error) {
            logger.error('Failed to unregister device token', { error });
            // Don't throw - token might already be deleted
        }
    }

    /**
     * Get all device tokens for a user
     */
    async getUserDeviceTokens(userId: string): Promise<string[]> {
        const tokens = await prisma.deviceToken.findMany({
            where: { userId },
            select: { token: true },
        });
        return tokens.map((t) => t.token);
    }

    /**
     * Send push notification to a single device
     */
    async sendToDevice(
        token: string,
        notification: {
            title: string;
            body: string;
            imageUrl?: string;
        },
        data?: Record<string, string>
    ): Promise<{ success: boolean; messageId?: string }> {
        if (!this.messaging) {
            logger.warn('Push notifications not configured. Notification not sent.');
            return { success: false };
        }

        try {
            const message: admin.messaging.Message = {
                token,
                notification: {
                    title: notification.title,
                    body: notification.body,
                    imageUrl: notification.imageUrl,
                },
                data,
                android: {
                    priority: 'high',
                    notification: {
                        sound: 'default',
                        clickAction: 'FLUTTER_NOTIFICATION_CLICK',
                    },
                },
                apns: {
                    payload: {
                        aps: {
                            sound: 'default',
                            badge: 1,
                        },
                    },
                },
            };

            const response = await this.messaging.send(message);
            logger.info('Push notification sent', { messageId: response });
            return { success: true, messageId: response };
        } catch (error: unknown) {
            const errorCode = (error as { code?: string })?.code;

            // Handle invalid tokens
            if (
                errorCode === 'messaging/invalid-registration-token' ||
                errorCode === 'messaging/registration-token-not-registered'
            ) {
                logger.warn('Invalid or unregistered token, removing', { token: token.substring(0, 20) + '...' });
                await this.unregisterDeviceToken(token);
            } else {
                logger.error('Failed to send push notification', { error });
            }
            return { success: false };
        }
    }

    /**
     * Send push notification to a user (all their devices)
     */
    async sendToUser(
        userId: string,
        notification: {
            title: string;
            body: string;
            imageUrl?: string;
        },
        data?: Record<string, string>
    ): Promise<{ success: boolean; sentCount: number; failedCount: number }> {
        const tokens = await this.getUserDeviceTokens(userId);

        if (tokens.length === 0) {
            logger.debug('No device tokens found for user', { userId });
            return { success: false, sentCount: 0, failedCount: 0 };
        }

        let sentCount = 0;
        let failedCount = 0;

        for (const token of tokens) {
            const result = await this.sendToDevice(token, notification, data);
            if (result.success) {
                sentCount++;
            } else {
                failedCount++;
            }
        }

        logger.info('Push notifications sent to user', { userId, sentCount, failedCount });
        return { success: sentCount > 0, sentCount, failedCount };
    }

    /**
     * Send push notification to multiple users
     */
    async sendToMultipleUsers(
        userIds: string[],
        notification: {
            title: string;
            body: string;
            imageUrl?: string;
        },
        data?: Record<string, string>
    ): Promise<{ totalSent: number; totalFailed: number }> {
        let totalSent = 0;
        let totalFailed = 0;

        for (const userId of userIds) {
            const result = await this.sendToUser(userId, notification, data);
            totalSent += result.sentCount;
            totalFailed += result.failedCount;
        }

        logger.info('Push notifications sent to multiple users', {
            userCount: userIds.length,
            totalSent,
            totalFailed,
        });

        return { totalSent, totalFailed };
    }
}

// Export singleton instance
export const pushService = new PushNotificationService();
export default pushService;
