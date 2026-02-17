import { prisma } from '../config/database';
import { NotFoundError, ValidationError } from '../middleware/errorHandler';
import logger from '../config/logger';
import { Prisma } from '@prisma/client';

export interface CreateBeneficiaryInput {
  firstName: string;
  lastName: string;
  relationship: string;
  dateOfBirth: Date;
  phoneNumber?: string;
  email?: string;
}

export interface UpdateBeneficiaryInput {
  firstName?: string;
  lastName?: string;
  relationship?: string;
  dateOfBirth?: Date;
  phoneNumber?: string;
  email?: string;
}

export class BeneficiaryService {
  /**
   * Create a new beneficiary
   */
  async createBeneficiary(input: CreateBeneficiaryInput, userId: string, ipAddress?: string) {
    // Validate date of birth (must be in the past)
    if (input.dateOfBirth >= new Date()) {
      throw new ValidationError('Date of birth must be in the past');
    }

    // Validate relationship
    const validRelationships = [
      'SPOUSE',
      'CHILD',
      'PARENT',
      'SIBLING',
      'OTHER',
      'PARTNER',
      'DEPENDENT',
    ];
    if (!validRelationships.includes(input.relationship.toUpperCase())) {
      throw new ValidationError(
        `Invalid relationship. Valid relationships: ${validRelationships.join(', ')}`
      );
    }

    // Validate email format if provided
    if (input.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)) {
      throw new ValidationError('Invalid email format');
    }

    // Validate phone number format if provided (basic validation)
    if (input.phoneNumber && input.phoneNumber.length < 10) {
      throw new ValidationError('Phone number must be at least 10 characters');
    }

    // Create beneficiary
    const beneficiary = await prisma.beneficiary.create({
      data: {
        userId,
        firstName: input.firstName,
        lastName: input.lastName,
        relationship: input.relationship.toUpperCase(),
        dateOfBirth: input.dateOfBirth,
        phoneNumber: input.phoneNumber,
        email: input.email,
      },
      include: {
        policies: {
          include: {
            policy: {
              select: {
                id: true,
                policyNumber: true,
                status: true,
              },
            },
          },
        },
      },
    });

    // Audit log
    await this.auditLog(
      userId,
      'CREATE_BENEFICIARY',
      {
        beneficiaryId: beneficiary.id,
        firstName: beneficiary.firstName,
        lastName: beneficiary.lastName,
        relationship: beneficiary.relationship,
      },
      'Beneficiary',
      beneficiary.id,
      ipAddress
    );

    logger.info('Beneficiary created', {
      beneficiaryId: beneficiary.id,
      userId,
      relationship: beneficiary.relationship,
    });

    return beneficiary;
  }

  /**
   * Get beneficiary by ID
   */
  async getBeneficiary(beneficiaryId: string, userId?: string) {
    const beneficiary = await prisma.beneficiary.findUnique({
      where: { id: beneficiaryId },
      include: {
        policies: {
          include: {
            policy: {
              select: {
                id: true,
                policyNumber: true,
                status: true,
                coverageAmount: true,
                startDate: true,
                endDate: true,
              },
            },
          },
        },
      },
    });

    if (!beneficiary) {
      throw new NotFoundError('Beneficiary not found');
    }

    // If userId provided, verify ownership
    if (userId && beneficiary.userId !== userId) {
      throw new NotFoundError('Beneficiary not found');
    }

    return beneficiary;
  }

  /**
   * Get all beneficiaries for a user
   */
  async getUserBeneficiaries(userId: string) {
    const beneficiaries = await prisma.beneficiary.findMany({
      where: { userId },
      include: {
        policies: {
          include: {
            policy: {
              select: {
                id: true,
                policyNumber: true,
                status: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return beneficiaries;
  }

  /**
   * Update beneficiary
   */
  async updateBeneficiary(
    beneficiaryId: string,
    input: UpdateBeneficiaryInput,
    userId: string,
    ipAddress?: string
  ) {
    // Verify beneficiary exists and belongs to user
    const existing = await prisma.beneficiary.findUnique({
      where: { id: beneficiaryId },
    });

    if (!existing) {
      throw new NotFoundError('Beneficiary not found');
    }

    if (existing.userId !== userId) {
      throw new NotFoundError('Beneficiary not found');
    }

    // Validate date of birth if provided
    if (input.dateOfBirth && input.dateOfBirth >= new Date()) {
      throw new ValidationError('Date of birth must be in the past');
    }

    // Validate relationship if provided
    if (input.relationship) {
      const validRelationships = [
        'SPOUSE',
        'CHILD',
        'PARENT',
        'SIBLING',
        'OTHER',
        'PARTNER',
        'DEPENDENT',
      ];
      if (!validRelationships.includes(input.relationship.toUpperCase())) {
        throw new ValidationError(
          `Invalid relationship. Valid relationships: ${validRelationships.join(', ')}`
        );
      }
    }

    // Validate email format if provided
    if (input.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)) {
      throw new ValidationError('Invalid email format');
    }

    // Validate phone number format if provided
    if (input.phoneNumber && input.phoneNumber.length < 10) {
      throw new ValidationError('Phone number must be at least 10 characters');
    }

    // Prepare update data
    const updateData: Prisma.BeneficiaryUpdateInput = {};

    if (input.firstName) updateData.firstName = input.firstName;
    if (input.lastName) updateData.lastName = input.lastName;
    if (input.relationship) updateData.relationship = input.relationship.toUpperCase();
    if (input.dateOfBirth) updateData.dateOfBirth = input.dateOfBirth;
    if (input.phoneNumber !== undefined) updateData.phoneNumber = input.phoneNumber;
    if (input.email !== undefined) updateData.email = input.email;

    // Update beneficiary
    const updated = await prisma.beneficiary.update({
      where: { id: beneficiaryId },
      data: updateData,
      include: {
        policies: {
          include: {
            policy: {
              select: {
                id: true,
                policyNumber: true,
                status: true,
              },
            },
          },
        },
      },
    });

    // Audit log
    await this.auditLog(
      userId,
      'UPDATE_BENEFICIARY',
      {
        beneficiaryId,
        changes: input,
      },
      'Beneficiary',
      beneficiaryId,
      ipAddress
    );

    logger.info('Beneficiary updated', {
      beneficiaryId,
      userId,
    });

    return updated;
  }

  /**
   * Delete beneficiary
   */
  async deleteBeneficiary(beneficiaryId: string, userId: string, ipAddress?: string) {
    // Verify beneficiary exists and belongs to user
    const beneficiary = await prisma.beneficiary.findUnique({
      where: { id: beneficiaryId },
      include: {
        policies: {
          include: {
            policy: {
              select: {
                id: true,
                policyNumber: true,
                status: true,
              },
            },
          },
        },
      },
    });

    if (!beneficiary) {
      throw new NotFoundError('Beneficiary not found');
    }

    if (beneficiary.userId !== userId) {
      throw new NotFoundError('Beneficiary not found');
    }

    // Check if beneficiary is linked to any active policies
    const activePolicies = beneficiary.policies.filter(
      (pb) => pb.policy.status === 'ACTIVE'
    );

    if (activePolicies.length > 0) {
      throw new ValidationError(
        `Cannot delete beneficiary. They are linked to ${activePolicies.length} active policy/policies. Please remove them from policies first.`
      );
    }

    // Delete beneficiary (cascade will handle PolicyBeneficiary records)
    await prisma.beneficiary.delete({
      where: { id: beneficiaryId },
    });

    // Audit log
    await this.auditLog(
      userId,
      'DELETE_BENEFICIARY',
      {
        beneficiaryId,
        firstName: beneficiary.firstName,
        lastName: beneficiary.lastName,
      },
      'Beneficiary',
      beneficiaryId,
      ipAddress
    );

    logger.info('Beneficiary deleted', {
      beneficiaryId,
      userId,
    });

    return { success: true, message: 'Beneficiary deleted successfully' };
  }

  /**
   * Get beneficiaries linked to a policy
   */
  async getPolicyBeneficiaries(policyId: string, userId: string) {
    // Verify policy exists and belongs to user
    const policy = await prisma.policy.findUnique({
      where: { id: policyId },
    });

    if (!policy) {
      throw new NotFoundError('Policy not found');
    }

    if (policy.userId !== userId) {
      throw new NotFoundError('Policy not found');
    }

    // Get beneficiaries linked to this policy
    const policyBeneficiaries = await prisma.policyBeneficiary.findMany({
      where: { policyId },
      include: {
        beneficiary: true,
      },
      orderBy: { percentage: 'desc' },
    });

    return policyBeneficiaries.map((pb) => ({
      ...pb.beneficiary,
      percentage: pb.percentage,
    }));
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

