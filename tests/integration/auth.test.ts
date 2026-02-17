import request from 'supertest';
import app from '../../src/app';
import { prisma } from '../../src/config/database';

describe('Authentication API', () => {
    afterAll(async () => {
        await prisma.$disconnect();
    });

    describe('POST /api/v1/auth/register', () => {
        it('should register a new user', async () => {
            const userData = {
                email: 'test@example.com',
                phoneNumber: '+1234567890',
                password: 'SecurePass123!',
                firstName: 'John',
                lastName: 'Doe',
                dateOfBirth: '1990-01-01',
                country: 'US',
            };

            const response = await request(app)
                .post('/api/v1/auth/register')
                .send(userData)
                .expect(201);

            expect(response.body.success).toBe(true);
            expect(response.body.data.user).toHaveProperty('id');
            expect(response.body.data.user.email).toBe(userData.email);
        });

        it('should return 409 if email already exists', async () => {
            const userData = {
                email: 'existing@example.com',
                phoneNumber: '+1234567891',
                password: 'SecurePass123!',
                firstName: 'Jane',
                lastName: 'Doe',
                dateOfBirth: '1990-01-01',
                country: 'US',
            };

            // Register first time
            await request(app).post('/api/v1/auth/register').send(userData);

            // Try to register again
            const response = await request(app)
                .post('/api/v1/auth/register')
                .send(userData)
                .expect(409);

            expect(response.body.success).toBe(false);
            expect(response.body.error.code).toBe('EMAIL_EXISTS');
        });

        it('should return 400 for invalid input', async () => {
            const invalidData = {
                email: 'invalid-email',
                password: 'short',
            };

            const response = await request(app)
                .post('/api/v1/auth/register')
                .send(invalidData)
                .expect(400);

            expect(response.body.success).toBe(false);
            expect(response.body.error.code).toBe('VALIDATION_ERROR');
        });
    });

    describe('POST /api/v1/auth/login', () => {
        it('should login user with valid credentials', async () => {
            // First register a user
            const userData = {
                email: 'login@example.com',
                phoneNumber: '+1234567892',
                password: 'SecurePass123!',
                firstName: 'Test',
                lastName: 'User',
                dateOfBirth: '1990-01-01',
                country: 'US',
            };

            await request(app).post('/api/v1/auth/register').send(userData);

            // Then login
            const response = await request(app)
                .post('/api/v1/auth/login')
                .send({
                    email: userData.email,
                    password: userData.password,
                })
                .expect(200);

            expect(response.body.success).toBe(true);
            expect(response.body.data.tokens).toHaveProperty('accessToken');
            expect(response.body.data.tokens).toHaveProperty('refreshToken');
            expect(response.body.data.user).toHaveProperty('id');
        });

        it('should return 401 for invalid credentials', async () => {
            const response = await request(app)
                .post('/api/v1/auth/login')
                .send({
                    email: 'nonexistent@example.com',
                    password: 'WrongPassword123!',
                })
                .expect(401);

            expect(response.body.success).toBe(false);
            expect(response.body.error.code).toBe('INVALID_CREDENTIALS');
        });
    });

    describe('GET /api/v1/auth/profile', () => {
        it('should return user profile with valid token', async () => {
            // Register and login
            const userData = {
                email: 'profile@example.com',
                phoneNumber: '+1234567893',
                password: 'SecurePass123!',
                firstName: 'Profile',
                lastName: 'Test',
                dateOfBirth: '1990-01-01',
                country: 'US',
            };

            await request(app).post('/api/v1/auth/register').send(userData);

            const loginResponse = await request(app)
                .post('/api/v1/auth/login')
                .send({
                    email: userData.email,
                    password: userData.password,
                });

            const token = loginResponse.body.data.tokens.accessToken;

            // Get profile
            const response = await request(app)
                .get('/api/v1/auth/profile')
                .set('Authorization', `Bearer ${token}`)
                .expect(200);

            expect(response.body.success).toBe(true);
            expect(response.body.data.user.email).toBe(userData.email);
        });

        it('should return 401 without token', async () => {
            const response = await request(app)
                .get('/api/v1/auth/profile')
                .expect(401);

            expect(response.body.success).toBe(false);
            expect(response.body.error.code).toBe('UNAUTHORIZED');
        });
    });
});
