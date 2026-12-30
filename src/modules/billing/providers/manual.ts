import type { BillingProvider } from "~/modules/billing/providers/types";
import { midtransProvider } from "~/modules/billing/providers/midtrans";

export function getManualTransferInstructions(
  amount: string,
): Record<string, string> {
  return {
    bankName: process.env.BILLING_BANK_NAME ?? "",
    accountNumber: process.env.BILLING_BANK_ACCOUNT_NUMBER ?? "",
    accountName: process.env.BILLING_BANK_ACCOUNT_NAME ?? "",
    amount,
    instructions:
      process.env.BILLING_MANUAL_INSTRUCTIONS ??
      "Transfer sesuai nominal lalu unggah bukti pembayaran.",
  };
}

export const manualTransferProvider: BillingProvider = {
  code: "MANUAL_TRANSFER",
  async createCheckout(input) {
    return {
      providerRef: `manual-${input.invoiceId}`,
      instructions: getManualTransferInstructions(input.amount),
    };
  },
  async verifyWebhook() {
    throw new Error("Manual transfer tidak menggunakan webhook");
  },
};

export function getBillingProvider(code: string): BillingProvider | undefined {
  if (code === manualTransferProvider.code) return manualTransferProvider;
  if (code === midtransProvider.code) return midtransProvider;
  return undefined;
}
