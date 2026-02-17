import {
    DeleteObjectCommand,
    GetObjectCommand,
    HeadObjectCommand,
    PutObjectCommand,
    S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import config from '../config';
import logger from '../config/logger';

/**
 * S3 Service for file storage operations
 * @see https://docs.aws.amazon.com/sdk-for-javascript/v3/developer-guide/javascript_s3_code_examples.html
 */
class S3Service {
    private client: S3Client | null = null;
    private bucket: string;
    private region: string;

    constructor() {
        this.bucket = config.aws.s3Bucket;
        this.region = config.aws.region;

        // Only initialize if AWS credentials are configured
        if (config.aws.accessKeyId && config.aws.secretAccessKey) {
            this.client = new S3Client({
                region: this.region,
                credentials: {
                    accessKeyId: config.aws.accessKeyId,
                    secretAccessKey: config.aws.secretAccessKey,
                },
            });
            logger.info('S3 client initialized', { bucket: this.bucket, region: this.region });
        } else {
            logger.warn('AWS credentials not configured. S3 uploads will be simulated.');
        }
    }

    /**
     * Check if S3 is configured and available
     */
    isConfigured(): boolean {
        return this.client !== null;
    }

    /**
     * Upload a file to S3
     */
    async uploadFile(params: {
        buffer: Buffer;
        key: string;
        mimeType: string;
        metadata?: Record<string, string>;
    }): Promise<{
        key: string;
        bucket: string;
        url: string;
        etag?: string;
    }> {
        const { buffer, key, mimeType, metadata } = params;

        if (!this.client) {
            // Return simulated response if S3 is not configured
            logger.warn('S3 not configured. Returning simulated upload response.', { key });
            return {
                key,
                bucket: this.bucket,
                url: `/uploads/${key}`, // Local placeholder URL
            };
        }

        try {
            const command = new PutObjectCommand({
                Bucket: this.bucket,
                Key: key,
                Body: buffer,
                ContentType: mimeType,
                Metadata: metadata,
            });

            const result = await this.client.send(command);

            const url = `https://${this.bucket}.s3.${this.region}.amazonaws.com/${key}`;

            logger.info('File uploaded to S3', {
                key,
                bucket: this.bucket,
                size: buffer.length,
                etag: result.ETag,
            });

            return {
                key,
                bucket: this.bucket,
                url,
                etag: result.ETag,
            };
        } catch (error) {
            logger.error('S3 upload failed', { error, key });
            throw error;
        }
    }

    /**
     * Generate a presigned URL for downloading a file
     */
    async getSignedDownloadUrl(key: string, expiresInSeconds: number = 3600): Promise<string> {
        if (!this.client) {
            // Return placeholder URL if S3 is not configured
            logger.warn('S3 not configured. Returning placeholder URL.', { key });
            return `/uploads/${key}`;
        }

        try {
            const command = new GetObjectCommand({
                Bucket: this.bucket,
                Key: key,
            });

            const signedUrl = await getSignedUrl(this.client, command, {
                expiresIn: expiresInSeconds,
            });

            logger.debug('Generated signed download URL', { key, expiresIn: expiresInSeconds });

            return signedUrl;
        } catch (error) {
            logger.error('Failed to generate signed URL', { error, key });
            throw error;
        }
    }

    /**
     * Generate a presigned URL for uploading a file directly
     */
    async getSignedUploadUrl(
        key: string,
        mimeType: string,
        expiresInSeconds: number = 3600
    ): Promise<string> {
        if (!this.client) {
            logger.warn('S3 not configured. Cannot generate upload URL.');
            throw new Error('S3 is not configured');
        }

        try {
            const command = new PutObjectCommand({
                Bucket: this.bucket,
                Key: key,
                ContentType: mimeType,
            });

            const signedUrl = await getSignedUrl(this.client, command, {
                expiresIn: expiresInSeconds,
            });

            logger.debug('Generated signed upload URL', { key, mimeType, expiresIn: expiresInSeconds });

            return signedUrl;
        } catch (error) {
            logger.error('Failed to generate signed upload URL', { error, key });
            throw error;
        }
    }

    /**
     * Delete a file from S3
     */
    async deleteFile(key: string): Promise<void> {
        if (!this.client) {
            logger.warn('S3 not configured. Skipping delete operation.', { key });
            return;
        }

        try {
            const command = new DeleteObjectCommand({
                Bucket: this.bucket,
                Key: key,
            });

            await this.client.send(command);

            logger.info('File deleted from S3', { key, bucket: this.bucket });
        } catch (error) {
            logger.error('S3 delete failed', { error, key });
            throw error;
        }
    }

    /**
     * Check if a file exists in S3
     */
    async fileExists(key: string): Promise<boolean> {
        if (!this.client) {
            logger.warn('S3 not configured. Cannot check file existence.', { key });
            return false;
        }

        try {
            const command = new HeadObjectCommand({
                Bucket: this.bucket,
                Key: key,
            });

            await this.client.send(command);
            return true;
        } catch (error: unknown) {
            if ((error as { name?: string })?.name === 'NotFound') {
                return false;
            }
            throw error;
        }
    }

    /**
     * Get the public URL for a file (without signing)
     * Only works for publicly accessible buckets/objects
     */
    getPublicUrl(key: string): string {
        return `https://${this.bucket}.s3.${this.region}.amazonaws.com/${key}`;
    }
}

// Export singleton instance
export const s3Service = new S3Service();
export default s3Service;
