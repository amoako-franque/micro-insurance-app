import {
    DeleteObjectCommand,
    HeadObjectCommand,
    PutObjectCommand,
    S3Client
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { mockClient } from 'aws-sdk-client-mock';
import 'aws-sdk-client-mock-jest';
import config from '../../src/config';
import { s3Service } from '../../src/services/s3.service';

// Mock S3 Client
const s3Mock = mockClient(S3Client);

// Mock getSignedUrl
jest.mock('@aws-sdk/s3-request-presigner', () => ({
    getSignedUrl: jest.fn(),
}));

describe('S3Service', () => {
    beforeEach(() => {
        s3Mock.reset();
        jest.clearAllMocks();

        // Mock config
        config.aws.s3Bucket = 'test-bucket';
        config.aws.region = 'us-east-1';
        config.aws.accessKeyId = 'test-key';
        config.aws.secretAccessKey = 'test-secret';

        // Re-initialize service to pick up config mocks if needed
        // Note: In a real scenario, we might need a way to re-init the service
        // or mock the config before the service is imported.
        // For this test, assuming the singleton reads config on instantiation
        // might require us to mock the config module before importing the service.
        // However, since we imported s3Service already, let's assume we can rely on 
        // mocked client behavior essentially.
        // *Correction*: The service initializes S3Client in constructor. 
        // Since it's a singleton exported as `const s3Service = new S3Service()`, 
        // checking `isConfigured` might return false if we mock config after import 
        // IF the real config was empty.
        // BUT, we are mocking the `S3Client` prototype methods via `aws-sdk-client-mock`, 
        // so effectively we are intercepting calls.

        // To properly test "isConfigured", we might need to look at how the service is structured.
        // It checks `if (config.aws.accessKeyId...)` in constructor.
        // If we want to test "not configured", we have a problem with the singleton pattern 
        // unless we can re-instantiate or modify the private client property (via any).
    });

    it('should be defined', () => {
        expect(s3Service).toBeDefined();
    });

    describe('uploadFile', () => {
        it('should upload file successfully', async () => {
            s3Mock.on(PutObjectCommand).resolves({
                ETag: '"test-etag"',
            });

            // Force client to exist (hack for singleton testing if needed)
            (s3Service as any).client = new S3Client({});

            const result = await s3Service.uploadFile({
                buffer: Buffer.from('test content'),
                key: 'test-file.txt',
                mimeType: 'text/plain',
            });

            expect(result).toEqual({
                key: 'test-file.txt',
                bucket: 'test-bucket',
                url: 'https://test-bucket.s3.us-east-1.amazonaws.com/test-file.txt',
                etag: '"test-etag"',
            });

            expect(s3Mock).toHaveReceivedCommand(PutObjectCommand);
        });

        it('should return simulated response if client is not configured', async () => {
            // Force client to be null
            (s3Service as any).client = null;

            const result = await s3Service.uploadFile({
                buffer: Buffer.from('test content'),
                key: 'test-file.txt',
                mimeType: 'text/plain',
            });

            expect(result.url).toBe('/uploads/test-file.txt');
        });
    });

    describe('getSignedDownloadUrl', () => {
        it('should generate signed url', async () => {
            (s3Service as any).client = new S3Client({});
            (getSignedUrl as jest.Mock).mockResolvedValue('https://signed-url.com');

            const url = await s3Service.getSignedDownloadUrl('test-key');

            expect(url).toBe('https://signed-url.com');
            expect(getSignedUrl).toHaveBeenCalled();
        });
    });

    describe('deleteFile', () => {
        it('should delete file successfully', async () => {
            (s3Service as any).client = new S3Client({});
            s3Mock.on(DeleteObjectCommand).resolves({});

            await s3Service.deleteFile('test-key');

            expect(s3Mock).toHaveReceivedCommand(DeleteObjectCommand);
        });
    });

    describe('fileExists', () => {
        it('should return true if file exists', async () => {
            (s3Service as any).client = new S3Client({});
            s3Mock.on(HeadObjectCommand).resolves({});

            const exists = await s3Service.fileExists('test-key');
            expect(exists).toBe(true);
        });

        it('should return false if file does not exist', async () => {
            (s3Service as any).client = new S3Client({});
            s3Mock.on(HeadObjectCommand).rejects({ name: 'NotFound' });

            const exists = await s3Service.fileExists('test-key');
            expect(exists).toBe(false);
        });
    });
});
