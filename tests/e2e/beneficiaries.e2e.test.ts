import request from 'supertest';
import app from '../../src/app';
import { TestFactory } from '../factories';
import { prisma } from '../setup';

describe('Beneficiaries E2E Tests', () => {
    let user: any;
    let token: string;

    beforeAll(async () => {
        user = await TestFactory.createUser();

        const loginResponse = await request(app)
            .post('/api/v1/auth/login')
            .send({ email: user.email, password: 'Test123!@#' });

        token = loginResponse.body.data.tokens.accessToken;
    });

    afterEach(async () => {
        await prisma.beneficiary.deleteMany();
    });

    afterAll(async () => {
        await prisma.user.deleteMany();
    });

    describe('POST /api/v1/beneficiaries', () => {
        it('should create beneficiary', async () => {
            const response = await request(app)
                .post('/api/v1/beneficiaries')
                .set('Authorization', `Bearer ${token}`)
                .send({
                    firstName: 'Jane',
                    lastName: 'Doe',
                    relationship: 'Spouse',
                    dateOfBirth: '1992-05-15',
                    phoneNumber: '+1234567890',
                    email: 'jane@example.com',
                });

            expect(response.status).toBe(201);
            expect(response.body.data.beneficiary).toBeDefined();
        });
    });

    describe('GET /api/v1/beneficiaries', () => {
        it('should return user beneficiaries', async () => {
            await TestFactory.createBeneficiary(user.id);

            const response = await request(app)
                .get('/api/v1/beneficiaries')
                .set('Authorization', `Bearer ${token}`);

            expect(response.status).toBe(200);
            expect(response.body.data.beneficiaries).toBeInstanceOf(Array);
        });
    });

    describe('GET /api/v1/beneficiaries/:id', () => {
        it('should return beneficiary by ID', async () => {
            const beneficiary = await TestFactory.createBeneficiary(user.id);

            const response = await request(app)
                .get(`/api/v1/beneficiaries/${beneficiary.id}`)
                .set('Authorization', `Bearer ${token}`);

            expect(response.status).toBe(200);
            expect(response.body.data.beneficiary.id).toBe(beneficiary.id);
        });
    });

    describe('PUT /api/v1/beneficiaries/:id', () => {
        it('should update beneficiary', async () => {
            const beneficiary = await TestFactory.createBeneficiary(user.id);

            const response = await request(app)
                .put(`/api/v1/beneficiaries/${beneficiary.id}`)
                .set('Authorization', `Bearer ${token}`)
                .send({ firstName: 'Updated' });

            expect(response.status).toBe(200);
            expect(response.body.data.beneficiary.firstName).toBe('Updated');
        });
    });

    describe('DELETE /api/v1/beneficiaries/:id', () => {
        it('should delete beneficiary', async () => {
            const beneficiary = await TestFactory.createBeneficiary(user.id);

            const response = await request(app)
                .delete(`/api/v1/beneficiaries/${beneficiary.id}`)
                .set('Authorization', `Bearer ${token}`);

            expect(response.status).toBe(200);
        });
    });
});
