import request from 'supertest';
import app from '../../src/app';
import { TestFactory } from '../factories';
import { prisma } from '../setup';

describe('Quotes E2E Tests', () => {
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
        await prisma.quote.deleteMany();
    });

    afterAll(async () => {
        await prisma.product.deleteMany();
        await prisma.user.deleteMany();
    });

    describe('POST /api/v1/quotes/calculate', () => {
        it('should calculate quote', async () => {
            const response = await request(app)
                .post('/api/v1/quotes/calculate')
                .set('Authorization', `Bearer ${token}`)
                .send({
                    productId: product.id,
                    coverageAmount: 50000,
                    duration: 14,
                    startDate: new Date().toISOString(),
                });

            expect(response.status).toBe(201);
            expect(response.body.data.quote).toBeDefined();
            expect(response.body.data.quote.premium).toBeGreaterThan(0);
        });
    });

    describe('GET /api/v1/quotes/:id', () => {
        it('should get quote by ID', async () => {
            const quote = await TestFactory.createQuote(user.id, product.id);

            const response = await request(app)
                .get(`/api/v1/quotes/${quote.id}`)
                .set('Authorization', `Bearer ${token}`);

            expect(response.status).toBe(200);
            expect(response.body.data.quote.id).toBe(quote.id);
        });
    });

    describe('POST /api/v1/quotes/:id/accept', () => {
        it('should accept quote and create policy', async () => {
            const quote = await TestFactory.createQuote(user.id, product.id);

            const response = await request(app)
                .post(`/api/v1/quotes/${quote.id}/accept`)
                .set('Authorization', `Bearer ${token}`);

            expect(response.status).toBe(201);
            expect(response.body.data.policy).toBeDefined();
        });
    });
});
