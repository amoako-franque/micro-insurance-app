import { prisma } from '../config/database';
import { NotFoundError, ValidationError } from '../middleware/errorHandler';
import { ClaimStatus, PolicyStatus, Prisma } from '@prisma/client';
import logger from '../config/logger';
import { Decimal } from '@prisma/client/runtime/library';
import { uploadFileToStorage } from '../utils/fileUpload';
import config from '../config';

export interface CreateClaimInput {
  policyId: string;
  incidentDate: Date;
  incidentDescription: string;
  claimAmount: number;
  metadata?: Record<string, unknown>;
}

export interface UpdateClaimStatusInput {
  status: ClaimStatus;
  approvedAmount?: number;
  rejectionReason?: string;
}

export interface UploadClaimDocumentInput {
  claimId: string;
  documentType: string;
  file: {
    buffer: Buffer;
    originalname: string;
    mimetype: string;
    size: number;
  };
}

export class ClaimsService {
  constructor() {
    // Payment service can be instantiated when needed for payouts
  }

  /**
   * Generate unique claim number
   */
  private generateClaimNumber(): string {
    const timestamp = Date.now().toString(36).toUpperCase();
    const random = Math.random().toString(36).substring(2, 8).toUpperCase();
    return `CLM-${timestamp}-${random}`;
  }

  /**
   * Submit a new claim
   */
  async submitClaim(input: CreateClaimInput, userId: string, ipAddress?: string) {
    // Validate policy
    const policy = await prisma.policy.findUnique({
      where: { id: input.policyId },
      include: {
        product: {
          select: {
            id: true,
            name: true,
            type: true,
          },
        },
      },
    });

    if (!policy) {
      throw new NotFoundError('Policy not found');
    }

    if (policy.userId !== userId) {
      throw new NotFoundError('Policy not found');
    }

    // Verify policy is active
    if (policy.status !== PolicyStatus.ACTIVE) {
      throw new ValidationError(`Cannot submit claim for policy with status: ${policy.status}`);
    }

    // Verify policy hasn't expired
    if (policy.endDate && policy.endDate < new Date()) {
      throw new ValidationError('Cannot submit claim for expired policy');
    }

    // Verify incident date is within policy period
    if (input.incidentDate < policy.startDate) {
      throw new ValidationError('Incident date cannot be before policy start date');
    }

    if (policy.endDate && input.incidentDate > policy.endDate) {
      throw new ValidationError('Incident date cannot be after policy end date');
    }

    // Verify claim amount doesn't exceed coverage
    const claimAmount = new Decimal(input.claimAmount);
    if (claimAmount.greaterThan(policy.coverageAmount)) {
      throw new ValidationError(
        `Claim amount (${claimAmount.toNumber()}) cannot exceed policy coverage (${policy.coverageAmount.toNumber()})`
      );
    }

    // Check for duplicate claims (same incident date and description)
    const existingClaim = await prisma.claim.findFirst({
      where: {
        policyId: input.policyId,
        incidentDate: input.incidentDate,
        incidentDescription: input.incidentDescription,
        status: {
          in: [ClaimStatus.SUBMITTED, ClaimStatus.UNDER_REVIEW, ClaimStatus.APPROVED],
        },
      },
    });

    if (existingClaim) {
      throw new ValidationError('A similar claim has already been submitted for this incident');
    }

    // Create claim
    const claim = await prisma.claim.create({
      data: {
        userId,
        policyId: input.policyId,
        claimNumber: this.generateClaimNumber(),
        status: ClaimStatus.SUBMITTED,
        incidentDate: input.incidentDate,
        incidentDescription: input.incidentDescription,
        claimAmount,
        metadata: input.metadata ? (input.metadata as unknown as Prisma.InputJsonValue) : undefined,
      },
      include: {
        policy: {
          include: {
            product: {
              select: {
                id: true,
                name: true,
                type: true,
              },
            },
          },
        },
        user: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
          },
        },
      },
    });

    // Auto-assess claim if below threshold
    const autoApproveThreshold = new Decimal(config.insurance.autoApproveClaimThreshold);
    if (claimAmount.lessThanOrEqualTo(autoApproveThreshold)) {
      logger.info('Auto-assessing claim below threshold', {
        claimId: claim.id,
        claimAmount: claimAmount.toNumber(),
        threshold: autoApproveThreshold.toNumber(),
      });

      // Perform automated assessment
      const assessmentResult = await this.performAutomatedAssessment(claim.id);
      if (assessmentResult.approved) {
        await this.updateClaimStatus(
          claim.id,
          {
            status: ClaimStatus.APPROVED,
            approvedAmount: assessmentResult.approvedAmount,
          },
          'system',
          ipAddress
        );
      }
    }

    // Audit log
    await this.auditLog(
      userId,
      'SUBMIT_CLAIM',
      {
        claimId: claim.id,
        claimNumber: claim.claimNumber,
        policyId: input.policyId,
        claimAmount: claimAmount.toNumber(),
      },
      'Claim',
      claim.id,
      ipAddress
    );

    logger.info('Claim submitted', {
      claimId: claim.id,
      claimNumber: claim.claimNumber,
      userId,
      policyId: input.policyId,
      claimAmount: claimAmount.toNumber(),
    });

    return claim;
  }

  /**
   * Upload document for a claim
   */
  async uploadClaimDocument(input: UploadClaimDocumentInput, userId: string, ipAddress?: string) {
    // Validate claim
    const claim = await prisma.claim.findUnique({
      where: { id: input.claimId },
    });

    if (!claim) {
      throw new NotFoundError('Claim not found');
    }

    if (claim.userId !== userId) {
      throw new NotFoundError('Claim not found');
    }

    // Verify claim is in a state that allows document upload
    if (claim.status === ClaimStatus.CLOSED || claim.status === ClaimStatus.PAID) {
      throw new ValidationError(`Cannot upload documents for claim with status: ${claim.status}`);
    }

    // Upload file
    const uploadResult = await uploadFileToStorage(input.file, userId, `claim-${input.claimId}`);

    // Create claim document record
    const document = await prisma.claimDocument.create({
      data: {
        claimId: input.claimId,
        documentType: input.documentType,
        documentUrl: uploadResult.fileUrl,
        fileName: uploadResult.fileName,
        fileSize: uploadResult.fileSize,
        mimeType: uploadResult.mimeType,
        fileHash: uploadResult.fileHash,
        storageProvider: uploadResult.storageProvider,
        storageBucket: uploadResult.storageBucket,
        storagePath: uploadResult.storagePath,
      },
    });

    // Audit log
    await this.auditLog(
      userId,
      'UPLOAD_CLAIM_DOCUMENT',
      {
        claimId: input.claimId,
        documentId: document.id,
        documentType: input.documentType,
      },
      'ClaimDocument',
      document.id,
      ipAddress
    );

    logger.info('Claim document uploaded', {
      claimId: input.claimId,
      documentId: document.id,
      documentType: input.documentType,
      userId,
    });

    return document;
  }

  /**
   * Get claim by ID
   */
  async getClaim(claimId: string, userId?: string) {
    const claim = await prisma.claim.findUnique({
      where: { id: claimId },
      include: {
        policy: {
          include: {
            product: {
              select: {
                id: true,
                name: true,
                type: true,
              },
            },
          },
        },
        user: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
          },
        },
        documents: {
          orderBy: { uploadedAt: 'desc' },
        },
      },
    });

    if (!claim) {
      throw new NotFoundError('Claim not found');
    }

    // If userId provided, verify ownership (unless admin/underwriter)
    if (userId && claim.userId !== userId) {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { role: true },
      });

      if (user?.role !== 'ADMIN' && user?.role !== 'UNDERWRITER') {
        throw new NotFoundError('Claim not found');
      }
    }

    return claim;
  }

  /**
   * Get user's claims
   */
  async getUserClaims(
    userId: string,
    filters?: { status?: ClaimStatus; policyId?: string }
  ) {
    const where: {
      userId: string;
      status?: ClaimStatus;
      policyId?: string;
    } = {
      userId,
    };

    if (filters?.status) {
      where.status = filters.status;
    }

    if (filters?.policyId) {
      where.policyId = filters.policyId;
    }

    const claims = await prisma.claim.findMany({
      where,
      include: {
        policy: {
          include: {
            product: {
              select: {
                id: true,
                name: true,
                type: true,
              },
            },
          },
        },
        documents: {
          select: {
            id: true,
            documentType: true,
            fileName: true,
            uploadedAt: true,
          },
          orderBy: { uploadedAt: 'desc' },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return claims;
  }

  /**
   * Update claim status (admin/underwriter only)
   */
  async updateClaimStatus(
    claimId: string,
    input: UpdateClaimStatusInput,
    reviewedBy: string,
    ipAddress?: string
  ) {
    const claim = await prisma.claim.findUnique({
      where: { id: claimId },
      include: {
        policy: true,
      },
    });

    if (!claim) {
      throw new NotFoundError('Claim not found');
    }

    // Validate status transition
    const validTransitions: Record<ClaimStatus, ClaimStatus[]> = {
      [ClaimStatus.SUBMITTED]: [ClaimStatus.UNDER_REVIEW, ClaimStatus.APPROVED, ClaimStatus.REJECTED],
      [ClaimStatus.UNDER_REVIEW]: [ClaimStatus.APPROVED, ClaimStatus.REJECTED],
      [ClaimStatus.APPROVED]: [ClaimStatus.PAID, ClaimStatus.REJECTED],
      [ClaimStatus.REJECTED]: [ClaimStatus.UNDER_REVIEW], // Allow reopening
      [ClaimStatus.PAID]: [ClaimStatus.CLOSED],
      [ClaimStatus.CLOSED]: [],
    };

    const allowedStatuses = validTransitions[claim.status];
    if (!allowedStatuses.includes(input.status)) {
      throw new ValidationError(
        `Cannot transition claim from ${claim.status} to ${input.status}. Allowed transitions: ${allowedStatuses.join(', ')}`
      );
    }

    // Validate approved amount
    if (input.status === ClaimStatus.APPROVED || input.status === ClaimStatus.PAID) {
      if (!input.approvedAmount) {
        throw new ValidationError('Approved amount is required when approving a claim');
      }

      const approvedAmount = new Decimal(input.approvedAmount);
      if (approvedAmount.greaterThan(claim.claimAmount)) {
        throw new ValidationError('Approved amount cannot exceed claim amount');
      }

      if (approvedAmount.lessThanOrEqualTo(0)) {
        throw new ValidationError('Approved amount must be greater than zero');
      }
    }

    // Validate rejection reason
    if (input.status === ClaimStatus.REJECTED && !input.rejectionReason) {
      throw new ValidationError('Rejection reason is required when rejecting a claim');
    }

    // Update claim
    const updateData: Prisma.ClaimUpdateInput = {
      status: input.status,
      reviewedBy,
      reviewedAt: new Date(),
    };

    if (input.approvedAmount) {
      updateData.approvedAmount = new Decimal(input.approvedAmount);
    }

    if (input.status === ClaimStatus.APPROVED) {
      updateData.approvedAt = new Date();
    }

    if (input.status === ClaimStatus.REJECTED) {
      updateData.rejectionReason = input.rejectionReason;
    }

    if (input.status === ClaimStatus.PAID) {
      updateData.paidAt = new Date();
    }

    const updatedClaim = await prisma.claim.update({
      where: { id: claimId },
      data: updateData,
      include: {
        policy: {
          include: {
            product: {
              select: {
                id: true,
                name: true,
                type: true,
              },
            },
          },
        },
        user: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
          },
        },
        documents: {
          orderBy: { uploadedAt: 'desc' },
        },
      },
    });

    // If claim is approved, perform fraud detection
    if (input.status === ClaimStatus.APPROVED) {
      const fraudScore = await this.performFraudDetection(claimId);
      if (fraudScore > 0.7) {
        logger.warn('High fraud risk detected for claim', {
          claimId,
          fraudScore,
        });
        // Could trigger additional review or flag the claim
      }
    }

    // If claim is paid, process payout
    if (input.status === ClaimStatus.PAID && input.approvedAmount) {
      await this.processPayout(claimId, input.approvedAmount, ipAddress);
    }

    // Audit log
    await this.auditLog(
      reviewedBy,
      'UPDATE_CLAIM_STATUS',
      {
        claimId,
        oldStatus: claim.status,
        newStatus: input.status,
        approvedAmount: input.approvedAmount,
        rejectionReason: input.rejectionReason,
      },
      'Claim',
      claimId,
      ipAddress
    );

    logger.info('Claim status updated', {
      claimId,
      oldStatus: claim.status,
      newStatus: input.status,
      reviewedBy,
    });

    return updatedClaim;
  }

  /**
   * Perform automated assessment (basic rules-based)
   */
  private async performAutomatedAssessment(claimId: string): Promise<{
    approved: boolean;
    approvedAmount?: number;
    reason?: string;
  }> {
    const claim = await prisma.claim.findUnique({
      where: { id: claimId },
      include: {
        policy: true,
        documents: true,
      },
    });

    if (!claim) {
      return { approved: false, reason: 'Claim not found' };
    }

    // Basic assessment rules
    const claimAmount = claim.claimAmount.toNumber();
    const autoApproveThreshold = config.insurance.autoApproveClaimThreshold;

    // Rule 1: Amount must be below threshold
    if (claimAmount > autoApproveThreshold) {
      return { approved: false, reason: 'Claim amount exceeds auto-approval threshold' };
    }

    // Rule 2: Must have at least one document
    if (claim.documents.length === 0) {
      return { approved: false, reason: 'No supporting documents provided' };
    }

    // Rule 3: Incident date must be within policy period
    if (claim.incidentDate < claim.policy.startDate) {
      return { approved: false, reason: 'Incident date before policy start' };
    }

    if (claim.policy.endDate && claim.incidentDate > claim.policy.endDate) {
      return { approved: false, reason: 'Incident date after policy end' };
    }

    // If all rules pass, approve with full amount
    return {
      approved: true,
      approvedAmount: claimAmount,
      reason: 'Automated assessment passed',
    };
  }

  /**
   * Perform fraud detection (basic scoring)
   */
  private async performFraudDetection(claimId: string): Promise<number> {
    const claim = await prisma.claim.findUnique({
      where: { id: claimId },
      include: {
        user: {
          include: {
            claims: {
              where: {
                status: {
                  in: [ClaimStatus.APPROVED, ClaimStatus.PAID],
                },
              },
            },
          },
        },
        policy: true,
      },
    });

    if (!claim) {
      return 0;
    }

    let fraudScore = 0;

    // Factor 1: Multiple claims in short period
    const recentClaims = claim.user.claims.filter((c) => {
      const daysDiff = (new Date().getTime() - c.submittedAt.getTime()) / (1000 * 60 * 60 * 24);
      return daysDiff <= 30;
    });

    if (recentClaims.length > 3) {
      fraudScore += 0.3;
    }

    // Factor 2: Claim amount vs policy coverage
    const coverageRatio = claim.claimAmount.toNumber() / claim.policy.coverageAmount.toNumber();
    if (coverageRatio > 0.9) {
      fraudScore += 0.2;
    }

    // Factor 3: Incident date close to policy start
    const daysSincePolicyStart =
      (claim.incidentDate.getTime() - claim.policy.startDate.getTime()) / (1000 * 60 * 60 * 24);
    if (daysSincePolicyStart < 7) {
      fraudScore += 0.2;
    }

    // Factor 4: Missing documents
    const documents = await prisma.claimDocument.findMany({
      where: { claimId },
    });

    if (documents.length === 0) {
      fraudScore += 0.3;
    }

    return Math.min(fraudScore, 1.0);
  }

  /**
   * Process payout for approved claim
   */
  private async processPayout(claimId: string, amount: number, ipAddress?: string) {
    const claim = await prisma.claim.findUnique({
      where: { id: claimId },
      include: {
        user: true,
        policy: true,
      },
    });

    if (!claim) {
      throw new NotFoundError('Claim not found');
    }

    // In a real system, this would initiate a bank transfer or payment
    // For now, we'll just log it
    logger.info('Processing claim payout', {
      claimId,
      userId: claim.userId,
      amount,
    });

    // Could integrate with payment service to process payout
    // await this.paymentService.createPayout({
    //   userId: claim.userId,
    //   amount,
    //   currency: claim.policy.currency,
    //   claimId,
    // });

    // Audit log
    await this.auditLog(
      'system',
      'PROCESS_CLAIM_PAYOUT',
      {
        claimId,
        amount,
        userId: claim.userId,
      },
      'Claim',
      claimId,
      ipAddress
    );
  }

  /**
   * Audit log helper
   */
  private async auditLog(
    userId: string,
    action: string,
    changes: Record<string, unknown>,
    entity: string,
    entityId: string,
    ipAddress?: string
  ) {
    try {
      await prisma.auditLog.create({
        data: {
          userId,
          action,
          entity,
          entityId,
          changes: changes ? (JSON.parse(JSON.stringify(changes)) as Prisma.InputJsonValue) : undefined,
          ipAddress: ipAddress || 'system',
          userAgent: 'system',
        },
      });
    } catch (error) {
      logger.error('Failed to create audit log', { error, userId, action, entity, entityId });
    }
  }
}

