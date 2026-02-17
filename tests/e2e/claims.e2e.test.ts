import request from 'supertest';
import app from '../../src/app';
import { TestFactory } from '../factories';
import { prisma } from '../setup';

describe('Claims E2E Tests', () => {
    let user: any;
    let product: any;
    let policy: any;
    let token: string;

    beforeAll(async () => {
        user = await TestFactory.createUser();
        product = await TestFactory.createProduct();
        policy = await TestFactory.createPolicy(user.id, product.id, {
            status: 'ACTIVE',
            startDate: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
            endDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        });

        const loginResponse = await request(app)
            .post('/api/v1/auth/login')
            .send({ email: user.email, password: 'Test123!@#' });

        token = loginResponse.body.data.tokens.accessToken;
    });

    afterEach(async () => {
        await prisma.claim.deleteMany();
    });

    afterAll(async () => {
        await prisma.policy.deleteMany();
        await prisma.product.deleteMany();
        await prisma.user.deleteMany();
    });

    describe('POST /api/v1/claims', () => {
        it('should submit claim', async () => {
            const response = await request(app)
                .post('/api/v1/claims')
                .set('Authorization', `Bearer ${token}`)
                .send({
                    policyId: policy.id,
                    incidentDate: new Date().toISOString(),
                    incidentDescription: 'Lost baggage',
                    claimAmount: 500,
                });

            expect(response.status).toBe(201);
            expect(response.body.data.claim).toBeDefined();
        });
    });

    describe('GET /api/v1/claims', () => {
        it('should return user claims', async () => {
            await TestFactory.createClaim(user.id, policy.id);

            const response = await request(app)
                .get('/api/v1/claims')
                .set('Authorization', `Bearer ${token}`);

            expect(response.status).toBe(200);
            expect(response.body.data.claims).toBeInstanceOf(Array);
        });
    });

    describe('GET /api/v1/claims/:id', () => {
        it('should return claim by ID', async () => {
            const claim = await TestFactory.createClaim(user.id, policy.id);

            const response = await request(app)
                .get(`/api/v1/claims/${claim.id}`)
                .set('Authorization', `Bearer ${token}`);

            expect(response.status).toBe(200);
            expect(response.body.data.claim.id).toBe(claim.id);
        });
    });
});
