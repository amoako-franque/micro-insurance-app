import { BeneficiaryService } from '../../src/services/beneficiary.service';
import { TestFactory } from '../factories';
import { prisma } from '../setup';

describe('BeneficiaryService', () => {
    let beneficiaryService: BeneficiaryService;
    let user: any;

    beforeAll(async () => {
        beneficiaryService = new BeneficiaryService();
        user = await TestFactory.createUser();
    });

    afterEach(async () => {
        await prisma.beneficiary.deleteMany();
    });

    afterAll(async () => {
        await prisma.user.deleteMany();
    });

    describe('createBeneficiary', () => {
        it('should create beneficiary successfully', async () => {
            const beneficiaryData = {
                userId: user.id,
                firstName: 'Jane',
                lastName: 'Doe',
                relationship: 'Spouse',
                dateOfBirth: new Date('1992-05-15'),
                phoneNumber: '+1234567890',
                email: 'jane@example.com',
            };

            const beneficiary = await beneficiaryService.createBeneficiary(beneficiaryData);

            expect(beneficiary).toBeDefined();
            expect(beneficiary.firstName).toBe(beneficiaryData.firstName);
            expect(beneficiary.userId).toBe(user.id);
        });
    });

    describe('getUserBeneficiaries', () => {
        it('should return all user beneficiaries', async () => {
            await TestFactory.createBeneficiary(user.id);
            await TestFactory.createBeneficiary(user.id);

            const beneficiaries = await beneficiaryService.getUserBeneficiaries(user.id);

            expect(beneficiaries).toHaveLength(2);
        });
    });

    describe('getBeneficiary', () => {
        it('should return beneficiary by ID', async () => {
            const created = await TestFactory.createBeneficiary(user.id);

            const beneficiary = await beneficiaryService.getBeneficiary(created.id, user.id);

            expect(beneficiary).toBeDefined();
            expect(beneficiary.id).toBe(created.id);
        });
    });

    describe('updateBeneficiary', () => {
        it('should update beneficiary', async () => {
            const beneficiary = await TestFactory.createBeneficiary(user.id);

            const updated = await beneficiaryService.updateBeneficiary(
                beneficiary.id,
                user.id,
                { firstName: 'Updated' }
            );

            expect(updated.firstName).toBe('Updated');
        });
    });

    describe('deleteBeneficiary', () => {
        it('should delete beneficiary', async () => {
            const beneficiary = await TestFactory.createBeneficiary(user.id);

            await beneficiaryService.deleteBeneficiary(beneficiary.id, user.id);

            const deleted = await prisma.beneficiary.findUnique({
                where: { id: beneficiary.id },
            });

            expect(deleted).toBeNull();
        });
    });
});
