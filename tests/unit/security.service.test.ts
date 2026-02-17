import { SecurityService } from '../../src/services/security.service';
import { TestFactory } from '../factories';
import { prisma } from '../setup';

describe('SecurityService', () => {
    let securityService: SecurityService;
    let user: any;

    beforeAll(async () => {
        securityService = new SecurityService();
        user = await TestFactory.createUser();
    });

    afterAll(async () => {
        await prisma.securitySettings.deleteMany();
        await prisma.user.deleteMany();
    });

    describe('getSecuritySettings', () => {
        it('should create default settings if they do not exist', async () => {
            const settings = await securityService.getSecuritySettings(user.id);
            expect(settings).toBeDefined();
            expect(settings.userId).toBe(user.id);
        });

        it('should return existing settings', async () => {
            await prisma.securitySettings.create({
                data: {
                    userId: user.id,
                    hasPassword: true,
                    recoveryEmail: 'recovery@example.com',
                },
            });

            const settings = await securityService.getSecuritySettings(user.id);
            expect(settings.recoveryEmail).toBe('recovery@example.com');
        });
    });

    describe('updateSecuritySettings', () => {
        it('should update recovery email', async () => {
            const settings = await securityService.updateSecuritySettings(
                user.id,
                { recoveryEmail: 'newrecovery@example.com' }
            );
            expect(settings.recoveryEmail).toBe('newrecovery@example.com');
        });

        it('should update recovery phone', async () => {
            const settings = await securityService.updateSecuritySettings(
                user.id,
                { recoveryPhone: '+1234567890' }
            );
            expect(settings.recoveryPhone).toBe('+1234567890');
        });

        it('should throw error for invalid email format', async () => {
            await expect(
                securityService.updateSecuritySettings(user.id, {
                    recoveryEmail: 'invalid-email',
                })
            ).rejects.toThrow('Invalid recovery email format');
        });
    });

    describe('getSecuritySummary', () => {
        it('should return security summary', async () => {
            await prisma.securitySettings.create({
                data: {
                    userId: user.id,
                    hasPassword: true,
                },
            });

            const summary = await securityService.getSecuritySummary(user.id);
            expect(summary.hasPassword).toBe(true);
            expect(summary.linkedAccountsCount).toBeDefined();
        });
    });
});

