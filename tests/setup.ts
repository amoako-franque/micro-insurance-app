import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

beforeAll(async () => {
    // Clean database before tests
    await prisma.$transaction([
        prisma.claimDocument.deleteMany(),
        prisma.claim.deleteMany(),
        prisma.payment.deleteMany(),
        prisma.policyBeneficiary.deleteMany(),
        prisma.beneficiary.deleteMany(),
        prisma.policy.deleteMany(),
        prisma.quote.deleteMany(),
        prisma.coverageOption.deleteMany(),
        prisma.product.deleteMany(),
        prisma.session.deleteMany(),
        prisma.user.deleteMany(),
    ]);
});

afterAll(async () => {
    await prisma.$disconnect();
});

export { prisma };

