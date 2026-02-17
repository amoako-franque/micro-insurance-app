import { faker } from '@faker-js/faker';
import { prisma } from './setup';
import argon2 from 'argon2';

export class TestFactory {
    /**
     * Create test user
     */
    static async createUser(overrides: any = {}) {
        const hashedPassword = await argon2.hash('Test123!@#');

        return prisma.user.create({
            data: {
                email: overrides.email || faker.internet.email(),
                phoneNumber: overrides.phoneNumber || faker.phone.number('+1##########'),
                password: hashedPassword,
                firstName: overrides.firstName || faker.person.firstName(),
                lastName: overrides.lastName || faker.person.lastName(),
                dateOfBirth: overrides.dateOfBirth || faker.date.past({ years: 30 }),
                country: overrides.country || 'US',
                status: overrides.status || 'ACTIVE',
                emailVerified: overrides.emailVerified !== undefined ? overrides.emailVerified : true,
                ...overrides,
            },
        });
    }

    /**
     * Create test product
     */
    static async createProduct(overrides: any = {}) {
        return prisma.product.create({
            data: {
                name: overrides.name || 'Travel Insurance - Basic',
                type: overrides.type || 'TRAVEL',
                description: overrides.description || 'Comprehensive travel coverage',
                baseRate: overrides.baseRate || 5.0,
                minCoverage: overrides.minCoverage || 1000,
                maxCoverage: overrides.maxCoverage || 100000,
                features: overrides.features || ['Trip cancellation', 'Medical emergencies'],
                isActive: overrides.isActive !== undefined ? overrides.isActive : true,
                ...overrides,
            },
        });
    }

    /**
     * Create coverage option
     */
    static async createCoverageOption(productId: string, overrides: any = {}) {
        return prisma.coverageOption.create({
            data: {
                productId,
                coverageAmount: overrides.coverageAmount || 50000,
                premium: overrides.premium || 75,
                duration: overrides.duration || 14,
                isActive: overrides.isActive !== undefined ? overrides.isActive : true,
                ...overrides,
            },
        });
    }

    /**
     * Create test quote
     */
    static async createQuote(userId: string, productId: string, overrides: any = {}) {
        return prisma.quote.create({
            data: {
                userId,
                productId,
                coverageAmount: overrides.coverageAmount || 50000,
                premium: overrides.premium || 75,
                duration: overrides.duration || 14,
                startDate: overrides.startDate || new Date(),
                endDate: overrides.endDate || new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
                status: overrides.status || 'ACTIVE',
                expiresAt: overrides.expiresAt || new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
                ...overrides,
            },
        });
    }

    /**
     * Create test policy
     */
    static async createPolicy(userId: string, productId: string, overrides: any = {}) {
        return prisma.policy.create({
            data: {
                userId,
                productId,
                policyNumber: overrides.policyNumber || `POL-${Date.now()}`,
                status: overrides.status || 'ACTIVE',
                coverageAmount: overrides.coverageAmount || 50000,
                premium: overrides.premium || 75,
                deductible: overrides.deductible || 100,
                startDate: overrides.startDate || new Date(),
                endDate: overrides.endDate || new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
                autoRenew: overrides.autoRenew !== undefined ? overrides.autoRenew : false,
                ...overrides,
            },
        });
    }

    /**
     * Create test claim
     */
    static async createClaim(userId: string, policyId: string, overrides: any = {}) {
        return prisma.claim.create({
            data: {
                userId,
                policyId,
                claimNumber: overrides.claimNumber || `CLM-${Date.now()}`,
                status: overrides.status || 'SUBMITTED',
                incidentDate: overrides.incidentDate || new Date(),
                incidentDescription: overrides.incidentDescription || 'Test incident',
                claimAmount: overrides.claimAmount || 500,
                ...overrides,
            },
        });
    }

    /**
     * Create test beneficiary
     */
    static async createBeneficiary(userId: string, overrides: any = {}) {
        return prisma.beneficiary.create({
            data: {
                userId,
                firstName: overrides.firstName || faker.person.firstName(),
                lastName: overrides.lastName || faker.person.lastName(),
                relationship: overrides.relationship || 'Spouse',
                dateOfBirth: overrides.dateOfBirth || faker.date.past({ years: 30 }),
                phoneNumber: overrides.phoneNumber || faker.phone.number('+1##########'),
                email: overrides.email || faker.internet.email(),
                ...overrides,
            },
        });
    }

    /**
     * Create test payment
     */
    static async createPayment(userId: string, policyId: string, overrides: any = {}) {
        return prisma.payment.create({
            data: {
                userId,
                policyId,
                reference: overrides.reference || `PAY-${Date.now()}`,
                amount: overrides.amount || 75,
                status: overrides.status || 'COMPLETED',
                paymentMethod: overrides.paymentMethod || 'card',
                transactionId: overrides.transactionId || `txn_${Date.now()}`,
                ...overrides,
            },
        });
    }
}
