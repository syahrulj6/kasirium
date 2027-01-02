import crypto from "node:crypto";

import { logger } from "~/server/logger";
import type { BillingProvider } from "~/modules/billing/providers/types";

export function isMidtransConfigured(): boolean {
  return Boolean(
    process.env.MIDTRANS_SERVER_KEY && process.env.MIDTRANS_CLIENT_KEY,
  );
}

function snapBaseUrl(): string {
  return process.env.MIDTRANS_IS_PRODUCTION === "true"
    ? "https://app.midtrans.com"
    : "https://app.sandbox.midtrans.com";
}

function coreBaseUrl(): string {
  return process.env.MIDTRANS_IS_PRODUCTION === "true"
    ? "https://api.midtrans.com"
    : "https://api.sandbox.midtrans.com";
}

export async function getMidtransTransactionStatus(orderId: string) {
  const serverKey = process.env.MIDTRANS_SERVER_KEY;
  if (!serverKey) {
    throw new Error("MIDTRANS_SERVER_KEY belum diatur");
  }
  const response = await fetch(
    `${coreBaseUrl()}/v2/${encodeURIComponent(orderId)}/status`,
    {
      headers: {
        Accept: "application/json",
        Authorization: `Basic ${Buffer.from(`${serverKey}:`).toString("base64")}`,
      },
    },
  );
  const text = await response.text();
  if (!response.ok) {
    let detail = text.slice(0, 300);
    try {
      const parsed = JSON.parse(text) as { status_message?: string };
      if (parsed.status_message) detail = parsed.status_message;
    } catch {
      // Keep raw snippet.
    }
    throw new Error(
      `Gagal cek status Midtrans (${response.status}): ${detail}`,
    );
  }
  return JSON.parse(text) as {
    transaction_status?: string;
    transaction_id?: string;
    order_id?: string;
    gross_amount?: string;
    transaction_time?: string;
    settlement_time?: string;
    status_code?: string;
    status_message?: string;
  };
}

type MidtransWebhookPayload = {
  order_id?: string;
  status_code?: string;
  gross_amount?: string;
  signature_key?: string;
  transaction_status?: string;
  transaction_id?: string;
  settlement_time?: string;
  transaction_time?: string;
};

export function buildMidtransSignature(input: {
  orderId: string;
  statusCode: string;
  grossAmount: string;
  serverKey: string;
}): string {
  return crypto
    .createHash("sha512")
    .update(
      `${input.orderId}${input.statusCode}${input.grossAmount}${input.serverKey}`,
    )
    .digest("hex");
}

export function mapMidtransStatus(
  status: string,
):
  | "payment.paid"
  | "payment.pending"
  | "payment.failed"
  | "payment.expired"
  | "payment.refunded"
  | null {
  if (status === "capture" || status === "settlement") return "payment.paid";
  if (status === "pending") return "payment.pending";
  if (status === "deny" || status === "cancel" || status === "failure") {
    return "payment.failed";
  }
  if (status === "expire") return "payment.expired";
  if (status === "refund" || status === "partial_refund") {
    return "payment.refunded";
  }
  return null;
}

export const midtransProvider: BillingProvider = {
  code: "MIDTRANS",
  async createCheckout(input) {
    const serverKey = process.env.MIDTRANS_SERVER_KEY;
    if (!serverKey) {
      throw new Error("MIDTRANS_SERVER_KEY belum diatur");
    }

    if (!/^[A-Za-z0-9._~-]{1,50}$/.test(input.invoiceNo)) {
      throw new Error(
        "Nomor invoice tidak valid untuk Midtrans (hanya alfanumerik dan - _ ~ . maksimal 50 karakter)",
      );
    }

    const grossAmount = Math.round(Number(input.amount));
    if (!Number.isFinite(grossAmount) || grossAmount <= 0) {
      throw new Error("Nominal invoice tidak valid untuk Midtrans");
    }

    const response = await fetch(`${snapBaseUrl()}/snap/v1/transactions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: `Basic ${Buffer.from(`${serverKey}:`).toString("base64")}`,
      },
      body: JSON.stringify({
        transaction_details: {
          order_id: input.invoiceNo,
          gross_amount: grossAmount,
        },
        ...(input.customerEmail
          ? { customer_details: { email: input.customerEmail } }
          : {}),
        callbacks: {
          finish: input.successUrl,
          error: input.failureUrl,
        },
      }),
    });

    if (!response.ok) {
      const responseText = await response.text();
      let detail = responseText.slice(0, 500);
      try {
        const parsed = JSON.parse(responseText) as {
          error_messages?: string[];
          status_message?: string;
        };
        const messages = parsed.error_messages?.length
          ? parsed.error_messages
          : parsed.status_message
            ? [parsed.status_message]
            : [];
        if (messages.length > 0) detail = messages.join("; ");
      } catch {
        // Keep raw response snippet as detail.
      }
      logger.warn(
        {
          status: response.status,
          body: responseText.slice(0, 2000),
          invoiceNo: input.invoiceNo,
        },
        "Midtrans createCheckout failed",
      );
      throw new Error(
        `Midtrans gagal membuat transaksi (${response.status}): ${detail}`,
      );
    }

    const data = (await response.json()) as {
      token?: string;
      redirect_url?: string;
    };
    if (!data.token || !data.redirect_url) {
      throw new Error("Respons Midtrans tidak valid");
    }

    return {
      providerRef: data.token,
      checkoutUrl: data.redirect_url,
    };
  },
  async verifyWebhook({ rawBody }) {
    const serverKey = process.env.MIDTRANS_SERVER_KEY;
    if (!serverKey) {
      throw new Error("MIDTRANS_SERVER_KEY belum diatur");
    }

    let payload: MidtransWebhookPayload;
    try {
      payload = JSON.parse(rawBody) as MidtransWebhookPayload;
    } catch {
      throw new Error("Payload webhook bukan JSON yang valid");
    }

    const {
      order_id: orderId,
      status_code: statusCode,
      gross_amount: grossAmount,
      signature_key: signatureKey,
      transaction_status: transactionStatus,
      transaction_id: transactionId,
    } = payload;

    if (
      !orderId ||
      !statusCode ||
      !grossAmount ||
      !signatureKey ||
      !transactionStatus ||
      !transactionId
    ) {
      throw new Error("Payload webhook Midtrans tidak lengkap");
    }

    const expected = buildMidtransSignature({
      orderId,
      statusCode,
      grossAmount,
      serverKey,
    });
    const expectedBuffer = Buffer.from(expected);
    const providedBuffer = Buffer.from(signatureKey);
    if (
      expectedBuffer.length !== providedBuffer.length ||
      !crypto.timingSafeEqual(expectedBuffer, providedBuffer)
    ) {
      throw new Error("Signature webhook Midtrans tidak valid");
    }

    const type = mapMidtransStatus(transactionStatus);
    if (!type) {
      throw new Error(`Status Midtrans tidak dikenal: ${transactionStatus}`);
    }

    const paidAt = payload.settlement_time
      ? new Date(payload.settlement_time)
      : payload.transaction_time
        ? new Date(payload.transaction_time)
        : undefined;

    return {
      eventId: `${transactionId}:${transactionStatus}`,
      type,
      providerPaymentId: transactionId,
      invoiceNo: orderId,
      amount: grossAmount,
      paidAt,
      raw: payload,
    };
  },
};
