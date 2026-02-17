import { redis } from '../../src/config/redis';
import { sessionService } from '../../src/services/session.service';
import { TestFactory } from '../factories';
import { prisma } from '../setup';

// We don't need to mock redis module entirely because we want to see it work with the redis client mock
// provided in setup.ts (if any) or we can spy on it.
// Assuming integration/setup.ts might have some redis setup.
// If redis is a real connection in tests, we should handle it.
// Unit tests usually shouldn't depend on real Redis. 
// Let's spy on the exported redis instance methods.

jest.spyOn(redis, 'setex');
jest.spyOn(redis, 'get');
jest.spyOn(redis, 'del');
jest.spyOn(redis, 'expire');
jest.spyOn(redis, 'sadd');
jest.spyOn(redis, 'srem');
jest.spyOn(redis, 'smembers');

describe('SessionService', () => {
    let user: any;

    beforeAll(async () => {
        user = await TestFactory.createUser();
    });

    beforeEach(() => {
        jest.clearAllMocks();
    });

    afterAll(async () => {
        await prisma.session.deleteMany();
        await prisma.user.deleteMany();
    });

    describe('createSession', () => {
        it('should create session in db and redis', async () => {
            const sessionData = {
                userId: user.id,
                token: 'test-session-token',
                refreshToken: 'test-refresh-token',
                ipAddress: '127.0.0.1',
                userAgent: 'Jest',
                isSuspicious: false,
                isActive: true,
                lastActivityAt: new Date(),
                expiresAt: new Date(Date.now() + 3600 * 1000), // 1 hour
            };

            const session = await sessionService.createSession(sessionData);

            expect(session).toBeDefined();
            expect(session.id).toBeDefined();

            // Verify Prisma creation
            const dbSession = await prisma.session.findUnique({
                where: { id: session.id },
            });
            expect(dbSession).toBeDefined();

            // Verify Redis calls
            expect(redis.setex).toHaveBeenCalled();
            expect(redis.sadd).toHaveBeenCalled();
        });
    });

    describe('getSession', () => {
        it('should retrieve session from Redis if available', async () => {
            const token = 'redis-token';
            const mockSession = {
                id: '123',
                userId: user.id,
                token,
                lastActivityAt: new Date().toISOString(),
                expiresAt: new Date(Date.now() + 10000).toISOString(),
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
                isActive: true,
            };

            (redis.get as jest.Mock).mockResolvedValueOnce(JSON.stringify(mockSession));

            const result = await sessionService.getSession(token);

            expect(result).toBeDefined();
            expect(result?.id).toBe('123');
            expect(redis.get).toHaveBeenCalledWith(`session:${token}`);
        });

        it('should fall back to DB if Redis misses', async () => {
            const token = 'db-token';
            // Create in DB
            await prisma.session.create({
                data: {
                    userId: user.id,
                    token,
                    ipAddress: '127.0.0.1',
                    userAgent: 'Test',
                    isActive: true,
                    expiresAt: new Date(Date.now() + 10000),
                },
            });

            // Mock Redis miss
            (redis.get as jest.Mock).mockResolvedValueOnce(null);

            const result = await sessionService.getSession(token);

            expect(result).toBeDefined();
            expect(result?.token).toBe(token);
            // Should populate Redis after miss
            expect(redis.setex).toHaveBeenCalled();
        });
    });

    describe('invalidateSession', () => {
        it('should remove session from DB and Redis', async () => {
            const token = 'token-to-invalidate';
            // Create session first
            await sessionService.createSession({
                userId: user.id,
                token,
                ipAddress: '1.2.3.4',
                userAgent: 'Agent',
                isSuspicious: false,
                isActive: true,
                lastActivityAt: new Date(),
                expiresAt: new Date(Date.now() + 1000),
            });

            // Mock redis get to return something so it proceeds to delete
            (redis.get as jest.Mock).mockResolvedValueOnce(JSON.stringify({
                userId: user.id,
                token,
                refreshToken: 'refresh',
            }));

            await sessionService.invalidateSession(token);

            // Verify DB update
            const dbSession = await prisma.session.findFirst({
                where: { token },
            });
            expect(dbSession?.isActive).toBe(false);

            // Verify Redis deletion
            expect(redis.del).toHaveBeenCalledWith(`session:${token}`);
        });
    });
});
