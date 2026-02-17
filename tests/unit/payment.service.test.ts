import { PaymentService } from '../../src/services/payment.service';
import { TestFactory } from '../factories';
import { prisma } from '../setup';

describe('PaymentService', () => {
    let paymentService: PaymentService;
    let user: any;
    let product: any;
    let policy: any;

    beforeAll(async () => {
        paymentService = new PaymentService();
        user = await TestFactory.createUser();
        product = await TestFactory.createProduct();
        policy = await TestFactory.createPolicy(user.id, product.id);
    });

    afterEach(async () => {
        await prisma.payment.deleteMany();
    });

    afterAll(async () => {
        await prisma.policy.deleteMany();
        await prisma.product.deleteMany();
        await prisma.user.deleteMany();
    });

    describe('createPayment', () => {
        it('should create payment successfully', async () => {
            const paymentData = {
                userId: user.id,
                policyId: policy.id,
                amount: 75,
                paymentMethod: 'card',
            };

            const payment = await paymentService.createPayment(paymentData);

            expect(payment).toBeDefined();
            expect(payment.amount).toBe(paymentData.amount);
            expect(payment.status).toBeDefined();
        });
    });

    describe('getPayment', () => {
        it('should return payment by ID', async () => {
            const createdPayment = await TestFactory.createPayment(user.id, policy.id);

            const payment = await paymentService.getPayment(createdPayment.id, user.id);

            expect(payment).toBeDefined();
            expect(payment.id).toBe(createdPayment.id);
        });
    });

    describe('getUserPayments', () => {
        it('should return all user payments', async () => {
            await TestFactory.createPayment(user.id, policy.id);
            await TestFactory.createPayment(user.id, policy.id);

            const payments = await paymentService.getUserPayments(user.id);

            expect(payments).toHaveLength(2);
        });
    });

    describe('processRefund', () => {
        it('should process refund for completed payment', async () => {
            const payment = await TestFactory.createPayment(user.id, policy.id, {
                status: 'COMPLETED',
            });

            const refunded = await paymentService.processRefund(payment.id, user.id, 'Customer request');

            expect(refunded.status).toBe('REFUNDED');
        });
    });
});
