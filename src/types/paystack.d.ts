/**
 * Type declarations for the 'paystack' npm package
 * @see https://github.com/kehers/paystack
 */

declare module 'paystack' {
    // Common response wrapper
    interface PaystackResponse<T = unknown> {
        status: boolean;
        message: string;
        data?: T;
    }

    // Transaction types
    interface TransactionInitializeParams {
        email: string;
        amount: number;
        currency?: string;
        reference?: string;
        callback_url?: string;
        plan?: string;
        invoice_limit?: number;
        metadata?: Record<string, unknown>;
        channels?: string[];
        subaccount?: string;
        transaction_charge?: number;
        bearer?: 'account' | 'subaccount';
    }

    interface TransactionInitializeData {
        authorization_url: string;
        access_code: string;
        reference: string;
    }

    interface TransactionVerifyData {
        id: number;
        domain: string;
        status: string;
        reference: string;
        amount: number;
        currency: string;
        gateway_response: string;
        message: string | null;
        channel: string;
        ip_address: string;
        metadata: Record<string, unknown> | null;
        fees: number;
        customer: {
            id: number;
            email: string;
            customer_code: string;
            first_name: string | null;
            last_name: string | null;
            phone: string | null;
        };
        authorization: {
            authorization_code: string;
            bin: string;
            last4: string;
            exp_month: string;
            exp_year: string;
            channel: string;
            card_type: string;
            bank: string;
            country_code: string;
            brand: string;
            reusable: boolean;
            signature: string;
        };
        plan: string | null;
        requested_amount: number;
        paid_at: string;
        created_at: string;
    }

    // Transaction resource
    interface TransactionResource {
        initialize(
            params: TransactionInitializeParams,
            callback?: (error: Error | null, body: PaystackResponse<TransactionInitializeData>) => void
        ): Promise<PaystackResponse<TransactionInitializeData>>;

        verify(
            reference: string,
            callback?: (error: Error | null, body: PaystackResponse<TransactionVerifyData>) => void
        ): Promise<PaystackResponse<TransactionVerifyData>>;

        get(
            id: number,
            callback?: (error: Error | null, body: PaystackResponse<TransactionVerifyData>) => void
        ): Promise<PaystackResponse<TransactionVerifyData>>;

        list(
            params?: { perPage?: number; page?: number; from?: string; to?: string },
            callback?: (error: Error | null, body: PaystackResponse<TransactionVerifyData[]>) => void
        ): Promise<PaystackResponse<TransactionVerifyData[]>>;

        totals(
            params?: { perPage?: number; page?: number; from?: string; to?: string },
            callback?: (error: Error | null, body: PaystackResponse<unknown>) => void
        ): Promise<PaystackResponse<unknown>>;

        charge(
            params: {
                authorization_code: string;
                amount: number;
                email: string;
                reference?: string;
                currency?: string;
                metadata?: Record<string, unknown>;
            },
            callback?: (error: Error | null, body: PaystackResponse<TransactionVerifyData>) => void
        ): Promise<PaystackResponse<TransactionVerifyData>>;
    }

    // Customer resource
    interface CustomerResource {
        create(
            params: { email: string; first_name?: string; last_name?: string; phone?: string; metadata?: Record<string, unknown> },
            callback?: (error: Error | null, body: PaystackResponse<unknown>) => void
        ): Promise<PaystackResponse<unknown>>;

        get(
            email_or_code: string,
            callback?: (error: Error | null, body: PaystackResponse<unknown>) => void
        ): Promise<PaystackResponse<unknown>>;

        list(
            params?: { perPage?: number; page?: number; from?: string; to?: string },
            callback?: (error: Error | null, body: PaystackResponse<unknown[]>) => void
        ): Promise<PaystackResponse<unknown[]>>;

        update(
            code: string,
            params: { first_name?: string; last_name?: string; phone?: string; metadata?: Record<string, unknown> },
            callback?: (error: Error | null, body: PaystackResponse<unknown>) => void
        ): Promise<PaystackResponse<unknown>>;
    }

    // Plan resource
    interface PlanResource {
        create(
            params: { name: string; amount: number; interval: string; description?: string; currency?: string },
            callback?: (error: Error | null, body: PaystackResponse<unknown>) => void
        ): Promise<PaystackResponse<unknown>>;

        get(
            id_or_code: string | number,
            callback?: (error: Error | null, body: PaystackResponse<unknown>) => void
        ): Promise<PaystackResponse<unknown>>;

        list(
            params?: { perPage?: number; page?: number },
            callback?: (error: Error | null, body: PaystackResponse<unknown[]>) => void
        ): Promise<PaystackResponse<unknown[]>>;

        update(
            id_or_code: string | number,
            params: { name?: string; amount?: number; interval?: string; description?: string },
            callback?: (error: Error | null, body: PaystackResponse<unknown>) => void
        ): Promise<PaystackResponse<unknown>>;
    }

    // Subscription resource
    interface SubscriptionResource {
        create(
            params: { customer: string; plan: string; authorization?: string; start_date?: string },
            callback?: (error: Error | null, body: PaystackResponse<unknown>) => void
        ): Promise<PaystackResponse<unknown>>;

        get(
            id_or_code: string | number,
            callback?: (error: Error | null, body: PaystackResponse<unknown>) => void
        ): Promise<PaystackResponse<unknown>>;

        list(
            params?: { perPage?: number; page?: number; customer?: number; plan?: number },
            callback?: (error: Error | null, body: PaystackResponse<unknown[]>) => void
        ): Promise<PaystackResponse<unknown[]>>;

        enable(
            params: { code: string; token: string },
            callback?: (error: Error | null, body: PaystackResponse<unknown>) => void
        ): Promise<PaystackResponse<unknown>>;

        disable(
            params: { code: string; token: string },
            callback?: (error: Error | null, body: PaystackResponse<unknown>) => void
        ): Promise<PaystackResponse<unknown>>;
    }

    // Refund (through transaction API - Paystack handles refunds via the dashboard or API)
    interface RefundResource {
        create(
            params: { transaction: string; amount?: number; currency?: string; customer_note?: string; merchant_note?: string },
            callback?: (error: Error | null, body: PaystackResponse<RefundData>) => void
        ): Promise<PaystackResponse<RefundData>>;
    }

    interface RefundData {
        id: number;
        integration: number;
        domain: string;
        transaction: number;
        dispute: number | null;
        amount: number;
        deducted_amount: number;
        currency: string;
        channel: string;
        fully_deducted: boolean;
        refunded_by: string;
        refunded_at: string;
        expected_at: string;
        settlement: string | null;
        customer_note: string;
        merchant_note: string;
        created_at: string;
        status: string;
    }

    interface PaystackInstance {
        transaction: TransactionResource;
        customer: CustomerResource;
        plan: PlanResource;
        subscription: SubscriptionResource;
        refund: RefundResource;
    }

    function paystack(secretKey: string): PaystackInstance;
    export = paystack;
}
