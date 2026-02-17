import request from 'supertest';
import app from '../../src/app';
import { TestFactory } from '../factories';
import { prisma } from '../setup';

describe('Products E2E Tests', () => {
    let product: any;

    beforeAll(async () => {
        product = await TestFactory.createProduct();
        await TestFactory.createCoverageOption(product.id);
    });

    afterAll(async () => {
        await prisma.coverageOption.deleteMany();
        await prisma.product.deleteMany();
    });

    describe('GET /api/v1/products', () => {
        it('should return all products', async () => {
            const response = await request(app).get('/api/v1/products');

            expect(response.status).toBe(200);
            expect(response.body.success).toBe(true);
            expect(response.body.data.products).toBeInstanceOf(Array);
            expect(response.body.data.products.length).toBeGreaterThan(0);
        });

        it('should filter products by type', async () => {
            const response = await request(app).get('/api/v1/products?type=TRAVEL');

            expect(response.status).toBe(200);
            expect(response.body.data.products.every((p: any) => p.type === 'TRAVEL')).toBe(true);
        });
    });

    describe('GET /api/v1/products/:id', () => {
        it('should return product by ID', async () => {
            const response = await request(app).get(`/api/v1/products/${product.id}`);

            expect(response.status).toBe(200);
            expect(response.body.data.product.id).toBe(product.id);
        });

        it('should return 404 for non-existent product', async () => {
            const response = await request(app).get('/api/v1/products/non-existent-id');

            expect(response.status).toBe(404);
        });
    });

    describe('GET /api/v1/products/:id/coverage', () => {
        it('should return product coverage options', async () => {
            const response = await request(app).get(`/api/v1/products/${product.id}/coverage`);

            expect(response.status).toBe(200);
            expect(response.body.data.coverage).toBeInstanceOf(Array);
        });
    });
});
