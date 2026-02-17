import { PrismaClient, ProductType, Prisma } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
    console.log('Starting database seed...');

    // Create insurance products
    const products = [
        {
            name: 'Travel Insurance - Basic',
            type: ProductType.TRAVEL,
            description: 'Comprehensive travel coverage for your trips',
            baseRate: new Prisma.Decimal(5.00),
            minCoverage: new Prisma.Decimal(1000.00),
            maxCoverage: new Prisma.Decimal(100000.00),
            minDuration: 1,
            maxDuration: 365,
            features: {
                items: [
                    'Trip cancellation',
                    'Medical emergencies',
                    'Lost baggage',
                    'Flight delays',
                ],
            },
            exclusions: {
                items: [
                    'Pre-existing conditions',
                    'High-risk activities',
                ],
            },
            termsUrl: 'https://example.com/terms/travel',
        },
        {
            name: 'Health Top-Up Insurance',
            type: ProductType.HEALTH_TOPUP,
            description: 'Additional health coverage for outpatient care',
            baseRate: new Prisma.Decimal(10.00),
            minCoverage: new Prisma.Decimal(500.00),
            maxCoverage: new Prisma.Decimal(50000.00),
            minDuration: 30,
            maxDuration: 365,
            features: {
                items: [
                    'Outpatient coverage',
                    'Prescription drugs',
                    'Dental care',
                    'Vision care',
                ],
            },
            exclusions: {
                items: [
                    'Cosmetic procedures',
                    'Experimental treatments',
                ],
            },
            termsUrl: 'https://example.com/terms/health',
        },
        {
            name: 'Device Insurance',
            type: ProductType.DEVICE,
            description: 'Protection for your smartphones, laptops, and tablets',
            baseRate: new Prisma.Decimal(3.00),
            minCoverage: new Prisma.Decimal(100.00),
            maxCoverage: new Prisma.Decimal(5000.00),
            minDuration: 30,
            maxDuration: 365,
            features: {
                items: [
                    'Accidental damage',
                    'Theft protection',
                    'Liquid damage',
                    'Screen replacement',
                ],
            },
            exclusions: {
                items: [
                    'Intentional damage',
                    'Wear and tear',
                ],
            },
            termsUrl: 'https://example.com/terms/device',
        },
        {
            name: 'Gig Worker Insurance',
            type: ProductType.GIG_WORKER,
            description: 'Liability and income protection for gig workers',
            baseRate: new Prisma.Decimal(15.00),
            minCoverage: new Prisma.Decimal(10000.00),
            maxCoverage: new Prisma.Decimal(500000.00),
            minDuration: 1,
            maxDuration: 30,
            features: {
                items: [
                    'Liability coverage',
                    'Income protection',
                    'Accident coverage',
                    'Equipment protection',
                ],
            },
            exclusions: {
                items: [
                    'Criminal activities',
                    'Intentional harm',
                ],
            },
            termsUrl: 'https://example.com/terms/gig-worker',
        },
    ];

    for (const product of products) {
        await prisma.product.upsert({
            where: { name: product.name },
            update: product,
            create: product,
        });
        console.log(`Created/Updated product: ${product.name}`);
    }

    // Create some risk factors
    const riskFactors = [
        {
            productType: ProductType.TRAVEL,
            factorName: 'destination',
            factorValue: 'US',
            multiplier: new Prisma.Decimal(1.0),
        },
        {
            productType: ProductType.TRAVEL,
            factorName: 'destination',
            factorValue: 'EU',
            multiplier: new Prisma.Decimal(1.2),
        },
        {
            productType: ProductType.TRAVEL,
            factorName: 'destination',
            factorValue: 'ASIA',
            multiplier: new Prisma.Decimal(1.3),
        },
    ];

    for (const factor of riskFactors) {
        await prisma.riskFactor.upsert({
            where: {
                productType_factorName_factorValue: {
                    productType: factor.productType,
                    factorName: factor.factorName,
                    factorValue: factor.factorValue,
                },
            },
            update: factor,
            create: factor,
        });
        console.log(`Created/Updated risk factor: ${factor.factorName} - ${factor.factorValue}`);
    }

    console.log('Database seed completed!');
}

main()
    .catch((e) => {
        console.error('Error seeding database:', e);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
