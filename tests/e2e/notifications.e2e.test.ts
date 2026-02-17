import request from 'supertest';
import app from '../../src/app';
import { TestFactory } from '../factories';
import { prisma } from '../setup';

describe('Notifications E2E', () => {
    let user: any;
    let authToken: string;

    beforeAll(async () => {
        user = await TestFactory.createUser();
        // Login to get token
        const loginResponse = await request(app)
            .post('/api/v1/auth/login')
            .send({
                email: user.email,
                password: 'Test123!@#',
            });
        authToken = loginResponse.body.data.tokens.accessToken;
    });

    afterAll(async () => {
        await prisma.notificationPreference.deleteMany();
        await prisma.user.deleteMany();
    });

    describe('GET /api/v1/notifications/preferences', () => {
        it('should get notification preferences', async () => {
            const response = await request(app)
                .get('/api/v1/notifications/preferences')
                .set('Authorization', `Bearer ${authToken}`)
                .expect(200);

            expect(response.body.success).toBe(true);
            expect(response.body.data.preferences).toBeDefined();
        });
    });

    describe('PUT /api/v1/notifications/preferences', () => {
        it('should update notification preferences', async () => {
            const response = await request(app)
                .put('/api/v1/notifications/preferences')
                .set('Authorization', `Bearer ${authToken}`)
                .send({
                    emailEnabled: false,
                    smsEnabled: true,
                })
                .expect(200);

            expect(response.body.success).toBe(true);
            expect(response.body.data.preferences.emailEnabled).toBe(false);
        });
    });
});

