import { AuthService } from '../../src/services/auth.service';
import { TestFactory } from '../factories';
import { prisma } from '../setup';

describe('AuthService', () => {
    let authService: AuthService;

    beforeAll(() => {
        authService = new AuthService();
    });

    afterEach(async () => {
        await prisma.session.deleteMany();
        await prisma.user.deleteMany();
    });

    describe('register', () => {
        it('should register a new user successfully', async () => {
            const userData = {
                email: 'test@example.com',
                phoneNumber: '+1234567890',
                password: 'Test123!@#',
                firstName: 'John',
                lastName: 'Doe',
                dateOfBirth: new Date('1990-01-01'),
                country: 'US',
            };

            const result = await authService.register(userData);

            expect(result.user).toBeDefined();
            expect(result.user.email).toBe(userData.email);
            expect(result.tokens).toBeDefined();
            expect(result.tokens.accessToken).toBeDefined();
            expect(result.tokens.refreshToken).toBeDefined();
        });

        it('should throw error for duplicate email', async () => {
            const user = await TestFactory.createUser({ email: 'duplicate@example.com' });

            await expect(
                authService.register({
                    email: user.email,
                    phoneNumber: '+1234567891',
                    password: 'Test123!@#',
                    firstName: 'Jane',
                    lastName: 'Doe',
                    dateOfBirth: new Date('1990-01-01'),
                    country: 'US',
                })
            ).rejects.toThrow('Email already registered');
        });

        it('should hash password correctly', async () => {
            const userData = {
                email: 'password@example.com',
                phoneNumber: '+1234567892',
                password: 'Test123!@#',
                firstName: 'John',
                lastName: 'Doe',
                dateOfBirth: new Date('1990-01-01'),
                country: 'US',
            };

            await authService.register(userData);

            const user = await prisma.user.findUnique({
                where: { email: userData.email },
            });

            expect(user?.password).toBeDefined();
            expect(user?.password).not.toBe(userData.password);
        });
    });

    describe('login', () => {
        it('should login user with correct credentials', async () => {
            const password = 'Test123!@#';
            const user = await TestFactory.createUser({ email: 'login@example.com' });

            const result = await authService.login('login@example.com', password);

            expect(result.user).toBeDefined();
            expect(result.user.id).toBe(user.id);
            expect(result.tokens).toBeDefined();
        });

        it('should throw error for invalid email', async () => {
            await expect(
                authService.login('nonexistent@example.com', 'Test123!@#')
            ).rejects.toThrow('Invalid credentials');
        });

        it('should throw error for inactive user', async () => {
            const user = await TestFactory.createUser({
                email: 'inactive@example.com',
                status: 'SUSPENDED',
            });

            await expect(
                authService.login(user.email, 'Test123!@#')
            ).rejects.toThrow('Account is not active');
        });
    });

    describe('refreshToken', () => {
        it('should generate new access token from valid refresh token', async () => {
            const user = await TestFactory.createUser();
            const { tokens } = await authService.login(user.email, 'Test123!@#');

            const result = await authService.refreshToken(tokens.refreshToken);

            expect(result.accessToken).toBeDefined();
            expect(result.accessToken).not.toBe(tokens.accessToken);
        });

        it('should throw error for invalid refresh token', async () => {
            await expect(
                authService.refreshToken('invalid-token')
            ).rejects.toThrow();
        });
    });

    describe('logout', () => {
        it('should logout user successfully', async () => {
            const user = await TestFactory.createUser();
            const { tokens } = await authService.login(user.email, 'Test123!@#');

            await authService.logout(user.id, tokens.refreshToken);

            const session = await prisma.session.findFirst({
                where: { userId: user.id, refreshToken: tokens.refreshToken },
            });

            expect(session).toBeNull();
        });
    });
});
