import * as admin from 'firebase-admin';
import { pushService } from '../../src/services/push.service';
import { TestFactory } from '../factories';
import { prisma } from '../setup';

// Mock Firebase Admin
jest.mock('firebase-admin', () => ({
    credential: {
        cert: jest.fn(),
    },
    initializeApp: jest.fn(),
    messaging: jest.fn().mockReturnValue({
        send: jest.fn(),
    }),
}));

describe('PushService', () => {
    let mockMessaging: any;

    beforeAll(() => {
        // Setup mock return values
        mockMessaging = {
            send: jest.fn(),
        };
        (admin.messaging as unknown as jest.Mock).mockReturnValue(mockMessaging);

        // Force initialization (hacky access to private method if needed, 
        // or rely on constructor running on import)
        // Since it's a singleton, it runs on import. 
        // We can re-trigger init by calling private method via casting if needed,
        // but let's assume valid env vars or mocked env vars for now.
        process.env.FIREBASE_PROJECT_ID = 'test-project';
        process.env.FIREBASE_PRIVATE_KEY = 'test-key';
        process.env.FIREBASE_CLIENT_EMAIL = 'test-email';

        (pushService as any).initialize();
    });

    beforeEach(() => {
        jest.clearAllMocks();
        mockMessaging.send.mockReset();
    });

    afterAll(async () => {
        await prisma.deviceToken.deleteMany();
        await prisma.user.deleteMany();
    });

    describe('registerDeviceToken', () => {
        it('should register a new device token', async () => {
            const user = await TestFactory.createUser();
            const token = 'test-device-token';
            const platform = 'ios';

            await pushService.registerDeviceToken(user.id, token, platform);

            const storedToken = await prisma.deviceToken.findUnique({
                where: { token },
            });

            expect(storedToken).toBeDefined();
            expect(storedToken?.userId).toBe(user.id);
            expect(storedToken?.platform).toBe(platform);
        });

        it('should update existing token if user changes', async () => {
            const user1 = await TestFactory.createUser();
            const user2 = await TestFactory.createUser();
            const token = 'shared-device-token';

            await pushService.registerDeviceToken(user1.id, token, 'android');
            await pushService.registerDeviceToken(user2.id, token, 'android');

            const storedToken = await prisma.deviceToken.findUnique({
                where: { token },
            });

            expect(storedToken?.userId).toBe(user2.id);
        });
    });

    describe('sendToDevice', () => {
        it('should send notification via firebase', async () => {
            mockMessaging.send.mockResolvedValue('projects/test/messages/msg-id');

            const result = await pushService.sendToDevice('valid-token', {
                title: 'Test',
                body: 'Body',
            });

            expect(result.success).toBe(true);
            expect(result.messageId).toBe('projects/test/messages/msg-id');
            expect(mockMessaging.send).toHaveBeenCalledWith(expect.objectContaining({
                token: 'valid-token',
                notification: {
                    title: 'Test',
                    body: 'Body',
                },
            }));
        });

        it('should handle invalid tokens by removing them', async () => {
            const token = 'invalid-token';
            // Create the token first
            const user = await TestFactory.createUser();
            await prisma.deviceToken.create({
                data: {
                    token,
                    userId: user.id,
                    platform: 'ios',
                },
            });

            // Mock error
            mockMessaging.send.mockRejectedValue({
                code: 'messaging/invalid-registration-token',
            });

            const result = await pushService.sendToDevice(token, {
                title: 'Test',
                body: 'Body',
            });

            expect(result.success).toBe(false);

            // Verify token was deleted
            const storedToken = await prisma.deviceToken.findUnique({
                where: { token },
            });
            expect(storedToken).toBeNull();
        });
    });

    describe('sendToUser', () => {
        it('should send notifications to all user devices', async () => {
            const user = await TestFactory.createUser();
            const token1 = 'token-1';
            const token2 = 'token-2';

            await prisma.deviceToken.createMany({
                data: [
                    { token: token1, userId: user.id, platform: 'ios' },
                    { token: token2, userId: user.id, platform: 'android' },
                ],
            });

            mockMessaging.send.mockResolvedValue('msg-id');

            const result = await pushService.sendToUser(user.id, {
                title: 'Hello',
                body: 'World',
            });

            expect(result.sentCount).toBe(2);
            expect(mockMessaging.send).toHaveBeenCalledTimes(2);
        });
    });
});
