import { prisma } from '../config/database';
import {
  AppError,
  NotFoundError,
  ValidationError,
  ConflictError,
} from '../middleware/errorHandler';
import { KYCStatus } from '@prisma/client';
import logger from '../config/logger';
import crypto from 'crypto';
import config from '../config';

export interface UpdateProfileInput {
  firstName?: string;
  lastName?: string;
  address?: string;
  city?: string;
  state?: string;
  zipCode?: string;
  occupation?: string;
  employmentStatus?: string;
  phoneNumber?: string;
}

export interface ProfileCompletionData {
  completed: boolean;
  percentage: number;
  missingFields: string[];
  requiredFields: {
    personalInfo: boolean;
    contactInfo: boolean;
    employmentInfo: boolean;
    kycDocuments: boolean;
  };
}

export interface KYCDocumentUploadInput {
  documentType: string;
  fileUrl: string;
  fileName: string;
  fileSize: number;
  mimeType?: string;
  storageProvider?: string;
  storageBucket?: string;
  storagePath?: string;
}

export class ProfileService {
  /**
   * Get user profile with completion status
   */
  async getProfile(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        phoneNumber: true,
        firstName: true,
        lastName: true,
        dateOfBirth: true,
        address: true,
        city: true,
        state: true,
        zipCode: true,
        country: true,
        status: true,
        role: true,
        kycStatus: true,
        emailVerified: true,
        phoneVerified: true,
        twoFactorEnabled: true,
        occupation: true,
        employmentStatus: true,
        profileCompleted: true,
        oauthProvider: true,
        lastLoginAt: true,
        createdAt: true,
        updatedAt: true,
        kycDocuments: {
          select: {
            id: true,
            documentType: true,
            status: true,
            createdAt: true,
            verifiedAt: true,
            rejectionReason: true,
          },
          orderBy: {
            createdAt: 'desc',
          },
        },
      },
    });

    if (!user) {
      throw new NotFoundError('User not found');
    }

    // Calculate profile completion
    const completion = this.calculateProfileCompletion(user);

    return {
      ...user,
      profileCompletion: completion,
    };
  }

  /**
   * Update user profile
   */
  async updateProfile(userId: string, data: UpdateProfileInput, ipAddress?: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new NotFoundError('User not found');
    }

    // Validate phone number if provided
    if (data.phoneNumber && data.phoneNumber !== user.phoneNumber) {
      // Check if phone number is already taken
      const existingUser = await prisma.user.findUnique({
        where: { phoneNumber: data.phoneNumber },
      });

      if (existingUser && existingUser.id !== userId) {
        throw new ConflictError('Phone number already registered');
      }
    }

    // Update user profile
    const updatedUser = await prisma.user.update({
      where: { id: userId },
      data: {
        firstName: data.firstName,
        lastName: data.lastName,
        address: data.address,
        city: data.city,
        state: data.state,
        zipCode: data.zipCode,
        occupation: data.occupation,
        employmentStatus: data.employmentStatus,
        ...(data.phoneNumber && {
          phoneNumber: data.phoneNumber,
          phoneVerified: false, // Reset verification if phone changed
          phoneVerificationCode: null,
          phoneVerificationExpiry: null,
        }),
      },
      select: {
        id: true,
        email: true,
        phoneNumber: true,
        firstName: true,
        lastName: true,
        address: true,
        city: true,
        state: true,
        zipCode: true,
        country: true,
        occupation: true,
        employmentStatus: true,
        profileCompleted: true,
        updatedAt: true,
      },
    });

    // Recalculate profile completion
    const fullUser = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        kycDocuments: true,
      },
    });

    if (fullUser) {
      const completion = this.calculateProfileCompletion(fullUser);
      const wasCompleted = fullUser.profileCompleted;
      const isNowCompleted = completion.completed;

      // Update profile completion status
      if (wasCompleted !== isNowCompleted) {
        await prisma.user.update({
          where: { id: userId },
          data: { profileCompleted: isNowCompleted },
        });
      }
    }

    // Audit log
    await this.auditLog(
      userId,
      'UPDATE_PROFILE',
      data as Record<string, unknown>,
      'User',
      userId,
      ipAddress
    );

    logger.info('Profile updated', { userId, fields: Object.keys(data) });

    return updatedUser;
  }

  /**
   * Calculate profile completion percentage
   */
  private calculateProfileCompletion(user: {
    firstName: string | null;
    lastName: string | null;
    dateOfBirth: Date | null;
    country: string | null;
    email: string | null;
    phoneNumber: string | null;
    address: string | null;
    city: string | null;
    occupation: string | null;
    employmentStatus: string | null;
    kycDocuments?: Array<{ status: KYCStatus }>;
  }): ProfileCompletionData {
    const requiredFields = {
      personalInfo: !!(user.firstName && user.lastName && user.dateOfBirth && user.country),
      contactInfo: !!(user.email && user.phoneNumber && user.address && user.city),
      employmentInfo: !!(user.occupation && user.employmentStatus),
      kycDocuments:
        user.kycDocuments?.some(
          (doc: { status: KYCStatus }) => doc.status === KYCStatus.APPROVED
        ) || false,
    };

    const missingFields: string[] = [];
    if (!requiredFields.personalInfo) {
      missingFields.push('firstName', 'lastName', 'dateOfBirth', 'country');
    }
    if (!requiredFields.contactInfo) {
      missingFields.push('email', 'phoneNumber', 'address', 'city');
    }
    if (!requiredFields.employmentInfo) {
      missingFields.push('occupation', 'employmentStatus');
    }
    if (!requiredFields.kycDocuments) {
      missingFields.push('kycDocuments');
    }

    // Calculate percentage
    const totalFields = 4;
    const completedFields = Object.values(requiredFields).filter(Boolean).length;
    const percentage = Math.round((completedFields / totalFields) * 100);

    return {
      completed: percentage === 100,
      percentage,
      missingFields: [...new Set(missingFields)],
      requiredFields,
    };
  }

  /**
   * Upload KYC document
   */
  async uploadKYCDocument(userId: string, input: KYCDocumentUploadInput, ipAddress?: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new NotFoundError('User not found');
    }

    // Validate file type
    const allowedTypes = config.upload.allowedFileTypes;
    if (input.mimeType && !allowedTypes.includes(input.mimeType)) {
      throw new ValidationError(`File type not allowed. Allowed types: ${allowedTypes.join(', ')}`);
    }

    // Validate file size
    const maxSize = config.upload.maxFileSize;
    if (input.fileSize > maxSize) {
      throw new ValidationError(
        `File size exceeds maximum allowed size of ${Math.round(maxSize / 1024 / 1024)}MB`
      );
    }

    // Validate document type
    const validDocumentTypes = [
      'PASSPORT',
      'NATIONAL_ID',
      'DRIVERS_LICENSE',
      'UTILITY_BILL',
      'BANK_STATEMENT',
      'PROOF_OF_ADDRESS',
      'SELFIE',
      'OTHER',
    ];

    if (!validDocumentTypes.includes(input.documentType.toUpperCase())) {
      throw new ValidationError(
        `Invalid document type. Allowed types: ${validDocumentTypes.join(', ')}`
      );
    }

    // Calculate file hash for integrity verification
    // In production, calculate from actual file content
    const fileHash = input.fileUrl
      ? crypto
          .createHash('sha256')
          .update(input.fileUrl + input.fileName)
          .digest('hex')
      : null;

    // Check if user already has a pending document of this type
    const existingDocument = await prisma.kYCDocument.findFirst({
      where: {
        userId,
        documentType: input.documentType.toUpperCase(),
        status: {
          in: [KYCStatus.PENDING, KYCStatus.NOT_STARTED],
        },
      },
    });

    if (existingDocument) {
      // Update existing document
      const updated = await prisma.kYCDocument.update({
        where: { id: existingDocument.id },
        data: {
          documentUrl: input.fileUrl,
          fileName: input.fileName,
          fileSize: input.fileSize,
          mimeType: input.mimeType,
          fileHash,
          storageProvider: input.storageProvider || 's3',
          storageBucket: input.storageBucket,
          storagePath: input.storagePath,
          status: KYCStatus.PENDING,
          verifiedAt: null,
          rejectionReason: null,
        },
      });

      // Update user KYC status if needed
      if (user.kycStatus === KYCStatus.NOT_STARTED) {
        await prisma.user.update({
          where: { id: userId },
          data: { kycStatus: KYCStatus.PENDING },
        });
      }

      await this.auditLog(
        userId,
        'UPDATE_KYC_DOCUMENT',
        { documentType: input.documentType, documentId: updated.id },
        'KYCDocument',
        updated.id,
        ipAddress
      );

      logger.info('KYC document updated', {
        userId,
        documentId: updated.id,
        documentType: input.documentType,
      });

      return updated;
    }

    // Create new document
    const document = await prisma.kYCDocument.create({
      data: {
        userId,
        documentType: input.documentType.toUpperCase(),
        documentUrl: input.fileUrl,
        fileName: input.fileName,
        fileSize: input.fileSize,
        mimeType: input.mimeType,
        fileHash,
        storageProvider: input.storageProvider || 's3',
        storageBucket: input.storageBucket,
        storagePath: input.storagePath,
        status: KYCStatus.PENDING,
      },
    });

    // Update user KYC status
    if (user.kycStatus === KYCStatus.NOT_STARTED) {
      await prisma.user.update({
        where: { id: userId },
        data: { kycStatus: KYCStatus.PENDING },
      });
    }

    await this.auditLog(
      userId,
      'UPLOAD_KYC_DOCUMENT',
      { documentType: input.documentType, documentId: document.id },
      'KYCDocument',
      document.id,
      ipAddress
    );

    logger.info('KYC document uploaded', {
      userId,
      documentId: document.id,
      documentType: input.documentType,
    });

    return document;
  }

  /**
   * Get KYC documents for user
   */
  async getKYCDocuments(userId: string) {
    const documents = await prisma.kYCDocument.findMany({
      where: { userId },
      select: {
        id: true,
        documentType: true,
        fileName: true,
        fileSize: true,
        mimeType: true,
        status: true,
        verifiedAt: true,
        rejectionReason: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    return documents;
  }

  /**
   * Get KYC document by ID
   */
  async getKYCDocument(userId: string, documentId: string) {
    const document = await prisma.kYCDocument.findFirst({
      where: {
        id: documentId,
        userId,
      },
    });

    if (!document) {
      throw new NotFoundError('KYC document not found');
    }

    return document;
  }

  /**
   * Delete KYC document
   */
  async deleteKYCDocument(userId: string, documentId: string, ipAddress?: string) {
    const document = await prisma.kYCDocument.findFirst({
      where: {
        id: documentId,
        userId,
      },
    });

    if (!document) {
      throw new NotFoundError('KYC document not found');
    }

    // Only allow deletion of pending or rejected documents
    if (document.status === KYCStatus.APPROVED) {
      throw new AppError('Cannot delete approved KYC document', 403, 'DOCUMENT_APPROVED');
    }

    await prisma.kYCDocument.delete({
      where: { id: documentId },
    });

    // Check if user has any other KYC documents
    const remainingDocuments = await prisma.kYCDocument.count({
      where: { userId },
    });

    // Update KYC status if no documents remain
    if (remainingDocuments === 0) {
      await prisma.user.update({
        where: { id: userId },
        data: { kycStatus: KYCStatus.NOT_STARTED },
      });
    }

    await this.auditLog(
      userId,
      'DELETE_KYC_DOCUMENT',
      { documentType: document.documentType, documentId },
      'KYCDocument',
      documentId,
      ipAddress
    );

    logger.info('KYC document deleted', { userId, documentId });

    return { message: 'KYC document deleted successfully' };
  }

  /**
   * Get profile completion status
   */
  async getProfileCompletion(userId: string): Promise<ProfileCompletionData> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        kycDocuments: true,
      },
    });

    if (!user) {
      throw new NotFoundError('User not found');
    }

    return this.calculateProfileCompletion(user);
  }

  /**
   * Audit logging helper
   */
  private async auditLog(
    userId: string,
    action: string,
    meta?: Record<string, unknown>,
    entity?: string,
    entityId?: string,
    ipAddress?: string
  ) {
    try {
      await prisma.auditLog.create({
        data: {
          userId,
          action,
          entity: entity || 'User',
          entityId,
          changes: meta ? JSON.stringify(meta) : undefined,
          ipAddress: ipAddress || '',
          userAgent: '',
        },
      });
    } catch (error) {
      // Don't fail the operation if audit log fails
      logger.error('Failed to create audit log', { error, userId, action });
    }
  }
}
