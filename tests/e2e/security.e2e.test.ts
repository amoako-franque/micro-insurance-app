import request from 'supertest';
import app from '../../src/app';
import { TestFactory } from '../factories';
import { prisma } from '../setup';

describe('Security E2E', () => {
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
        await prisma.securitySettings.deleteMany();
        await prisma.user.deleteMany();
    });

    describe('GET /api/v1/security/settings', () => {
        it('should get security settings', async () => {
            const response = await request(app)
                .get('/api/v1/security/settings')
                .set('Authorization', `Bearer ${authToken}`)
                .expect(200);

            expect(response.body.success).toBe(true);
            expect(response.body.data.settings).toBeDefined();
        });
    });

    describe('PUT /api/v1/security/settings', () => {
        it('should update security settings', async () => {
            const response = await request(app)
                .put('/api/v1/security/settings')
                .set('Authorization', `Bearer ${authToken}`)
                .send({
                    recoveryEmail: 'recovery@example.com',
                    recoveryPhone: '+1234567890',
                })
                .expect(200);

            expect(response.body.success).toBe(true);
            expect(response.body.data.settings.recoveryEmail).toBe('recovery@example.com');
        });
    });

    describe('GET /api/v1/security/summary', () => {
        it('should get security summary', async () => {
            const response = await request(app)
                .get('/api/v1/security/summary')
                .set('Authorization', `Bearer ${authToken}`)
                .expect(200);

            expect(response.body.success).toBe(true);
            expect(response.body.data.summary).toBeDefined();
            expect(response.body.data.summary.hasPassword).toBeDefined();
        });
    });
});

