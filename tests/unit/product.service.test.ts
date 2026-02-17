import { ProductService } from '../../src/services/product.service';
import { TestFactory } from '../factories';
import { prisma } from '../setup';

describe('ProductService', () => {
    let productService: ProductService;
    let product: any;

    beforeAll(async () => {
        productService = new ProductService();
        product = await TestFactory.createProduct();
        await TestFactory.createCoverageOption(product.id);
    });

    afterAll(async () => {
        await prisma.coverageOption.deleteMany();
        await prisma.product.deleteMany();
    });

    describe('getAllProducts', () => {
        it('should return all active products', async () => {
            const products = await productService.getAllProducts();

            expect(products).toBeInstanceOf(Array);
            expect(products.length).toBeGreaterThan(0);
            expect(products.every(p => p.isActive)).toBe(true);
        });

        it('should filter products by type', async () => {
            const products = await productService.getAllProducts('TRAVEL');

            expect(products.every(p => p.type === 'TRAVEL')).toBe(true);
        });
    });

    describe('getProduct', () => {
        it('should return product by ID', async () => {
            const foundProduct = await productService.getProduct(product.id);

            expect(foundProduct).toBeDefined();
            expect(foundProduct.id).toBe(product.id);
        });

        it('should throw error for non-existent product', async () => {
            await expect(
                productService.getProduct('non-existent-id')
            ).rejects.toThrow('Product not found');
        });
    });

    describe('getProductCoverage', () => {
        it('should return coverage options', async () => {
            const coverage = await productService.getProductCoverage(product.id);

            expect(coverage).toBeInstanceOf(Array);
            expect(coverage.length).toBeGreaterThan(0);
        });
    });
});
