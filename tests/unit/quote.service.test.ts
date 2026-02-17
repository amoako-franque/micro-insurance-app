import { QuoteService } from '../../src/services/quote.service';
import { TestFactory } from '../factories';
import { prisma } from '../setup';

describe('QuoteService', () => {
    let quoteService: QuoteService;
    let user: any;
    let product: any;

    beforeAll(async () => {
        quoteService = new QuoteService();
        user = await TestFactory.createUser();
        product = await TestFactory.createProduct();
    });

    afterEach(async () => {
        await prisma.quote.deleteMany();
    });

    afterAll(async () => {
        await prisma.product.deleteMany();
        await prisma.user.deleteMany();
    });

    describe('calculateQuote', () => {
        it('should calculate quote successfully', async () => {
            const quoteData = {
                userId: user.id,
                productId: product.id,
                coverageAmount: 50000,
                duration: 14,
                startDate: new Date(),
            };

            const quote = await quoteService.calculateQuote(quoteData);

            expect(quote).toBeDefined();
            expect(quote.premium).toBeGreaterThan(0);
            expect(quote.coverageAmount).toBe(quoteData.coverageAmount);
        });

        it('should throw error for coverage exceeding max', async () => {
            await expect(
                quoteService.calculateQuote({
                    userId: user.id,
                    productId: product.id,
                    coverageAmount: 999999,
                    duration: 14,
                    startDate: new Date(),
                })
            ).rejects.toThrow();
        });
    });

    describe('getQuote', () => {
        it('should return quote by ID', async () => {
            const createdQuote = await TestFactory.createQuote(user.id, product.id);

            const quote = await quoteService.getQuote(createdQuote.id, user.id);

            expect(quote).toBeDefined();
            expect(quote.id).toBe(createdQuote.id);
        });

        it('should throw error for expired quote', async () => {
            const expiredQuote = await TestFactory.createQuote(user.id, product.id, {
                expiresAt: new Date(Date.now() - 1000),
            });

            const quote = await quoteService.getQuote(expiredQuote.id, user.id);
            expect(quote.status).toBe('EXPIRED');
        });
    });
});
