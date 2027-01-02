import crypto from "node:crypto";

function coreBaseUrl(isProduction: boolean): string {
  return isProduction
    ? "https://api.midtrans.com"
    : "https://api.sandbox.midtrans.com";
}

function authHeader(serverKey: string): string {
  return `Basic ${Buffer.from(`${serverKey}:`).toString("base64")}`;
}

export type MidtransPosEventType =
  | "payment.paid"
  | "payment.pending"
  | "payment.failed"
  | "payment.expired"
  | "payment.refunded";

export type MidtransPosWebhookEvent = {
  eventId: string;
  type: MidtransPosEventType;
  providerPaymentId: string;
  providerOrderId: string;
  amount?: string;
  paidAt?: Date;
  raw: unknown;
};

export function mapMidtransPosStatus(
  status: string,
): MidtransPosEventType | null {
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

export async function createMidtransQrisCharge(input: {
  serverKey: string;
  isProduction: boolean;
  orderId: string;
  amount: string;
  customerEmail?: string;
  customerName?: string;
  expiresMinutes?: number;
}) {
  if (!/^[A-Za-z0-9._~-]{1,50}$/.test(input.orderId)) {
    throw new Error("Order ID tidak valid untuk Midtrans");
  }
  const grossAmount = Math.round(Number(input.amount));
  if (!Number.isFinite(grossAmount) || grossAmount <= 0) {
    throw new Error("Nominal tidak valid");
  }

  const response = await fetch(`${coreBaseUrl(input.isProduction)}/v2/charge`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      Authorization: authHeader(input.serverKey),
    },
    body: JSON.stringify({
      payment_type: "qris",
      transaction_details: {
        order_id: input.orderId,
        gross_amount: grossAmount,
      },
      ...(input.customerEmail || input.customerName
        ? {
            customer_details: {
              ...(input.customerEmail ? { email: input.customerEmail } : {}),
              ...(input.customerName ? { first_name: input.customerName } : {}),
            },
          }
        : {}),
      expiry: {
        unit: "minutes",
        duration: input.expiresMinutes ?? 15,
      },
    }),
  });

  const text = await response.text();
  let data: {
    status_code?: string;
    status_message?: string;
    transaction_id?: string;
    transaction_status?: string;
    order_id?: string;
    gross_amount?: string;
    actions?: Array<{ name?: string; method?: string; url?: string }>;
    error_messages?: string[];
  } = {};
  try {
    data = JSON.parse(text) as typeof data;
  } catch {
    // Keep empty parsed object; detail below uses raw text.
  }

  if (
    !response.ok ||
    (data.status_code && !["200", "201"].includes(data.status_code))
  ) {
    const detail =
      data.error_messages?.join("; ") ||
      data.status_message ||
      text.slice(0, 300);
    throw new Error(`Midtrans gagal membuat QRIS: ${detail}`);
  }

  const qrAction = data.actions?.find(
    (action) => action.name === "generate-qr-code",
  );
  const qrUrl = qrAction?.url;
  if (!qrUrl) {
    throw new Error("Midtrans tidak mengembalikan URL QR");
  }

  const expiresAt = new Date(
    Date.now() + (input.expiresMinutes ?? 15) * 60 * 1000,
  );

  return {
    providerPaymentId: data.transaction_id ?? input.orderId,
    qrUrl,
    expiresAt,
    raw: data,
  };
}

export function verifyMidtransPosWebhook(input: {
  rawBody: string;
  serverKey: string;
}): MidtransPosWebhookEvent {
  let payload: {
    order_id?: string;
    status_code?: string;
    gross_amount?: string;
    signature_key?: string;
    transaction_status?: string;
    transaction_id?: string;
    settlement_time?: string;
    transaction_time?: string;
  };
  try {
    payload = JSON.parse(input.rawBody) as typeof payload;
  } catch {
    throw new Error("Payload webhook bukan JSON valid");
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
    throw new Error("Payload webhook tidak lengkap");
  }

  const expected = crypto
    .createHash("sha512")
    .update(`${orderId}${statusCode}${grossAmount}${input.serverKey}`)
    .digest("hex");
  const expectedBuffer = Buffer.from(expected);
  const providedBuffer = Buffer.from(signatureKey);
  if (
    expectedBuffer.length !== providedBuffer.length ||
    !crypto.timingSafeEqual(expectedBuffer, providedBuffer)
  ) {
    throw new Error("Signature webhook Midtrans tidak valid");
  }

  const type = mapMidtransPosStatus(transactionStatus);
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
    providerOrderId: orderId,
    amount: grossAmount,
    paidAt,
    raw: payload,
  };
}

export async function getMidtransPosStatus(input: {
  serverKey: string;
  isProduction: boolean;
  orderId: string;
}) {
  const response = await fetch(
    `${coreBaseUrl(input.isProduction)}/v2/${encodeURIComponent(input.orderId)}/status`,
    {
      headers: {
        Accept: "application/json",
        Authorization: authHeader(input.serverKey),
      },
    },
  );
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`Cek status Midtrans gagal (${response.status})`);
  }
  return JSON.parse(text) as {
    transaction_status?: string;
    status_code?: string;
    status_message?: string;
    transaction_id?: string;
    gross_amount?: string;
    order_id?: string;
    transaction_time?: string;
    settlement_time?: string;
    signature_key?: string;
  };
}

export async function checkMidtransServerKey(input: {
  serverKey: string;
  isProduction: boolean;
}) {
  try {
    const response = await fetch(
      `${coreBaseUrl(input.isProduction)}/v2/KASIRIUM-CONNECTION-TEST/status`,
      {
        headers: {
          Accept: "application/json",
          Authorization: authHeader(input.serverKey),
        },
      },
    );
    if (response.status === 401 || response.status === 403) {
      return { ok: false, message: "Server key tidak valid atau tidak aktif" };
    }
    return { ok: true, message: "Koneksi Midtrans berhasil" };
  } catch {
    return { ok: false, message: "Tidak dapat terhubung ke Midtrans" };
  }
}
