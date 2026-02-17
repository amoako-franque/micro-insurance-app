import request from 'supertest';
import app from '../../src/app';
import { TestFactory } from '../factories';
import { prisma } from '../setup';

describe('Payments E2E Tests', () => {
    let user: any;
    let product: any;
    let policy: any;
    let token: string;

    beforeAll(async () => {
        user = await TestFactory.createUser();
        product = await TestFactory.createProduct();
        policy = await TestFactory.createPolicy(user.id, product.id);

        const loginResponse = await request(app)
            .post('/api/v1/auth/login')
            .send({ email: user.email, password: 'Test123!@#' });

        token = loginResponse.body.data.tokens.accessToken;
    });

    afterEach(async () => {
        await prisma.payment.deleteMany();
    });

    afterAll(async () => {
        await prisma.policy.deleteMany();
        await prisma.product.deleteMany();
        await prisma.user.deleteMany();
    });

    describe('POST /api/v1/payments', () => {
        it('should create payment', async () => {
            const response = await request(app)
                .post('/api/v1/payments')
                .set('Authorization', `Bearer ${token}`)
                .send({
                    policyId: policy.id,
                    amount: 75,
                    paymentMethod: 'card',
                });

            expect(response.status).toBe(201);
            expect(response.body.data.payment).toBeDefined();
        });
    });

    describe('GET /api/v1/payments', () => {
        it('should return user payments', async () => {
            await TestFactory.createPayment(user.id, policy.id);

            const response = await request(app)
                .get('/api/v1/payments')
                .set('Authorization', `Bearer ${token}`);

            expect(response.status).toBe(200);
            expect(response.body.data.payments).toBeInstanceOf(Array);
        });
    });
});
