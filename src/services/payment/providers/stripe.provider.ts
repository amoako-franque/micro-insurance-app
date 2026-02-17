import { Currency, PaymentMethod } from '@prisma/client';
import Stripe from 'stripe';
import config from '../../../config';
import logger from '../../../config/logger';
import { IPaymentProvider, PaymentIntentResult, RefundResult, WebhookEvent } from './base.provider';

export class StripeProvider implements IPaymentProvider {
  readonly name = 'stripe';
  readonly supportedMethods: PaymentMethod[] = [PaymentMethod.CARD];
  readonly supportedCurrencies: Currency[] = [Currency.USD, Currency.GHS];

  private stripe: Stripe;

  constructor() {
    if (!config.stripe.secretKey) {
      throw new Error('Stripe secret key is not configured');
    }
    this.stripe = new Stripe(config.stripe.secretKey, {
      apiVersion: '2023-10-16',
    });
  }

  supportsPaymentMethod(method: PaymentMethod): boolean {
    return this.supportedMethods.includes(method);
  }

  supportsCurrency(currency: Currency): boolean {
    return this.supportedCurrencies.includes(currency);
  }

  async createPaymentIntent(params: {
    amount: number;
    currency: Currency;
    paymentMethod: PaymentMethod;
    metadata?: Record<string, unknown>;
    email?: string;
    phone?: string;
    callbackUrl?: string;
  }): Promise<PaymentIntentResult> {
    const amountInCents = Math.round(params.amount * 100);

    // Convert metadata to Stripe's expected format
    const stripeMetadata: Record<string, string> = {};
    if (params.metadata) {
      Object.entries(params.metadata).forEach(([key, value]) => {
        stripeMetadata[key] = String(value);
      });
    }

    const paymentIntent = await this.stripe.paymentIntents.create({
      amount: amountInCents,
      currency: params.currency.toLowerCase(),
      metadata: stripeMetadata,
      payment_method_types: ['card'],
      confirmation_method: 'manual',
      confirm: false,
    });

    return {
      transactionId: paymentIntent.id,
      clientSecret: paymentIntent.client_secret || undefined,
      reference: paymentIntent.id,
      metadata: {
        stripePaymentIntentId: paymentIntent.id,
      },
    };
  }

  async verifyTransaction(reference: string): Promise<{
    status: 'success' | 'failed' | 'pending';
    amount: number;
    currency: Currency;
    transactionId: string;
    metadata?: Record<string, unknown>;
  }> {
    const paymentIntent = await this.stripe.paymentIntents.retrieve(reference);

    let status: 'success' | 'failed' | 'pending' = 'pending';
    if (paymentIntent.status === 'succeeded') {
      status = 'success';
    } else if (paymentIntent.status === 'canceled' || paymentIntent.status === 'requires_payment_method') {
      status = 'failed';
    }

    return {
      status,
      amount: paymentIntent.amount / 100,
      currency: paymentIntent.currency.toUpperCase() as Currency,
      transactionId: paymentIntent.id,
      metadata: {
        status: paymentIntent.status,
        lastPaymentError: paymentIntent.last_payment_error,
      },
    };
  }

  async processRefund(params: {
    transactionId: string;
    amount?: number;
    reason?: string;
  }): Promise<RefundResult> {
    const refundParams: Stripe.RefundCreateParams = {
      payment_intent: params.transactionId,
      reason: params.reason ? 'requested_by_customer' : undefined,
    };

    if (params.amount) {
      refundParams.amount = Math.round(params.amount * 100);
    }

    const refund = await this.stripe.refunds.create(refundParams);

    return {
      refundId: refund.id,
      amount: refund.amount / 100,
      status: refund.status === 'succeeded' ? 'succeeded' : refund.status === 'pending' ? 'pending' : 'failed',
      metadata: {
        refundStatus: refund.status,
      },
    };
  }

  verifyWebhookSignature(payload: string | Buffer, signature: string): boolean {
    try {
      this.stripe.webhooks.constructEvent(payload, signature, config.stripe.webhookSecret || '');
      return true;
    } catch (error) {
      logger.error('Stripe webhook signature verification failed', { error });
      return false;
    }
  }

  parseWebhookEvent(payload: string | Buffer): WebhookEvent {
    const event = this.stripe.webhooks.constructEvent(
      payload,
      '', // Signature will be verified separately
      config.stripe.webhookSecret || ''
    ) as Stripe.Event;

    const eventObject = event.data.object as Record<string, unknown>;
    const metadata = eventObject.metadata as Record<string, unknown> | undefined;

    return {
      type: event.type,
      id: event.id,
      data: {
        object: eventObject,
      },
      metadata,
    };
  }
}

