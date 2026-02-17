import { PolicyService } from '../../src/services/policy.service';
import { TestFactory } from '../factories';
import { prisma } from '../setup';

describe('PolicyService', () => {
    let policyService: PolicyService;
    let user: any;
    let product: any;

    beforeAll(async () => {
        policyService = new PolicyService();
        user = await TestFactory.createUser();
        product = await TestFactory.createProduct();
    });

    afterEach(async () => {
        await prisma.policy.deleteMany();
    });

    afterAll(async () => {
        await prisma.product.deleteMany();
        await prisma.user.deleteMany();
    });

    describe('createPolicy', () => {
        it('should create policy from quote', async () => {
            const quote = await TestFactory.createQuote(user.id, product.id);

            const policy = await policyService.createPolicyFromQuote(quote.id, user.id);

            expect(policy).toBeDefined();
            expect(policy.userId).toBe(user.id);
            expect(policy.productId).toBe(product.id);
            expect(policy.status).toBe('PENDING_PAYMENT');
        });

        it('should throw error for expired quote', async () => {
            const quote = await TestFactory.createQuote(user.id, product.id, {
                expiresAt: new Date(Date.now() - 1000),
            });

            await expect(
                policyService.createPolicyFromQuote(quote.id, user.id)
            ).rejects.toThrow('Quote has expired');
        });
    });

    describe('getUserPolicies', () => {
        it('should return all user policies', async () => {
            await TestFactory.createPolicy(user.id, product.id);
            await TestFactory.createPolicy(user.id, product.id);

            const policies = await policyService.getUserPolicies(user.id);

            expect(policies).toHaveLength(2);
            expect(policies[0].userId).toBe(user.id);
        });

        it('should filter policies by status', async () => {
            await TestFactory.createPolicy(user.id, product.id, { status: 'ACTIVE' });
            await TestFactory.createPolicy(user.id, product.id, { status: 'EXPIRED' });

            const activePolicies = await policyService.getUserPolicies(user.id, 'ACTIVE');

            expect(activePolicies).toHaveLength(1);
            expect(activePolicies[0].status).toBe('ACTIVE');
        });
    });

    describe('getPolicy', () => {
        it('should return policy by ID', async () => {
            const createdPolicy = await TestFactory.createPolicy(user.id, product.id);

            const policy = await policyService.getPolicy(createdPolicy.id, user.id);

            expect(policy).toBeDefined();
            expect(policy.id).toBe(createdPolicy.id);
        });

        it('should throw error for non-existent policy', async () => {
            await expect(
                policyService.getPolicy('non-existent-id', user.id)
            ).rejects.toThrow('Policy not found');
        });
    });

    describe('renewPolicy', () => {
        it('should renew expired policy', async () => {
            const policy = await TestFactory.createPolicy(user.id, product.id, {
                status: 'EXPIRED',
                endDate: new Date(Date.now() - 1000),
            });

            const renewed = await policyService.renewPolicy(policy.id, user.id, 30);

            expect(renewed).toBeDefined();
            expect(renewed.status).toBe('PENDING_PAYMENT');
        });

        it('should throw error for active policy', async () => {
            const policy = await TestFactory.createPolicy(user.id, product.id, {
                status: 'ACTIVE',
            });

            await expect(
                policyService.renewPolicy(policy.id, user.id, 30)
            ).rejects.toThrow('Only expired policies can be renewed');
        });
    });

    describe('cancelPolicy', () => {
        it('should cancel active policy', async () => {
            const policy = await TestFactory.createPolicy(user.id, product.id, {
                status: 'ACTIVE',
            });

            const cancelled = await policyService.cancelPolicy(policy.id, user.id);

            expect(cancelled.status).toBe('CANCELLED');
        });
    });
});
