import { Currency, PaymentMethod } from '@prisma/client';
import crypto from 'crypto';
import paystack from 'paystack';
import config from '../../../config';
import logger from '../../../config/logger';
import { IPaymentProvider, PaymentIntentResult, RefundResult, WebhookEvent } from './base.provider';

/**
 * Paystack payment provider implementation
 * Uses the 'paystack' npm package (https://github.com/kehers/paystack)
 * @see https://paystack.com/docs/api
 */
export class PaystackProvider implements IPaymentProvider {
    readonly name = 'paystack';
    readonly supportedMethods: PaymentMethod[] = [
        PaymentMethod.CARD,
        PaymentMethod.BANK_TRANSFER,
        PaymentMethod.MOBILE_MONEY,
    ];
    readonly supportedCurrencies: Currency[] = [Currency.GHS, Currency.USD];

    private paystackClient: ReturnType<typeof paystack>;

    constructor() {
        if (!config.paystack.secretKey) {
            throw new Error('Paystack secret key is not configured');
        }
        this.paystackClient = paystack(config.paystack.secretKey);
    }

    supportsPaymentMethod(method: PaymentMethod): boolean {
        return this.supportedMethods.includes(method);
    }

    supportsCurrency(currency: Currency): boolean {
        return this.supportedCurrencies.includes(currency);
    }

    /**
     * Map internal payment methods to Paystack channels
     */
    private mapPaymentMethodToChannels(paymentMethod: PaymentMethod): string[] {
        const channelMap: Record<string, string[]> = {
            [PaymentMethod.CARD]: ['card'],
            [PaymentMethod.BANK_TRANSFER]: ['bank', 'bank_transfer'],
            [PaymentMethod.MOBILE_MONEY]: ['mobile_money'],
        };

        return channelMap[paymentMethod] || ['card', 'bank', 'mobile_money'];
    }

    /**
     * Initialize a Paystack transaction
     * Amount should be in the major currency unit (e.g., GHS, not pesewas)
     */
    async createPaymentIntent(params: {
        amount: number;
        currency: Currency;
        paymentMethod: PaymentMethod;
        metadata?: Record<string, unknown>;
        email?: string;
        phone?: string;
        callbackUrl?: string;
    }): Promise<PaymentIntentResult> {
        // Paystack uses the smallest currency unit (pesewas for GHS, kobo for NGN)
        const amountInSmallestUnit = Math.round(params.amount * 100);

        const channels = this.mapPaymentMethodToChannels(params.paymentMethod);

        try {
            const response = await this.paystackClient.transaction.initialize({
                email: params.email || 'customer@example.com', // Paystack requires email
                amount: amountInSmallestUnit,
                currency: params.currency,
                channels,
                metadata: params.metadata || {},
                callback_url: params.callbackUrl,
            });

            if (!response.status || !response.data) {
                logger.error('Paystack transaction initialization failed', {
                    message: response.message,
                    status: response.status,
                });
                throw new Error(response.message || 'Failed to initialize Paystack transaction');
            }

            logger.info('Paystack transaction initialized', {
                reference: response.data.reference,
                amount: params.amount,
                currency: params.currency,
            });

            return {
                transactionId: response.data.reference,
                authorizationUrl: response.data.authorization_url,
                accessCode: response.data.access_code,
                reference: response.data.reference,
                metadata: {
                    paystackReference: response.data.reference,
                    accessCode: response.data.access_code,
                },
            };
        } catch (error) {
            logger.error('Paystack createPaymentIntent error', { error });
            throw error;
        }
    }

    /**
     * Verify a Paystack transaction by reference
     */
    async verifyTransaction(reference: string): Promise<{
        status: 'success' | 'failed' | 'pending';
        amount: number;
        currency: Currency;
        transactionId: string;
        metadata?: Record<string, unknown>;
    }> {
        try {
            const response = await this.paystackClient.transaction.verify(reference);

            if (!response.status || !response.data) {
                logger.error('Paystack transaction verification failed', {
                    message: response.message,
                    reference,
                });
                throw new Error(response.message || 'Failed to verify Paystack transaction');
            }

            const transaction = response.data;

            // Map Paystack status to our internal status
            let status: 'success' | 'failed' | 'pending' = 'pending';
            if (transaction.status === 'success') {
                status = 'success';
            } else if (
                transaction.status === 'failed' ||
                transaction.status === 'abandoned' ||
                transaction.status === 'reversed'
            ) {
                status = 'failed';
            }

            logger.info('Paystack transaction verified', {
                reference,
                status: transaction.status,
                internalStatus: status,
            });

            return {
                status,
                amount: transaction.amount / 100, // Convert from smallest unit
                currency: transaction.currency.toUpperCase() as Currency,
                transactionId: transaction.reference,
                metadata: {
                    status: transaction.status,
                    gatewayResponse: transaction.gateway_response,
                    channel: transaction.channel,
                    customer: transaction.customer,
                    authorization: transaction.authorization,
                    paidAt: transaction.paid_at,
                    fees: transaction.fees,
                },
            };
        } catch (error) {
            logger.error('Paystack verifyTransaction error', { error, reference });
            throw error;
        }
    }

    /**
     * Process a refund for a Paystack transaction
     */
    async processRefund(params: {
        transactionId: string;
        amount?: number;
        reason?: string;
    }): Promise<RefundResult> {
        try {
            const refundParams: {
                transaction: string;
                amount?: number;
                customer_note?: string;
                merchant_note?: string;
            } = {
                transaction: params.transactionId,
                customer_note: params.reason,
                merchant_note: params.reason,
            };

            if (params.amount) {
                refundParams.amount = Math.round(params.amount * 100); // Convert to smallest unit
            }

            const response = await this.paystackClient.refund.create(refundParams);

            if (!response.status || !response.data) {
                logger.error('Paystack refund creation failed', {
                    message: response.message,
                    transactionId: params.transactionId,
                });
                throw new Error(response.message || 'Failed to process Paystack refund');
            }

            const refund = response.data;

            // Map Paystack refund status to our internal status
            let refundStatus: 'succeeded' | 'pending' | 'failed' = 'pending';
            if (refund.status === 'processed' || refund.status === 'processing') {
                refundStatus = 'succeeded';
            } else if (refund.status === 'pending') {
                refundStatus = 'pending';
            } else {
                refundStatus = 'failed';
            }

            logger.info('Paystack refund processed', {
                refundId: refund.id,
                transactionId: params.transactionId,
                status: refundStatus,
            });

            return {
                refundId: refund.id.toString(),
                amount: refund.amount / 100, // Convert from smallest unit
                status: refundStatus,
                metadata: {
                    refundStatus: refund.status,
                    transaction: refund.transaction,
                    refundedAt: refund.refunded_at,
                    expectedAt: refund.expected_at,
                },
            };
        } catch (error) {
            logger.error('Paystack processRefund error', { error, params });
            throw error;
        }
    }

    /**
     * Verify webhook signature from Paystack
     * @see https://paystack.com/docs/payments/webhooks/#verify-event-origin
     */
    verifyWebhookSignature(payload: string | Buffer, signature: string): boolean {
        try {
            const payloadString = typeof payload === 'string' ? payload : payload.toString('utf8');
            const hash = crypto
                .createHmac('sha512', config.paystack.webhookSecret || '')
                .update(payloadString)
                .digest('hex');

            // Use constant-time comparison to prevent timing attacks
            if (hash.length !== signature.length) {
                return false;
            }
            const isValid = crypto.timingSafeEqual(Buffer.from(hash), Buffer.from(signature));

            if (!isValid) {
                logger.warn('Paystack webhook signature mismatch');
            }

            return isValid;
        } catch (error) {
            logger.error('Paystack webhook signature verification failed', { error });
            return false;
        }
    }

    /**
     * Parse a Paystack webhook event payload
     * @see https://paystack.com/docs/payments/webhooks/#supported-events
     */
    parseWebhookEvent(payload: string | Buffer): WebhookEvent {
        const payloadString = typeof payload === 'string' ? payload : payload.toString('utf8');
        const event = JSON.parse(payloadString);

        return {
            type: event.event || 'unknown',
            id: event.data?.id?.toString() || event.data?.reference || '',
            data: {
                object: event.data || {},
            },
            metadata: event.data?.metadata as Record<string, unknown> | undefined,
        };
    }
}
