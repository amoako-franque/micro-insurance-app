import { Currency, PaymentMethod } from '@prisma/client';
import config from '../../../config';
import logger from '../../../config/logger';
import { IPaymentProvider } from './base.provider';
import { PaystackProvider } from './paystack.provider';
import { StripeProvider } from './stripe.provider';

export type PaymentProviderName = 'stripe' | 'paystack' | 'auto';

export class PaymentProviderFactory {
  private static stripeProvider: StripeProvider | null = null;
  private static paystackProvider: PaystackProvider | null = null;

  /**
   * Get Stripe provider instance
   */
  static getStripeProvider(): StripeProvider | null {
    if (!config.stripe.secretKey) {
      logger.warn('Stripe is not configured');
      return null;
    }

    if (!this.stripeProvider) {
      try {
        this.stripeProvider = new StripeProvider();
      } catch (error) {
        logger.error('Failed to initialize Stripe provider', { error });
        return null;
      }
    }

    return this.stripeProvider;
  }

  /**
   * Get Paystack provider instance
   */
  static getPaystackProvider(): PaystackProvider | null {
    if (!config.paystack.secretKey) {
      logger.warn('Paystack is not configured');
      return null;
    }

    if (!this.paystackProvider) {
      try {
        this.paystackProvider = new PaystackProvider();
      } catch (error) {
        logger.error('Failed to initialize Paystack provider', { error });
        return null;
      }
    }

    return this.paystackProvider;
  }

  /**
   * Get provider by name
   */
  static getProvider(name: PaymentProviderName): IPaymentProvider | null {
    switch (name) {
      case 'stripe':
        return this.getStripeProvider();
      case 'paystack':
        return this.getPaystackProvider();
      case 'auto':
        return this.selectProvider('auto', PaymentMethod.CARD, Currency.GHS);
      default:
        logger.warn(`Unknown provider name: ${name}`);
        return null;
    }
  }

  /**
   * Automatically select the best provider based on payment method and currency
   */
  static selectProvider(
    preferredProvider: PaymentProviderName,
    paymentMethod: PaymentMethod,
    currency: Currency
  ): IPaymentProvider | null {
    // If explicit provider requested, use it if available
    if (preferredProvider !== 'auto') {
      const provider = this.getProvider(preferredProvider);
      if (provider && provider.supportsPaymentMethod(paymentMethod) && provider.supportsCurrency(currency)) {
        return provider;
      }
    }

    // Auto-selection logic
    const providers: Array<{ provider: IPaymentProvider | null; priority: number }> = [];

    // For mobile money and bank transfer, prefer Paystack
    if (paymentMethod === PaymentMethod.MOBILE_MONEY || paymentMethod === PaymentMethod.BANK_TRANSFER) {
      const paystack = this.getPaystackProvider();
      if (paystack && paystack.supportsPaymentMethod(paymentMethod) && paystack.supportsCurrency(currency)) {
        providers.push({ provider: paystack, priority: 1 });
      }

      const stripe = this.getStripeProvider();
      if (stripe && stripe.supportsPaymentMethod(paymentMethod) && stripe.supportsCurrency(currency)) {
        providers.push({ provider: stripe, priority: 2 });
      }
    }
    // For GHS currency, prefer Paystack (better local support)
    else if (currency === Currency.GHS) {
      const paystack = this.getPaystackProvider();
      if (paystack && paystack.supportsPaymentMethod(paymentMethod) && paystack.supportsCurrency(currency)) {
        providers.push({ provider: paystack, priority: 1 });
      }

      const stripe = this.getStripeProvider();
      if (stripe && stripe.supportsPaymentMethod(paymentMethod) && stripe.supportsCurrency(currency)) {
        providers.push({ provider: stripe, priority: 2 });
      }
    }
    // For USD currency, prefer Stripe
    else if (currency === Currency.USD) {
      const stripe = this.getStripeProvider();
      if (stripe && stripe.supportsPaymentMethod(paymentMethod) && stripe.supportsCurrency(currency)) {
        providers.push({ provider: stripe, priority: 1 });
      }

      const paystack = this.getPaystackProvider();
      if (paystack && paystack.supportsPaymentMethod(paymentMethod) && paystack.supportsCurrency(currency)) {
        providers.push({ provider: paystack, priority: 2 });
      }
    }
    // For card payments, prefer Stripe (more established)
    else if (paymentMethod === PaymentMethod.CARD) {
      const stripe = this.getStripeProvider();
      if (stripe && stripe.supportsPaymentMethod(paymentMethod) && stripe.supportsCurrency(currency)) {
        providers.push({ provider: stripe, priority: 1 });
      }

      const paystack = this.getPaystackProvider();
      if (paystack && paystack.supportsPaymentMethod(paymentMethod) && paystack.supportsCurrency(currency)) {
        providers.push({ provider: paystack, priority: 2 });
      }
    }
    // Default: try both
    else {
      const paystack = this.getPaystackProvider();
      if (paystack && paystack.supportsPaymentMethod(paymentMethod) && paystack.supportsCurrency(currency)) {
        providers.push({ provider: paystack, priority: 1 });
      }

      const stripe = this.getStripeProvider();
      if (stripe && stripe.supportsPaymentMethod(paymentMethod) && stripe.supportsCurrency(currency)) {
        providers.push({ provider: stripe, priority: 2 });
      }
    }

    // Sort by priority and return the first available
    providers.sort((a, b) => a.priority - b.priority);
    return providers[0]?.provider || null;
  }

  /**
   * Get all available providers
   */
  static getAvailableProviders(): IPaymentProvider[] {
    const providers: IPaymentProvider[] = [];

    const stripe = this.getStripeProvider();
    if (stripe) providers.push(stripe);

    const paystack = this.getPaystackProvider();
    if (paystack) providers.push(paystack);

    return providers;
  }
}

