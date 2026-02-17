import { prisma } from '../config/database';
import { NotFoundError, ValidationError } from '../middleware/errorHandler';
import { PaymentStatus, PaymentMethod, Currency, PolicyStatus, Prisma } from '@prisma/client';
import logger from '../config/logger';
import { Decimal } from '@prisma/client/runtime/library';
import { PaymentProviderFactory, PaymentProviderName, WebhookEvent } from './payment/providers';

export interface CreatePaymentInput {
  policyId?: string;
  amount: number;
  currency?: Currency;
  paymentMethod: PaymentMethod;
  provider?: PaymentProviderName; // 'stripe', 'paystack', or 'auto'
  paymentMethodId?: string; // Provider-specific payment method ID
  email?: string; // Required for Paystack
  phone?: string; // Required for mobile money
  metadata?: Record<string, unknown>;
  installmentPlanId?: string;
  callbackUrl?: string; // For Paystack redirect
}

export interface ProcessRefundInput {
  paymentId: string;
  amount?: number; // Partial refund if specified
  reason?: string;
}

export interface CreateInstallmentPlanInput {
  policyId?: string;
  totalAmount: number;
  currency?: Currency;
  installmentCount: number;
  frequency: 'WEEKLY' | 'MONTHLY' | 'QUARTERLY';
  startDate: Date;
}

export class PaymentService {
  /**
   * Generate unique payment reference
   */
  private generatePaymentReference(): string {
    const timestamp = Date.now().toString(36).toUpperCase();
    const random = Math.random().toString(36).substring(2, 8).toUpperCase();
    return `PAY-${timestamp}-${random}`;
  }

  /**
   * Create payment using provider abstraction
   */
  async createPayment(input: CreatePaymentInput, userId: string, ipAddress?: string) {
    // Get user info for email/phone
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, phoneNumber: true },
    });

    if (!user) {
      throw new NotFoundError('User not found');
    }

    // Validate policy if provided
    if (input.policyId) {
      const policy = await prisma.policy.findUnique({
        where: { id: input.policyId },
      });

      if (!policy) {
        throw new NotFoundError('Policy not found');
      }

      if (policy.userId !== userId) {
        throw new NotFoundError('Policy not found');
      }

      // Verify policy is in a state that allows payment
      if (policy.status !== PolicyStatus.PENDING_PAYMENT && policy.status !== PolicyStatus.ACTIVE) {
        throw new ValidationError(`Cannot process payment for policy with status: ${policy.status}`);
      }
    }

    // Validate installment plan if provided
    if (input.installmentPlanId) {
      const plan = await prisma.paymentPlan.findUnique({
        where: { id: input.installmentPlanId },
      });

      if (!plan) {
        throw new NotFoundError('Installment plan not found');
      }

      if (plan.userId !== userId) {
        throw new NotFoundError('Installment plan not found');
      }
    }

    const amount = new Decimal(input.amount);
    const currency = input.currency || Currency.GHS;
    const preferredProvider = input.provider || 'auto';

    // Select payment provider
    const provider = PaymentProviderFactory.selectProvider(preferredProvider, input.paymentMethod, currency);

    if (!provider) {
      throw new ValidationError(
        `No payment provider available for ${input.paymentMethod} payments in ${currency}. Please configure Stripe or Paystack.`
      );
    }

    // Validate email for Paystack (required)
    const email = input.email || user.email;
    if (provider.name === 'paystack' && !email) {
      throw new ValidationError('Email is required for Paystack payments');
    }

    // Create payment record
    const payment = await prisma.payment.create({
      data: {
        userId,
        policyId: input.policyId,
        amount,
        currency,
        status: PaymentStatus.PENDING,
        paymentMethod: input.paymentMethod,
        reference: this.generatePaymentReference(),
        isInstallment: !!input.installmentPlanId,
        installmentPlanId: input.installmentPlanId,
        metadata: {
          ...input.metadata,
          provider: provider.name,
          createdAt: new Date().toISOString(),
          ipAddress,
        } as unknown as Prisma.InputJsonValue,
      },
    });

    // Create payment intent/transaction with provider
    try {
      const paymentIntent = await provider.createPaymentIntent({
        amount: amount.toNumber(),
        currency,
        paymentMethod: input.paymentMethod,
        metadata: {
          paymentId: payment.id,
          userId,
          policyId: input.policyId || '',
          reference: payment.reference,
          ...input.metadata,
        },
        email,
        phone: input.phone || user.phoneNumber || undefined,
        callbackUrl: input.callbackUrl,
      });

      // Update payment with provider transaction details
      const existingMetadata = (payment.metadata as Record<string, unknown>) || {};
      await prisma.payment.update({
        where: { id: payment.id },
        data: {
          transactionId: paymentIntent.transactionId,
          reference: paymentIntent.reference || payment.reference,
          metadata: {
            ...existingMetadata,
            provider: provider.name,
            transactionId: paymentIntent.transactionId,
            clientSecret: paymentIntent.clientSecret,
            authorizationUrl: paymentIntent.authorizationUrl,
            accessCode: paymentIntent.accessCode,
            ...paymentIntent.metadata,
          } as unknown as Prisma.InputJsonValue,
        },
      });

      // Audit log
      await this.auditLog(
        userId,
        'CREATE_PAYMENT',
        {
          paymentId: payment.id,
          amount: amount.toNumber(),
          currency,
          paymentMethod: input.paymentMethod,
          provider: provider.name,
        },
        'Payment',
        payment.id,
        ipAddress
      );

      logger.info('Payment created', {
        paymentId: payment.id,
        userId,
        amount: amount.toNumber(),
        provider: provider.name,
        transactionId: paymentIntent.transactionId,
      });

      return {
        ...payment,
        transactionId: paymentIntent.transactionId,
        clientSecret: paymentIntent.clientSecret,
        authorizationUrl: paymentIntent.authorizationUrl,
        accessCode: paymentIntent.accessCode,
      };
    } catch (error) {
      // Update payment status to failed
      await prisma.payment.update({
        where: { id: payment.id },
        data: {
          status: PaymentStatus.FAILED,
          failureReason: error instanceof Error ? error.message : 'Payment intent creation failed',
        },
      });

      logger.error('Failed to create payment intent', { error, paymentId: payment.id, provider: provider.name });

      throw new ValidationError(`Failed to process payment: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Confirm payment (called after provider payment succeeds)
   * Can also verify payment with provider if transactionId is provided
   */
  async confirmPayment(paymentId: string, transactionId?: string, ipAddress?: string) {
    const payment = await prisma.payment.findUnique({
      where: { id: paymentId },
      include: {
        policy: true,
      },
    });

    if (!payment) {
      throw new NotFoundError('Payment not found');
    }

    if (payment.status !== PaymentStatus.PENDING && payment.status !== PaymentStatus.PROCESSING) {
      throw new ValidationError(`Payment cannot be confirmed. Current status: ${payment.status}`);
    }

    // Get provider from payment metadata
    const metadata = (payment.metadata as Record<string, unknown>) || {};
    const providerName = (metadata.provider as string) || 'stripe';
    const reference = transactionId || payment.transactionId || payment.reference;

    // Verify payment with provider if reference is available
    if (reference) {
      const provider = PaymentProviderFactory.getProvider(providerName as PaymentProviderName);
      if (provider) {
        try {
          const verification = await provider.verifyTransaction(reference);

          if (verification.status === 'failed') {
            await prisma.payment.update({
              where: { id: paymentId },
              data: {
                status: PaymentStatus.FAILED,
                failureReason: 'Payment verification failed',
              },
            });
            throw new ValidationError('Payment verification failed');
          }

          // Use verified transaction ID
          if (verification.transactionId) {
            transactionId = verification.transactionId;
          }
        } catch (error) {
          logger.error('Payment verification failed', { error, paymentId, reference, provider: providerName });
          // Continue with confirmation even if verification fails (webhook might have already confirmed)
        }
      }
    }

    // Update payment status
    const updatedPayment = await prisma.payment.update({
      where: { id: paymentId },
      data: {
        status: PaymentStatus.COMPLETED,
        transactionId: transactionId || payment.transactionId,
        processedAt: new Date(),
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

    // If payment is for a policy, activate it
    if (payment.policyId && payment.policy) {
      if (payment.policy.status === PolicyStatus.PENDING_PAYMENT) {
        await prisma.policy.update({
          where: { id: payment.policyId },
          data: {
            status: PolicyStatus.ACTIVE,
            issuedAt: new Date(),
          },
        });

        logger.info('Policy activated after payment', {
          policyId: payment.policyId,
          paymentId,
        });
      }
    }

    // Update installment plan if applicable
    if (payment.installmentPlanId) {
      const plan = await prisma.paymentPlan.findUnique({
        where: { id: payment.installmentPlanId },
        include: {
          payments: {
            where: { status: PaymentStatus.COMPLETED },
          },
        },
      });

      if (plan) {
        const totalPaid = plan.payments.reduce((sum, p) => sum + p.amount.toNumber(), 0);
        const isFullyPaid = totalPaid >= plan.totalAmount.toNumber();

        if (isFullyPaid) {
          await prisma.paymentPlan.update({
            where: { id: payment.installmentPlanId },
            data: {
              status: PaymentStatus.COMPLETED,
              endDate: new Date(),
            },
          });
        }
      }
    }

    // Audit log
    await this.auditLog(
      payment.userId,
      'CONFIRM_PAYMENT',
      { paymentId, transactionId },
      'Payment',
      paymentId,
      ipAddress
    );

    logger.info('Payment confirmed', {
      paymentId,
      transactionId,
      userId: payment.userId,
    });

    return updatedPayment;
  }

  /**
   * Process refund
   */
  async processRefund(input: ProcessRefundInput, userId: string, ipAddress?: string) {
    const payment = await prisma.payment.findUnique({
      where: { id: input.paymentId },
    });

    if (!payment) {
      throw new NotFoundError('Payment not found');
    }

    if (payment.userId !== userId) {
      throw new NotFoundError('Payment not found');
    }

    if (payment.status !== PaymentStatus.COMPLETED) {
      throw new ValidationError(`Cannot refund payment with status: ${payment.status}`);
    }

    const refundAmount = input.amount ? new Decimal(input.amount) : payment.amount;

    // Get provider from payment metadata
    const metadata = (payment.metadata as Record<string, unknown>) || {};
    const providerName = (metadata.provider as string) || 'stripe';

    // Process refund through provider if transaction ID exists
    if (payment.transactionId) {
      const provider = PaymentProviderFactory.getProvider(providerName as PaymentProviderName);

      if (provider && provider.supportsPaymentMethod(payment.paymentMethod)) {
        try {
          const refund = await provider.processRefund({
            transactionId: payment.transactionId,
            amount: input.amount,
            reason: input.reason,
          });

          // Update payment status
          const existingMetadata = (payment.metadata as Record<string, unknown>) || {};
          await prisma.payment.update({
            where: { id: input.paymentId },
            data: {
              status: PaymentStatus.REFUNDED,
              metadata: {
                ...existingMetadata,
                refundId: refund.refundId,
                refundAmount: refundAmount.toNumber(),
                refundReason: input.reason,
                refundedAt: new Date().toISOString(),
                refundStatus: refund.status,
                ...refund.metadata,
              } as unknown as Prisma.InputJsonValue,
            },
          });

          // If payment was for a policy, handle policy status
          if (payment.policyId) {
            logger.info('Payment refunded for policy', {
              paymentId: input.paymentId,
              policyId: payment.policyId,
            });
          }

          // Audit log
          await this.auditLog(
            userId,
            'PROCESS_REFUND',
            { paymentId: input.paymentId, refundId: refund.refundId, amount: refundAmount.toNumber(), provider: providerName },
            'Payment',
            input.paymentId,
            ipAddress
          );

          logger.info('Refund processed', {
            paymentId: input.paymentId,
            refundId: refund.refundId,
            amount: refundAmount.toNumber(),
            provider: providerName,
          });

          return {
            ...payment,
            status: PaymentStatus.REFUNDED,
            refundId: refund.refundId,
          };
        } catch (error) {
          logger.error('Failed to process refund through provider', { error, paymentId: input.paymentId, provider: providerName });
          throw new ValidationError(`Failed to process refund: ${error instanceof Error ? error.message : 'Unknown error'}`);
        }
      }
    }

    // For payments without provider or manual processing, mark as refunded
    const existingMetadata = (payment.metadata as Record<string, unknown>) || {};
    const updatedPayment = await prisma.payment.update({
      where: { id: input.paymentId },
      data: {
        status: PaymentStatus.REFUNDED,
        metadata: {
          ...existingMetadata,
          refundAmount: refundAmount.toNumber(),
          refundReason: input.reason,
          refundedAt: new Date().toISOString(),
          refundMethod: 'manual',
        } as unknown as Prisma.InputJsonValue,
      },
    });

    // Audit log
    await this.auditLog(
      userId,
      'PROCESS_REFUND',
      { paymentId: input.paymentId, amount: refundAmount.toNumber() },
      'Payment',
      input.paymentId,
      ipAddress
    );

    logger.info('Refund processed (manual)', {
      paymentId: input.paymentId,
      amount: refundAmount.toNumber(),
    });

    return updatedPayment;
  }

  /**
   * Get payment by ID
   */
  async getPayment(paymentId: string, userId?: string) {
    const payment = await prisma.payment.findUnique({
      where: { id: paymentId },
      include: {
        policy: {
          select: {
            id: true,
            policyNumber: true,
            status: true,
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
        installmentPlan: {
          select: {
            id: true,
            totalAmount: true,
            installmentCount: true,
            frequency: true,
            status: true,
          },
        },
      },
    });

    if (!payment) {
      throw new NotFoundError('Payment not found');
    }

    // If userId provided, verify ownership (unless admin)
    if (userId && payment.userId !== userId) {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { role: true },
      });

      if (user?.role !== 'ADMIN' && user?.role !== 'UNDERWRITER') {
        throw new NotFoundError('Payment not found');
      }
    }

    return payment;
  }

  /**
   * Get user's payments
   */
  async getUserPayments(
    userId: string,
    filters?: { status?: PaymentStatus; policyId?: string; paymentMethod?: PaymentMethod }
  ) {
    const where: {
      userId: string;
      status?: PaymentStatus;
      policyId?: string;
      paymentMethod?: PaymentMethod;
    } = {
      userId,
    };

    if (filters?.status) {
      where.status = filters.status;
    }

    if (filters?.policyId) {
      where.policyId = filters.policyId;
    }

    if (filters?.paymentMethod) {
      where.paymentMethod = filters.paymentMethod;
    }

    const payments = await prisma.payment.findMany({
      where,
      include: {
        policy: {
          select: {
            id: true,
            policyNumber: true,
            status: true,
            product: {
              select: {
                id: true,
                name: true,
                type: true,
              },
            },
          },
        },
        installmentPlan: {
          select: {
            id: true,
            totalAmount: true,
            installmentCount: true,
            frequency: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return payments;
  }

  /**
   * Create installment plan
   */
  async createInstallmentPlan(input: CreateInstallmentPlanInput, userId: string, ipAddress?: string) {
    // Validate policy if provided
    if (input.policyId) {
      const policy = await prisma.policy.findUnique({
        where: { id: input.policyId },
      });

      if (!policy) {
        throw new NotFoundError('Policy not found');
      }

      if (policy.userId !== userId) {
        throw new NotFoundError('Policy not found');
      }
    }

    // Validate installment count
    if (input.installmentCount < 2 || input.installmentCount > 12) {
      throw new ValidationError('Installment count must be between 2 and 12');
    }

    // Calculate installment amount
    const totalAmount = new Decimal(input.totalAmount);
    const installmentAmount = totalAmount.div(new Decimal(input.installmentCount));

    // Calculate end date based on frequency
    const endDate = new Date(input.startDate);
    const frequencyDays: Record<string, number> = {
      WEEKLY: 7,
      MONTHLY: 30,
      QUARTERLY: 90,
    };
    const daysPerInstallment = frequencyDays[input.frequency] || 30;
    endDate.setDate(endDate.getDate() + daysPerInstallment * input.installmentCount);

    // Create installment plan
    const plan = await prisma.paymentPlan.create({
      data: {
        userId,
        policyId: input.policyId,
        totalAmount,
        currency: input.currency || Currency.GHS,
        installmentCount: input.installmentCount,
        frequency: input.frequency,
        status: PaymentStatus.PENDING,
        startDate: input.startDate,
        endDate,
      },
    });

    // Audit log
    await this.auditLog(
      userId,
      'CREATE_INSTALLMENT_PLAN',
      {
        planId: plan.id,
        totalAmount: totalAmount.toNumber(),
        installmentCount: input.installmentCount,
        frequency: input.frequency,
      },
      'PaymentPlan',
      plan.id,
      ipAddress
    );

    logger.info('Installment plan created', {
      planId: plan.id,
      userId,
      totalAmount: totalAmount.toNumber(),
      installmentCount: input.installmentCount,
    });

    return {
      ...plan,
      installmentAmount: installmentAmount.toNumber(),
    };
  }

  /**
   * Handle Stripe webhook
   */
  async handleStripeWebhook(event: WebhookEvent) {
    try {
      const provider = PaymentProviderFactory.getProvider('stripe');
      if (!provider) {
        logger.warn('Stripe provider not available for webhook');
        return;
      }

      switch (event.type) {
        case 'payment_intent.succeeded': {
          const paymentIntent = event.data.object as Record<string, unknown>;
          const metadata = (paymentIntent.metadata || event.metadata) as Record<string, unknown> | undefined;
          const paymentId = metadata?.paymentId as string | undefined;
          const transactionId = paymentIntent.id as string;

          if (paymentId) {
            await this.confirmPayment(paymentId, transactionId);
          }
          break;
        }

        case 'payment_intent.payment_failed': {
          const paymentIntent = event.data.object as Record<string, unknown>;
          const metadata = (paymentIntent.metadata || event.metadata) as Record<string, unknown> | undefined;
          const paymentId = metadata?.paymentId as string | undefined;
          const lastError = paymentIntent.last_payment_error as Record<string, unknown> | null | undefined;

          if (paymentId) {
            await prisma.payment.update({
              where: { id: paymentId },
              data: {
                status: PaymentStatus.FAILED,
                failureReason: 'Payment failed',
                metadata: lastError
                  ? ({
                      stripeError: {
                        message: lastError.message || 'Payment failed',
                        type: lastError.type || 'unknown',
                      },
                    } as unknown as Prisma.InputJsonValue)
                  : undefined,
              },
            });

            logger.info('Payment failed via Stripe webhook', { paymentId });
          }
          break;
        }

        case 'charge.refunded': {
          const charge = event.data.object as Record<string, unknown>;
          const paymentIntentId = charge.payment_intent as string;

          if (paymentIntentId) {
            const payment = await prisma.payment.findFirst({
              where: { transactionId: paymentIntentId },
            });

            if (payment) {
              const existingMetadata = (payment.metadata as Record<string, unknown>) || {};
              await prisma.payment.update({
                where: { id: payment.id },
                data: {
                  status: PaymentStatus.REFUNDED,
                  metadata: {
                    ...existingMetadata,
                    refundedAt: new Date().toISOString(),
                    refundId: charge.id,
                  } as unknown as Prisma.InputJsonValue,
                },
              });

              logger.info('Payment refunded via Stripe webhook', { paymentId: payment.id });
            }
          }
          break;
        }

        default:
          logger.debug('Unhandled Stripe webhook event', { type: event.type });
      }
    } catch (error) {
      logger.error('Error handling Stripe webhook', { error, eventType: event.type });
      throw error;
    }
  }

  /**
   * Handle Paystack webhook
   */
  async handlePaystackWebhook(event: WebhookEvent) {
    try {
      const provider = PaymentProviderFactory.getProvider('paystack');
      if (!provider) {
        logger.warn('Paystack provider not available for webhook');
        return;
      }

      switch (event.type) {
        case 'charge.success':
        case 'transaction.success': {
          const transaction = event.data.object as Record<string, unknown>;
          const reference = transaction.reference as string | undefined;
          const metadata = (transaction.metadata || event.metadata) as Record<string, unknown> | undefined;
          const paymentId = metadata?.paymentId as string | undefined;

          if (reference) {
            // Find payment by reference or paymentId
            const payment = paymentId
              ? await prisma.payment.findUnique({ where: { id: paymentId } })
              : await prisma.payment.findFirst({ where: { reference } });

            if (payment && (payment.status === PaymentStatus.PENDING || payment.status === PaymentStatus.PROCESSING)) {
              await this.confirmPayment(payment.id, reference);
            }
          }
          break;
        }

        case 'charge.failed':
        case 'transaction.failed': {
          const transaction = event.data.object as Record<string, unknown>;
          const reference = transaction.reference as string | undefined;
          const metadata = (transaction.metadata || event.metadata) as Record<string, unknown> | undefined;
          const paymentId = metadata?.paymentId as string | undefined;

          if (reference) {
            const payment = paymentId
              ? await prisma.payment.findUnique({ where: { id: paymentId } })
              : await prisma.payment.findFirst({ where: { reference } });

            if (payment) {
              await prisma.payment.update({
                where: { id: payment.id },
                data: {
                  status: PaymentStatus.FAILED,
                  failureReason: (transaction.gateway_response as string) || 'Payment failed',
                },
              });

              logger.info('Payment failed via Paystack webhook', { paymentId: payment.id });
            }
          }
          break;
        }

        case 'refund.processed': {
          const refund = event.data.object as Record<string, unknown>;
          const transaction = refund.transaction as Record<string, unknown> | undefined;
          const transactionReference = transaction?.reference as string | undefined;

          if (transactionReference) {
            const payment = await prisma.payment.findFirst({
              where: { transactionId: transactionReference },
            });

            if (payment) {
              const existingMetadata = (payment.metadata as Record<string, unknown>) || {};
              await prisma.payment.update({
                where: { id: payment.id },
                data: {
                  status: PaymentStatus.REFUNDED,
                  metadata: {
                    ...existingMetadata,
                    refundedAt: new Date().toISOString(),
                    refundId: refund.id,
                  } as unknown as Prisma.InputJsonValue,
                },
              });

              logger.info('Payment refunded via Paystack webhook', { paymentId: payment.id });
            }
          }
          break;
        }

        default:
          logger.debug('Unhandled Paystack webhook event', { type: event.type });
      }
    } catch (error) {
      logger.error('Error handling Paystack webhook', { error, eventType: event.type });
      throw error;
    }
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

