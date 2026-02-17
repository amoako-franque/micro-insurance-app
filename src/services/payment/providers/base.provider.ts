import { PaymentMethod, Currency } from '@prisma/client';

/**
 * Payment provider result interfaces
 */
export interface PaymentIntentResult {
  transactionId: string;
  clientSecret?: string;
  authorizationUrl?: string;
  accessCode?: string;
  reference: string;
  metadata?: Record<string, unknown>;
}

export interface RefundResult {
  refundId: string;
  amount: number;
  status: 'succeeded' | 'pending' | 'failed';
  metadata?: Record<string, unknown>;
}

export interface WebhookEvent {
  type: string;
  id: string;
  data: {
    object: Record<string, unknown>;
  };
  metadata?: Record<string, unknown>;
}

/**
 * Base payment provider interface
 * All payment providers must implement this interface
 */
export interface IPaymentProvider {
  /**
   * Provider name
   */
  readonly name: string;

  /**
   * Supported payment methods
   */
  readonly supportedMethods: PaymentMethod[];

  /**
   * Supported currencies
   */
  readonly supportedCurrencies: Currency[];

  /**
   * Check if provider supports a payment method
   */
  supportsPaymentMethod(method: PaymentMethod): boolean;

  /**
   * Check if provider supports a currency
   */
  supportsCurrency(currency: Currency): boolean;

  /**
   * Create payment intent/transaction
   */
  createPaymentIntent(params: {
    amount: number;
    currency: Currency;
    paymentMethod: PaymentMethod;
    metadata?: Record<string, unknown>;
    email?: string;
    phone?: string;
    callbackUrl?: string;
  }): Promise<PaymentIntentResult>;

  /**
   * Verify payment transaction
   */
  verifyTransaction(reference: string): Promise<{
    status: 'success' | 'failed' | 'pending';
    amount: number;
    currency: Currency;
    transactionId: string;
    metadata?: Record<string, unknown>;
  }>;

  /**
   * Process refund
   */
  processRefund(params: {
    transactionId: string;
    amount?: number;
    reason?: string;
  }): Promise<RefundResult>;

  /**
   * Verify webhook signature
   */
  verifyWebhookSignature(payload: string | Buffer, signature: string): boolean;

  /**
   * Parse webhook event
   */
  parseWebhookEvent(payload: string | Buffer): WebhookEvent;
}

