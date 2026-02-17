import request from 'supertest';
import app from '../../src/app';
import { TestFactory } from '../factories';
import { prisma } from '../setup';

describe('Auth E2E Tests', () => {
    afterEach(async () => {
        await prisma.session.deleteMany();
        await prisma.user.deleteMany();
    });

    describe('POST /api/v1/auth/register', () => {
        it('should register new user', async () => {
            const response = await request(app)
                .post('/api/v1/auth/register')
                .send({
                    email: 'newuser@example.com',
                    phoneNumber: '+1234567890',
                    password: 'Test123!@#',
                    firstName: 'John',
                    lastName: 'Doe',
                    dateOfBirth: '1990-01-01',
                    country: 'US',
                });

            expect(response.status).toBe(201);
            expect(response.body.success).toBe(true);
            expect(response.body.data.user).toBeDefined();
            expect(response.body.data.tokens).toBeDefined();
        });

        it('should return 400 for invalid email', async () => {
            const response = await request(app)
                .post('/api/v1/auth/register')
                .send({
                    email: 'invalid-email',
                    phoneNumber: '+1234567890',
                    password: 'Test123!@#',
                    firstName: 'John',
                    lastName: 'Doe',
                    dateOfBirth: '1990-01-01',
                    country: 'US',
                });

            expect(response.status).toBe(400);
        });
    });

    describe('POST /api/v1/auth/login', () => {
        it('should login existing user', async () => {
            const user = await TestFactory.createUser({
                email: 'login@example.com',
            });

            const response = await request(app)
                .post('/api/v1/auth/login')
                .send({
                    email: user.email,
                    password: 'Test123!@#',
                });

            expect(response.status).toBe(200);
            expect(response.body.success).toBe(true);
            expect(response.body.data.tokens).toBeDefined();
        });

        it('should return 401 for invalid credentials', async () => {
            const response = await request(app)
                .post('/api/v1/auth/login')
                .send({
                    email: 'nonexistent@example.com',
                    password: 'WrongPassword',
                });

            expect(response.status).toBe(401);
        });
    });

    describe('GET /api/v1/auth/profile', () => {
        it('should get user profile with valid token', async () => {
            const user = await TestFactory.createUser();
            const loginResponse = await request(app)
                .post('/api/v1/auth/login')
                .send({
                    email: user.email,
                    password: 'Test123!@#',
                });

            const token = loginResponse.body.data.tokens.accessToken;

            const response = await request(app)
                .get('/api/v1/auth/profile')
                .set('Authorization', `Bearer ${token}`);

            expect(response.status).toBe(200);
            expect(response.body.data.user.id).toBe(user.id);
        });

        it('should return 401 without token', async () => {
            const response = await request(app).get('/api/v1/auth/profile');

            expect(response.status).toBe(401);
        });
    });
});
