export type BillingCycleValue = "MONTHLY" | "YEARLY";

export interface BillingProvider {
  readonly code: "MANUAL_TRANSFER" | "MIDTRANS" | "XENDIT" | "STRIPE";
  createCheckout(input: {
    merchantId: string;
    invoiceId: string;
    invoiceNo: string;
    amount: string;
    currency: string;
    customerEmail?: string;
    successUrl: string;
    failureUrl: string;
  }): Promise<{
    providerRef: string;
    checkoutUrl?: string;
    instructions?: Record<string, string>;
    expiresAt?: Date;
  }>;
  verifyWebhook(input: {
    rawBody: string;
    headers: Record<string, string | string[] | undefined>;
  }): Promise<{
    eventId: string;
    type:
      | "payment.paid"
      | "payment.pending"
      | "payment.failed"
      | "payment.expired"
      | "payment.refunded";
    providerPaymentId: string;
    invoiceNo?: string;
    amount?: string;
    paidAt?: Date;
    raw: unknown;
  }>;
}
