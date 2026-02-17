import { prisma } from '../config/database';
import { NotFoundError, ValidationError } from '../middleware/errorHandler';
import { PolicyStatus } from '@prisma/client';
import logger from '../config/logger';
import { Decimal } from '@prisma/client/runtime/library';

export interface CreatePolicyFromQuoteInput {
  quoteId: string;
  autoRenew?: boolean;
  beneficiaryIds?: Array<{ beneficiaryId: string; percentage: number }>;
  metadata?: Record<string, unknown>;
}

export interface RenewPolicyInput {
  policyId: string;
  autoRenew?: boolean;
  startDate?: Date;
}

export interface CancelPolicyInput {
  policyId: string;
  reason: string;
}

export interface UpdatePolicyStatusInput {
  policyId: string;
  status: PolicyStatus;
}

export interface ManageBeneficiariesInput {
  policyId: string;
  beneficiaries: Array<{ beneficiaryId: string; percentage: number }>;
}

export class PolicyService {
  /**
   * Generate unique policy number
   * Format: POL-YYYYMMDD-XXXXXX (6 random alphanumeric characters)
   */
  private async generatePolicyNumber(): Promise<string> {
    const date = new Date();
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const datePrefix = `${year}${month}${day}`;

    // Generate random suffix (6 alphanumeric characters)
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let suffix = '';
    for (let i = 0; i < 6; i++) {
      suffix += chars.charAt(Math.floor(Math.random() * chars.length));
    }

    const policyNumber = `POL-${datePrefix}-${suffix}`;

    // Check if policy number already exists (very unlikely but check anyway)
    const existing = await prisma.policy.findUnique({
      where: { policyNumber },
    });

    if (existing) {
      // Recursively generate new number if collision occurs
      return this.generatePolicyNumber();
    }

    return policyNumber;
  }

  /**
   * Create policy from accepted quote
   */
  async createPolicyFromQuote(
    input: CreatePolicyFromQuoteInput,
    userId: string,
    ipAddress?: string
  ) {
    // Get quote with related data
    const quote = await prisma.quote.findUnique({
      where: { id: input.quoteId },
      include: {
        product: true,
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

    if (!quote) {
      throw new NotFoundError('Quote not found');
    }

    if (quote.userId !== userId) {
      throw new NotFoundError('Quote not found');
    }

    if (quote.status !== 'ACCEPTED') {
      throw new ValidationError('Quote must be accepted before creating a policy');
    }

    // Check if policy already exists for this quote
    const existingPolicy = await prisma.policy.findUnique({
      where: { quoteId: input.quoteId },
    });

    if (existingPolicy) {
      throw new ValidationError('Policy already exists for this quote');
    }

    // Validate beneficiaries if provided
    if (input.beneficiaryIds && input.beneficiaryIds.length > 0) {
      const totalPercentage = input.beneficiaryIds.reduce(
        (sum, b) => sum + b.percentage,
        0
      );
      if (totalPercentage !== 100) {
        throw new ValidationError('Beneficiary percentages must sum to 100');
      }

      // Verify all beneficiaries belong to the user
      const beneficiaryIds = input.beneficiaryIds.map((b) => b.beneficiaryId);
      const beneficiaries = await prisma.beneficiary.findMany({
        where: {
          id: { in: beneficiaryIds },
          userId,
        },
      });

      if (beneficiaries.length !== beneficiaryIds.length) {
        throw new ValidationError('One or more beneficiaries not found or do not belong to user');
      }
    }

    // Generate policy number
    const policyNumber = await this.generatePolicyNumber();

    // Calculate deductible (default to 2% of coverage amount, or from product metadata)
    const deductible = quote.metadata && typeof quote.metadata === 'object' && 'deductible' in quote.metadata
      ? new Decimal(quote.metadata.deductible as number)
      : quote.coverageAmount.mul(new Decimal(0.02));

    // Create policy
    const policy = await prisma.policy.create({
      data: {
        userId,
        productId: quote.productId,
        quoteId: input.quoteId,
        policyNumber,
        status: PolicyStatus.PENDING_PAYMENT,
        coverageAmount: quote.coverageAmount,
        premium: quote.premium,
        deductible,
        startDate: quote.startDate,
        endDate: quote.endDate,
        autoRenew: input.autoRenew || false,
        renewalDate: input.autoRenew ? quote.endDate : null,
        metadata: {
          ...input.metadata,
          quoteId: quote.id,
          riskScore: quote.riskScore?.toNumber(),
          quoteMetadata: quote.metadata,
        },
      },
      include: {
        product: {
          select: {
            id: true,
            name: true,
            type: true,
            description: true,
          },
        },
        quote: {
          select: {
            id: true,
            premium: true,
            coverageAmount: true,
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

    // Link beneficiaries if provided
    if (input.beneficiaryIds && input.beneficiaryIds.length > 0) {
      await prisma.policyBeneficiary.createMany({
        data: input.beneficiaryIds.map((b) => ({
          policyId: policy.id,
          beneficiaryId: b.beneficiaryId,
          percentage: b.percentage,
        })),
      });
    }

    await this.auditLog(
      userId,
      'CREATE_POLICY',
      { policyId: policy.id, quoteId: input.quoteId },
      'Policy',
      policy.id,
      ipAddress
    );

    logger.info('Policy created from quote', {
      policyId: policy.id,
      policyNumber: policy.policyNumber,
      userId,
      quoteId: input.quoteId,
    });

    // Fetch policy with beneficiaries
    return this.getPolicyById(policy.id, userId);
  }

  /**
   * Activate a policy (typically after payment confirmation)
   */
  async activatePolicy(policyId: string, userId: string, ipAddress?: string) {
    const policy = await prisma.policy.findUnique({
      where: { id: policyId },
    });

    if (!policy) {
      throw new NotFoundError('Policy not found');
    }

    if (policy.userId !== userId) {
      throw new NotFoundError('Policy not found');
    }

    if (policy.status !== PolicyStatus.PENDING_PAYMENT) {
      throw new ValidationError(
        `Policy cannot be activated. Current status: ${policy.status}`
      );
    }

    // Check if start date is in the future
    const now = new Date();
    if (policy.startDate > now) {
      throw new ValidationError('Policy start date is in the future. Cannot activate yet.');
    }

    const updatedPolicy = await prisma.policy.update({
      where: { id: policyId },
      data: {
        status: PolicyStatus.ACTIVE,
        issuedAt: now,
      },
      include: {
        product: {
          select: {
            id: true,
            name: true,
            type: true,
            description: true,
          },
        },
        quote: {
          select: {
            id: true,
            premium: true,
            coverageAmount: true,
          },
        },
        beneficiaries: {
          include: {
            beneficiary: true,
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

    await this.auditLog(
      userId,
      'ACTIVATE_POLICY',
      { policyId },
      'Policy',
      policyId,
      ipAddress
    );

    logger.info('Policy activated', { policyId, userId });

    return updatedPolicy;
  }

  /**
   * Renew a policy
   */
  async renewPolicy(input: RenewPolicyInput, userId: string, ipAddress?: string) {
    const policy = await prisma.policy.findUnique({
      where: { id: input.policyId },
      include: {
        product: true,
      },
    });

    if (!policy) {
      throw new NotFoundError('Policy not found');
    }

    if (policy.userId !== userId) {
      throw new NotFoundError('Policy not found');
    }

    if (policy.status !== PolicyStatus.ACTIVE && policy.status !== PolicyStatus.EXPIRED) {
      throw new ValidationError(
        `Policy cannot be renewed. Current status: ${policy.status}`
      );
    }

    // Calculate new dates
    const startDate = input.startDate || new Date();
    const duration = Math.floor(
      (policy.endDate.getTime() - policy.startDate.getTime()) / (1000 * 60 * 60 * 24)
    );
    const endDate = new Date(startDate);
    endDate.setDate(endDate.getDate() + duration);

    // Generate new policy number for renewal
    const newPolicyNumber = await this.generatePolicyNumber();

    // Create new policy (renewal)
    const renewedPolicy = await prisma.policy.create({
      data: {
        userId,
        productId: policy.productId,
        policyNumber: newPolicyNumber,
        status: PolicyStatus.PENDING_PAYMENT,
        coverageAmount: policy.coverageAmount,
        premium: policy.premium,
        deductible: policy.deductible,
        startDate,
        endDate,
        autoRenew: input.autoRenew !== undefined ? input.autoRenew : policy.autoRenew,
        renewalDate: input.autoRenew ? endDate : null,
        metadata: {
          ...(policy.metadata as Record<string, unknown>),
          renewedFrom: policy.id,
          originalPolicyNumber: policy.policyNumber,
          renewalDate: new Date().toISOString(),
        },
      },
      include: {
        product: {
          select: {
            id: true,
            name: true,
            type: true,
            description: true,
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

    // Copy beneficiaries from original policy
    const originalBeneficiaries = await prisma.policyBeneficiary.findMany({
      where: { policyId: policy.id },
    });

    if (originalBeneficiaries.length > 0) {
      await prisma.policyBeneficiary.createMany({
        data: originalBeneficiaries.map((b) => ({
          policyId: renewedPolicy.id,
          beneficiaryId: b.beneficiaryId,
          percentage: b.percentage,
        })),
      });
    }

    await this.auditLog(
      userId,
      'RENEW_POLICY',
      { policyId: input.policyId, renewedPolicyId: renewedPolicy.id },
      'Policy',
      renewedPolicy.id,
      ipAddress
    );

    logger.info('Policy renewed', {
      originalPolicyId: policy.id,
      renewedPolicyId: renewedPolicy.id,
      userId,
    });

    return this.getPolicyById(renewedPolicy.id, userId);
  }

  /**
   * Cancel a policy
   */
  async cancelPolicy(input: CancelPolicyInput, userId: string, ipAddress?: string) {
    const policy = await prisma.policy.findUnique({
      where: { id: input.policyId },
    });

    if (!policy) {
      throw new NotFoundError('Policy not found');
    }

    if (policy.userId !== userId) {
      throw new NotFoundError('Policy not found');
    }

    if (policy.status === PolicyStatus.CANCELLED) {
      throw new ValidationError('Policy is already cancelled');
    }

    if (policy.status === PolicyStatus.EXPIRED) {
      throw new ValidationError('Cannot cancel an expired policy');
    }

    if (!input.reason || input.reason.trim().length === 0) {
      throw new ValidationError('Cancellation reason is required');
    }

    const updatedPolicy = await prisma.policy.update({
      where: { id: input.policyId },
      data: {
        status: PolicyStatus.CANCELLED,
        cancelledAt: new Date(),
        cancellationReason: input.reason,
        autoRenew: false, // Disable auto-renewal on cancellation
      },
      include: {
        product: {
          select: {
            id: true,
            name: true,
            type: true,
            description: true,
          },
        },
        quote: {
          select: {
            id: true,
            premium: true,
            coverageAmount: true,
          },
        },
        beneficiaries: {
          include: {
            beneficiary: true,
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

    await this.auditLog(
      userId,
      'CANCEL_POLICY',
      { policyId: input.policyId, reason: input.reason },
      'Policy',
      input.policyId,
      ipAddress
    );

    logger.info('Policy cancelled', {
      policyId: input.policyId,
      userId,
      reason: input.reason,
    });

    return updatedPolicy;
  }

  /**
   * Update policy status (admin/underwriter only)
   */
  async updatePolicyStatus(
    input: UpdatePolicyStatusInput,
    userId: string,
    ipAddress?: string
  ) {
    const policy = await prisma.policy.findUnique({
      where: { id: input.policyId },
    });

    if (!policy) {
      throw new NotFoundError('Policy not found');
    }

    // Validate status transition
    const validTransitions: Record<PolicyStatus, PolicyStatus[]> = {
      [PolicyStatus.PENDING_PAYMENT]: [PolicyStatus.ACTIVE, PolicyStatus.CANCELLED],
      [PolicyStatus.ACTIVE]: [PolicyStatus.EXPIRED, PolicyStatus.CANCELLED, PolicyStatus.SUSPENDED],
      [PolicyStatus.EXPIRED]: [PolicyStatus.ACTIVE], // Can reactivate expired policies
      [PolicyStatus.CANCELLED]: [], // Cannot transition from cancelled
      [PolicyStatus.SUSPENDED]: [PolicyStatus.ACTIVE, PolicyStatus.CANCELLED],
    };

    const allowedStatuses = validTransitions[policy.status];
    if (!allowedStatuses.includes(input.status)) {
      throw new ValidationError(
        `Cannot transition from ${policy.status} to ${input.status}`
      );
    }

    const updateData: {
      status: PolicyStatus;
      issuedAt?: Date;
      cancelledAt?: Date;
      cancellationReason?: string;
    } = {
      status: input.status,
    };

    if (input.status === PolicyStatus.ACTIVE && !policy.issuedAt) {
      updateData.issuedAt = new Date();
    }

    if (input.status === PolicyStatus.CANCELLED) {
      updateData.cancelledAt = new Date();
      updateData.cancellationReason = 'Status updated by administrator';
    }

    const updatedPolicy = await prisma.policy.update({
      where: { id: input.policyId },
      data: updateData,
      include: {
        product: {
          select: {
            id: true,
            name: true,
            type: true,
            description: true,
          },
        },
        quote: {
          select: {
            id: true,
            premium: true,
            coverageAmount: true,
          },
        },
        beneficiaries: {
          include: {
            beneficiary: true,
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

    await this.auditLog(
      userId,
      'UPDATE_POLICY_STATUS',
      { policyId: input.policyId, oldStatus: policy.status, newStatus: input.status },
      'Policy',
      input.policyId,
      ipAddress
    );

    logger.info('Policy status updated', {
      policyId: input.policyId,
      oldStatus: policy.status,
      newStatus: input.status,
      userId,
    });

    return updatedPolicy;
  }

  /**
   * Get policy by ID
   */
  async getPolicyById(policyId: string, userId?: string) {
    const policy = await prisma.policy.findUnique({
      where: { id: policyId },
      include: {
        product: {
          select: {
            id: true,
            name: true,
            type: true,
            description: true,
            features: true,
            exclusions: true,
            termsUrl: true,
          },
        },
        quote: {
          select: {
            id: true,
            premium: true,
            coverageAmount: true,
            riskScore: true,
            metadata: true,
          },
        },
        beneficiaries: {
          include: {
            beneficiary: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                relationship: true,
                dateOfBirth: true,
                phoneNumber: true,
                email: true,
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
        claims: {
          select: {
            id: true,
            claimNumber: true,
            status: true,
            claimAmount: true,
            approvedAmount: true,
            submittedAt: true,
          },
          orderBy: { submittedAt: 'desc' },
          take: 10, // Limit to recent claims
        },
        payments: {
          select: {
            id: true,
            amount: true,
            status: true,
            paymentMethod: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'desc' },
          take: 10, // Limit to recent payments
        },
      },
    });

    if (!policy) {
      throw new NotFoundError('Policy not found');
    }

    // If userId provided, verify ownership (unless admin)
    if (userId && policy.userId !== userId) {
      // Check if user is admin/underwriter
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { role: true },
      });

      if (user?.role !== 'ADMIN' && user?.role !== 'UNDERWRITER') {
        throw new NotFoundError('Policy not found');
      }
    }

    return policy;
  }

  /**
   * Get user's policies
   */
  async getUserPolicies(
    userId: string,
    filters?: { status?: PolicyStatus; productId?: string }
  ) {
    const where: {
      userId: string;
      status?: PolicyStatus;
      productId?: string;
    } = {
      userId,
    };

    if (filters?.status) {
      where.status = filters.status;
    }

    if (filters?.productId) {
      where.productId = filters.productId;
    }

    const policies = await prisma.policy.findMany({
      where,
      include: {
        product: {
          select: {
            id: true,
            name: true,
            type: true,
            description: true,
          },
        },
        quote: {
          select: {
            id: true,
            premium: true,
            coverageAmount: true,
          },
        },
        beneficiaries: {
          include: {
            beneficiary: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                relationship: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return policies;
  }

  /**
   * Manage policy beneficiaries
   */
  async manageBeneficiaries(
    input: ManageBeneficiariesInput,
    userId: string,
    ipAddress?: string
  ) {
    const policy = await prisma.policy.findUnique({
      where: { id: input.policyId },
    });

    if (!policy) {
      throw new NotFoundError('Policy not found');
    }

    if (policy.userId !== userId) {
      throw new NotFoundError('Policy not found');
    }

    // Validate beneficiaries
    if (input.beneficiaries.length === 0) {
      throw new ValidationError('At least one beneficiary is required');
    }

    const totalPercentage = input.beneficiaries.reduce(
      (sum, b) => sum + b.percentage,
      0
    );
    if (totalPercentage !== 100) {
      throw new ValidationError('Beneficiary percentages must sum to 100');
    }

    // Verify all beneficiaries belong to the user
    const beneficiaryIds = input.beneficiaries.map((b) => b.beneficiaryId);
    const beneficiaries = await prisma.beneficiary.findMany({
      where: {
        id: { in: beneficiaryIds },
        userId,
      },
    });

    if (beneficiaries.length !== beneficiaryIds.length) {
      throw new ValidationError('One or more beneficiaries not found or do not belong to user');
    }

    // Remove existing beneficiaries
    await prisma.policyBeneficiary.deleteMany({
      where: { policyId: input.policyId },
    });

    // Add new beneficiaries
    if (input.beneficiaries.length > 0) {
      await prisma.policyBeneficiary.createMany({
        data: input.beneficiaries.map((b) => ({
          policyId: input.policyId,
          beneficiaryId: b.beneficiaryId,
          percentage: b.percentage,
        })),
      });
    }

    await this.auditLog(
      userId,
      'UPDATE_POLICY_BENEFICIARIES',
      { policyId: input.policyId, beneficiaryCount: input.beneficiaries.length },
      'Policy',
      input.policyId,
      ipAddress
    );

    logger.info('Policy beneficiaries updated', {
      policyId: input.policyId,
      userId,
      beneficiaryCount: input.beneficiaries.length,
    });

    return this.getPolicyById(input.policyId, userId);
  }

  /**
   * Get policy by policy number
   */
  async getPolicyByNumber(policyNumber: string, userId?: string) {
    const policy = await prisma.policy.findUnique({
      where: { policyNumber },
      include: {
        product: {
          select: {
            id: true,
            name: true,
            type: true,
            description: true,
          },
        },
        quote: {
          select: {
            id: true,
            premium: true,
            coverageAmount: true,
          },
        },
        beneficiaries: {
          include: {
            beneficiary: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                relationship: true,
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

    if (!policy) {
      throw new NotFoundError('Policy not found');
    }

    // If userId provided, verify ownership (unless admin)
    if (userId && policy.userId !== userId) {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { role: true },
      });

      if (user?.role !== 'ADMIN' && user?.role !== 'UNDERWRITER') {
        throw new NotFoundError('Policy not found');
      }
    }

    return policy;
  }

  /**
   * Audit log helper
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
          entity: entity || 'Policy',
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
