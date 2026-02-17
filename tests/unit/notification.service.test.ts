import { NotificationService } from '../../src/services/notification.service';
import { TestFactory } from '../factories';
import { prisma } from '../setup';

describe('NotificationService', () => {
    let notificationService: NotificationService;
    let user: any;

    beforeAll(async () => {
        notificationService = new NotificationService();
        user = await TestFactory.createUser();
    });

    afterAll(async () => {
        await prisma.user.deleteMany();
    });

    describe('sendEmail', () => {
        it('should queue email for sending', async () => {
            const result = await notificationService.sendEmail(
                user.email,
                'Test Subject',
                '<p>Test</p>'
            );

            expect(result).toBeDefined();
        });
    });

    describe('sendSMS', () => {
        it('should queue SMS for sending', async () => {
            const result = await notificationService.sendSMS(
                user.phoneNumber,
                'Test message'
            );

            expect(result).toBeDefined();
        });
    });

    describe('sendWelcomeEmail', () => {
        it('should send welcome email', async () => {
            await expect(
                notificationService.sendWelcomeEmail(user)
            ).resolves.not.toThrow();
        });
    });

    describe('sendPolicyActivationEmail', () => {
        it('should send policy activation email', async () => {
            const product = await TestFactory.createProduct();
            const policy = await TestFactory.createPolicy(user.id, product.id);

            await expect(
                notificationService.sendPolicyActivationEmail(user, policy)
            ).resolves.not.toThrow();

            await prisma.policy.deleteMany();
            await prisma.product.deleteMany();
        });
    });
});
