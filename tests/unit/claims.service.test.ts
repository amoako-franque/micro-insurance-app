import { ClaimsService } from '../../src/services/claims.service';
import { TestFactory } from '../factories';
import { prisma } from '../setup';

describe('ClaimsService', () => {
    let claimsService: ClaimsService;
    let user: any;
    let product: any;
    let policy: any;

    beforeAll(async () => {
        claimsService = new ClaimsService();
        user = await TestFactory.createUser();
        product = await TestFactory.createProduct();
        policy = await TestFactory.createPolicy(user.id, product.id, {
            status: 'ACTIVE',
            startDate: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
            endDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        });
    });

    afterEach(async () => {
        await prisma.claimDocument.deleteMany();
        await prisma.claim.deleteMany();
    });

    afterAll(async () => {
        await prisma.policy.deleteMany();
        await prisma.product.deleteMany();
        await prisma.user.deleteMany();
    });

    describe('submitClaim', () => {
        it('should submit claim successfully', async () => {
            const claimData = {
                userId: user.id,
                policyId: policy.id,
                incidentDate: new Date(),
                incidentDescription: 'Lost baggage during flight',
                claimAmount: 500,
            };

            const claim = await claimsService.submitClaim(claimData);

            expect(claim).toBeDefined();
            expect(claim.userId).toBe(user.id);
            expect(claim.policyId).toBe(policy.id);
            expect(claim.status).toBe('SUBMITTED');
            expect(claim.claimNumber).toBeDefined();
        });

        it('should throw error for inactive policy', async () => {
            const inactivePolicy = await TestFactory.createPolicy(user.id, product.id, {
                status: 'EXPIRED',
            });

            await expect(
                claimsService.submitClaim({
                    userId: user.id,
                    policyId: inactivePolicy.id,
                    incidentDate: new Date(),
                    incidentDescription: 'Test',
                    claimAmount: 500,
                })
            ).rejects.toThrow('Policy is not active');
        });

        it('should throw error for claim amount exceeding coverage', async () => {
            await expect(
                claimsService.submitClaim({
                    userId: user.id,
                    policyId: policy.id,
                    incidentDate: new Date(),
                    incidentDescription: 'Test',
                    claimAmount: 999999,
                })
            ).rejects.toThrow('Claim amount exceeds coverage limit');
        });

        it('should throw error for incident outside policy period', async () => {
            await expect(
                claimsService.submitClaim({
                    userId: user.id,
                    policyId: policy.id,
                    incidentDate: new Date(Date.now() + 60 * 24 * 60 * 60 * 1000),
                    incidentDescription: 'Test',
                    claimAmount: 500,
                })
            ).rejects.toThrow('Incident date must be within policy coverage period');
        });
    });

    describe('getClaim', () => {
        it('should return claim by ID', async () => {
            const createdClaim = await TestFactory.createClaim(user.id, policy.id);

            const claim = await claimsService.getClaim(createdClaim.id, user.id);

            expect(claim).toBeDefined();
            expect(claim.id).toBe(createdClaim.id);
        });

        it('should throw error for non-existent claim', async () => {
            await expect(
                claimsService.getClaim('non-existent-id', user.id)
            ).rejects.toThrow('Claim not found');
        });
    });

    describe('getUserClaims', () => {
        it('should return all user claims', async () => {
            await TestFactory.createClaim(user.id, policy.id);
            await TestFactory.createClaim(user.id, policy.id);

            const claims = await claimsService.getUserClaims(user.id);

            expect(claims).toHaveLength(2);
        });

        it('should filter claims by status', async () => {
            await TestFactory.createClaim(user.id, policy.id, { status: 'SUBMITTED' });
            await TestFactory.createClaim(user.id, policy.id, { status: 'APPROVED' });

            const submittedClaims = await claimsService.getUserClaims(user.id, 'SUBMITTED');

            expect(submittedClaims).toHaveLength(1);
            expect(submittedClaims[0].status).toBe('SUBMITTED');
        });
    });

    describe('updateClaimStatus', () => {
        it('should update claim status', async () => {
            const claim = await TestFactory.createClaim(user.id, policy.id, {
                status: 'SUBMITTED',
            });

            const updated = await claimsService.updateClaimStatus(
                claim.id,
                'UNDER_REVIEW',
                'Reviewing documents'
            );

            expect(updated.status).toBe('UNDER_REVIEW');
            expect(updated.reviewNotes).toBe('Reviewing documents');
        });

        it('should set approved amount when approving', async () => {
            const claim = await TestFactory.createClaim(user.id, policy.id, {
                status: 'UNDER_REVIEW',
            });

            const updated = await claimsService.updateClaimStatus(
                claim.id,
                'APPROVED',
                'Approved',
                450
            );

            expect(updated.status).toBe('APPROVED');
            expect(updated.approvedAmount).toBeDefined();
        });
    });
});
