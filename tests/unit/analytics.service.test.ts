import { AnalyticsService } from '../../src/services/analytics.service';
import { TestFactory } from '../factories';
import { prisma } from '../setup';

describe('AnalyticsService', () => {
    let analyticsService: AnalyticsService;
    let user: any;
    let product: any;
    let policy: any;

    beforeAll(async () => {
        analyticsService = new AnalyticsService();
        user = await TestFactory.createUser();
        product = await TestFactory.createProduct();
        policy = await TestFactory.createPolicy(user.id, product.id);
    });

    afterAll(async () => {
        await prisma.claim.deleteMany();
        await prisma.payment.deleteMany();
        await prisma.policy.deleteMany();
        await prisma.quote.deleteMany();
        await prisma.product.deleteMany();
        await prisma.user.deleteMany();
    });

    describe('getDashboardAnalytics', () => {
        it('should return dashboard analytics', async () => {
            const analytics = await analyticsService.getDashboardAnalytics();
            expect(analytics.users).toBeDefined();
            expect(analytics.policies).toBeDefined();
            expect(analytics.claims).toBeDefined();
            expect(analytics.payments).toBeDefined();
        });

        it('should filter by date range', async () => {
            const startDate = new Date('2020-01-01');
            const endDate = new Date();
            const analytics = await analyticsService.getDashboardAnalytics({
                startDate,
                endDate,
            });
            expect(analytics).toBeDefined();
        });
    });

    describe('getUserAnalytics', () => {
        it('should return user analytics', async () => {
            const analytics = await analyticsService.getUserAnalytics(user.id);
            expect(analytics.policies).toBeDefined();
            expect(analytics.claims).toBeDefined();
            expect(analytics.payments).toBeDefined();
        });

        it('should throw error for non-existent user', async () => {
            await expect(
                analyticsService.getUserAnalytics('non-existent-id')
            ).rejects.toThrow('User not found');
        });
    });

    describe('getAuditLogs', () => {
        it('should return audit logs', async () => {
            // Create an audit log
            await prisma.auditLog.create({
                data: {
                    userId: user.id,
                    action: 'TEST_ACTION',
                    entity: 'Test',
                    entityId: 'test-id',
                    ipAddress: '127.0.0.1',
                    userAgent: 'test',
                },
            });

            const logs = await analyticsService.getAuditLogs(user.id);
            expect(logs.length).toBeGreaterThan(0);
        });

        it('should filter by entity', async () => {
            const logs = await analyticsService.getAuditLogs(user.id, {
                entity: 'Test',
            });
            expect(logs.every((log) => log.entity === 'Test')).toBe(true);
        });
    });
});

