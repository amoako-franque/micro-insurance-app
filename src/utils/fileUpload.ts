import crypto from 'crypto';
import config from '../config';
import logger from '../config/logger';
import { s3Service } from '../services/s3.service';

// Define MulterFile interface for file uploads
export interface MulterFile {
  fieldname?: string;
  originalname: string;
  encoding?: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
  destination?: string;
  filename?: string;
  path?: string;
}

export interface FileUploadResult {
  fileUrl: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  fileHash: string;
  storageProvider: string;
  storageBucket?: string;
  storagePath?: string;
}

/**
 * Validate uploaded file
 */
export const validateFile = (
  file: MulterFile | undefined
): { valid: boolean; error?: string } => {
  if (!file) {
    return { valid: false, error: 'No file provided' };
  }

  // Check file size
  if (file.size > config.upload.maxFileSize) {
    return {
      valid: false,
      error: `File size exceeds maximum allowed size of ${Math.round(config.upload.maxFileSize / 1024 / 1024)}MB`,
    };
  }

  // Check file type
  if (file.mimetype && !config.upload.allowedFileTypes.includes(file.mimetype)) {
    return {
      valid: false,
      error: `File type not allowed. Allowed types: ${config.upload.allowedFileTypes.join(', ')}`,
    };
  }

  return { valid: true };
};

/**
 * Calculate file hash for integrity verification
 */
export const calculateFileHash = (buffer: Buffer): string => {
  return crypto.createHash('sha256').update(buffer).digest('hex');
};

/**
 * Generate unique file name
 */
export const generateFileName = (originalName: string, userId: string, documentType: string): string => {
  const timestamp = Date.now();
  const randomString = crypto.randomBytes(8).toString('hex');
  const extension = originalName.split('.').pop() || '';
  const sanitizedType = documentType.toUpperCase().replace(/[^A-Z0-9]/g, '_');

  return `${userId}/${sanitizedType}_${timestamp}_${randomString}.${extension}`;
};

/**
 * Upload file to storage (S3 or local fallback)
 * Automatically uses S3 when configured, falls back to placeholder URLs otherwise
 */
export const uploadFileToStorage = async (
  file: MulterFile,
  userId: string,
  documentType: string
): Promise<FileUploadResult> => {
  // Validate file
  const validation = validateFile(file);
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  // Calculate file hash
  const fileHash = calculateFileHash(file.buffer);

  // Generate file name
  const fileName = generateFileName(file.originalname, userId, documentType);
  const storagePath = `documents/${fileName}`;

  // Determine storage provider
  const storageProvider = s3Service.isConfigured() ? 's3' : 'local';
  const storageBucket = config.aws.s3Bucket;

  let fileUrl: string;

  if (s3Service.isConfigured()) {
    // Upload to S3
    const result = await s3Service.uploadFile({
      buffer: file.buffer,
      key: storagePath,
      mimeType: file.mimetype,
      metadata: {
        userId,
        documentType,
        originalName: file.originalname,
        fileHash,
      },
    });
    fileUrl = result.url;

    logger.info('File uploaded to S3', {
      userId,
      fileName,
      fileSize: file.size,
      storageProvider,
      bucket: storageBucket,
    });
  } else {
    // Use placeholder URL for local development
    fileUrl = `/uploads/${storagePath}`;

    logger.info('File upload simulated (S3 not configured)', {
      userId,
      fileName,
      fileSize: file.size,
      storageProvider,
    });
  }

  return {
    fileUrl,
    fileName: file.originalname,
    fileSize: file.size,
    mimeType: file.mimetype,
    fileHash,
    storageProvider,
    storageBucket,
    storagePath,
  };
};

/**
 * Delete file from storage
 */
export const deleteFileFromStorage = async (storagePath: string): Promise<void> => {
  if (s3Service.isConfigured()) {
    await s3Service.deleteFile(storagePath);
    logger.info('File deleted from S3', { storagePath });
  } else {
    logger.warn('S3 not configured. File deletion skipped.', { storagePath });
  }
};

/**
 * Get download URL for a file (presigned URL for S3, placeholder for local)
 */
export const getFileDownloadUrl = async (
  storagePath: string,
  expiresInSeconds: number = 3600
): Promise<string> => {
  if (s3Service.isConfigured()) {
    return await s3Service.getSignedDownloadUrl(storagePath, expiresInSeconds);
  }
  return `/uploads/${storagePath}`;
};
