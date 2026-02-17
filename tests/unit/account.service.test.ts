import { AccountService } from '../../src/services/account.service';
import { TestFactory } from '../factories';
import { prisma } from '../setup';

describe('AccountService', () => {
    let accountService: AccountService;
    let user: any;

    beforeAll(async () => {
        accountService = new AccountService();
        user = await TestFactory.createUser();
    });

    afterAll(async () => {
        await prisma.linkedAccount.deleteMany();
        await prisma.user.deleteMany();
    });

    describe('getLinkedAccounts', () => {
        it('should return empty array when user has no linked accounts', async () => {
            const accounts = await accountService.getLinkedAccounts(user.id);
            expect(accounts).toEqual([]);
        });

        it('should return linked accounts for user', async () => {
            // Create a linked account
            const linkedAccount = await prisma.linkedAccount.create({
                data: {
                    userId: user.id,
                    provider: 'google',
                    providerId: 'google_123',
                    email: user.email,
                    displayName: 'Test User',
                },
            });

            const accounts = await accountService.getLinkedAccounts(user.id);
            expect(accounts).toHaveLength(1);
            expect(accounts[0].id).toBe(linkedAccount.id);
        });
    });

    describe('unlinkAccount', () => {
        it('should unlink an account successfully', async () => {
            // Create user with password and multiple linked accounts
            const testUser = await TestFactory.createUser();
            await prisma.securitySettings.create({
                data: {
                    userId: testUser.id,
                    hasPassword: true,
                },
            });

            const linkedAccount = await prisma.linkedAccount.create({
                data: {
                    userId: testUser.id,
                    provider: 'google',
                    providerId: 'google_456',
                    email: testUser.email,
                },
            });

            const result = await accountService.unlinkAccount(linkedAccount.id, testUser.id);
            expect(result.success).toBe(true);

            const accounts = await accountService.getLinkedAccounts(testUser.id);
            expect(accounts).toHaveLength(0);
        });

        it('should throw error when trying to unlink last auth method without password', async () => {
            const testUser = await TestFactory.createUser();
            await prisma.securitySettings.create({
                data: {
                    userId: testUser.id,
                    hasPassword: false,
                },
            });

            const linkedAccount = await prisma.linkedAccount.create({
                data: {
                    userId: testUser.id,
                    provider: 'google',
                    providerId: 'google_789',
                    email: testUser.email,
                },
            });

            await expect(
                accountService.unlinkAccount(linkedAccount.id, testUser.id)
            ).rejects.toThrow('Cannot unlink account');
        });
    });

    describe('getOAuthAnalytics', () => {
        it('should return OAuth analytics', async () => {
            // Create some OAuth analytics
            await prisma.oAuthAnalytics.createMany({
                data: [
                    {
                        provider: 'google',
                        action: 'login',
                        success: true,
                        userId: user.id,
                    },
                    {
                        provider: 'google',
                        action: 'register',
                        success: true,
                    },
                ],
            });

            const analytics = await accountService.getOAuthAnalytics();
            expect(analytics.total).toBeGreaterThan(0);
            expect(analytics.byProvider).toBeDefined();
            expect(analytics.byAction).toBeDefined();
        });

        it('should filter analytics by provider', async () => {
            const analytics = await accountService.getOAuthAnalytics({ provider: 'google' });
            expect(analytics.byProvider.google).toBeGreaterThan(0);
        });
    });
});

