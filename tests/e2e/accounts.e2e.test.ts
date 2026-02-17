import request from 'supertest';
import app from '../../src/app';
import { TestFactory } from '../factories';
import { prisma } from '../setup';

describe('Accounts E2E', () => {
    let user: any;
    let authToken: string;
    let linkedAccount: any;

    beforeAll(async () => {
        user = await TestFactory.createUser();
        await prisma.securitySettings.create({
            data: {
                userId: user.id,
                hasPassword: true,
            },
        });

        linkedAccount = await prisma.linkedAccount.create({
            data: {
                userId: user.id,
                provider: 'google',
                providerId: 'google_test_123',
                email: user.email,
                displayName: 'Test User',
            },
        });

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
        await prisma.linkedAccount.deleteMany();
        await prisma.securitySettings.deleteMany();
        await prisma.user.deleteMany();
    });

    describe('GET /api/v1/accounts/linked', () => {
        it('should get linked accounts', async () => {
            const response = await request(app)
                .get('/api/v1/accounts/linked')
                .set('Authorization', `Bearer ${authToken}`)
                .expect(200);

            expect(response.body.success).toBe(true);
            expect(response.body.data.linkedAccounts).toBeDefined();
            expect(response.body.data.linkedAccounts.length).toBeGreaterThan(0);
        });
    });

    describe('DELETE /api/v1/accounts/linked/:id', () => {
        it('should unlink an account', async () => {
            const response = await request(app)
                .delete(`/api/v1/accounts/linked/${linkedAccount.id}`)
                .set('Authorization', `Bearer ${authToken}`)
                .expect(200);

            expect(response.body.success).toBe(true);
        });
    });
});

