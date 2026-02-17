import request from 'supertest';
import app from '../../src/app';
import { TestFactory } from '../factories';
import { prisma } from '../setup';

describe('Policies E2E Tests', () => {
    let user: any;
    let product: any;
    let token: string;

    beforeAll(async () => {
        user = await TestFactory.createUser();
        product = await TestFactory.createProduct();

        const loginResponse = await request(app)
            .post('/api/v1/auth/login')
            .send({ email: user.email, password: 'Test123!@#' });

        token = loginResponse.body.data.tokens.accessToken;
    });

    afterEach(async () => {
        await prisma.policy.deleteMany();
    });

    afterAll(async () => {
        await prisma.product.deleteMany();
        await prisma.user.deleteMany();
    });

    describe('GET /api/v1/policies', () => {
        it('should return user policies', async () => {
            await TestFactory.createPolicy(user.id, product.id);

            const response = await request(app)
                .get('/api/v1/policies')
                .set('Authorization', `Bearer ${token}`);

            expect(response.status).toBe(200);
            expect(response.body.data.policies).toBeInstanceOf(Array);
        });
    });

    describe('GET /api/v1/policies/:id', () => {
        it('should return policy by ID', async () => {
            const policy = await TestFactory.createPolicy(user.id, product.id);

            const response = await request(app)
                .get(`/api/v1/policies/${policy.id}`)
                .set('Authorization', `Bearer ${token}`);

            expect(response.status).toBe(200);
            expect(response.body.data.policy.id).toBe(policy.id);
        });
    });

    describe('PUT /api/v1/policies/:id/renew', () => {
        it('should renew expired policy', async () => {
            const policy = await TestFactory.createPolicy(user.id, product.id, {
                status: 'EXPIRED',
            });

            const response = await request(app)
                .put(`/api/v1/policies/${policy.id}/renew`)
                .set('Authorization', `Bearer ${token}`)
                .send({ duration: 30 });

            expect(response.status).toBe(200);
        });
    });

    describe('DELETE /api/v1/policies/:id', () => {
        it('should cancel policy', async () => {
            const policy = await TestFactory.createPolicy(user.id, product.id, {
                status: 'ACTIVE',
            });

            const response = await request(app)
                .delete(`/api/v1/policies/${policy.id}`)
                .set('Authorization', `Bearer ${token}`);

            expect(response.status).toBe(200);
        });
    });
});
