import request from 'supertest';
import app from '../../src/app';
import { TestFactory } from '../factories';
import { prisma } from '../setup';

describe('Analytics E2E', () => {
    let user: any;
    let adminUser: any;
    let userToken: string;
    let adminToken: string;

    beforeAll(async () => {
        user = await TestFactory.createUser();
        adminUser = await TestFactory.createUser({
            role: 'ADMIN',
        });

        // Login users
        const userLogin = await request(app)
            .post('/api/v1/auth/login')
            .send({
                email: user.email,
                password: 'Test123!@#',
            });
        userToken = userLogin.body.data.tokens.accessToken;

        const adminLogin = await request(app)
            .post('/api/v1/auth/login')
            .send({
                email: adminUser.email,
                password: 'Test123!@#',
            });
        adminToken = adminLogin.body.data.tokens.accessToken;
    });

    afterAll(async () => {
        await prisma.auditLog.deleteMany();
        await prisma.user.deleteMany();
    });

    describe('GET /api/v1/analytics/user', () => {
        it('should get user analytics', async () => {
            const response = await request(app)
                .get('/api/v1/analytics/user')
                .set('Authorization', `Bearer ${userToken}`)
                .expect(200);

            expect(response.body.success).toBe(true);
            expect(response.body.data.policies).toBeDefined();
            expect(response.body.data.claims).toBeDefined();
            expect(response.body.data.payments).toBeDefined();
        });
    });

    describe('GET /api/v1/analytics/audit-logs', () => {
        it('should get audit logs for user', async () => {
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

            const response = await request(app)
                .get('/api/v1/analytics/audit-logs')
                .set('Authorization', `Bearer ${userToken}`)
                .expect(200);

            expect(response.body.success).toBe(true);
            expect(response.body.data.logs).toBeDefined();
        });
    });

    describe('GET /api/v1/analytics/dashboard', () => {
        it('should get dashboard analytics (admin only)', async () => {
            const response = await request(app)
                .get('/api/v1/analytics/dashboard')
                .set('Authorization', `Bearer ${adminToken}`)
                .expect(200);

            expect(response.body.success).toBe(true);
            expect(response.body.data.users).toBeDefined();
            expect(response.body.data.policies).toBeDefined();
        });

        it('should reject non-admin users', async () => {
            await request(app)
                .get('/api/v1/analytics/dashboard')
                .set('Authorization', `Bearer ${userToken}`)
                .expect(403);
        });
    });
});

