import crypto from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";

import { decryptSecret, encryptSecret } from "~/server/crypto";
import {
  createMidtransQrisCharge,
  mapMidtransPosStatus,
  verifyMidtransPosWebhook,
} from "~/modules/payment-gateway/midtrans";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("secret encryption", () => {
  it("encrypts and decrypts roundtrip", () => {
    vi.stubEnv("GATEWAY_ENCRYPTION_KEY", "unit-test-key");
    const encrypted = encryptSecret("SB-Mid-server-secret");
    expect(encrypted).not.toContain("SB-Mid-server-secret");
    expect(decryptSecret(encrypted)).toBe("SB-Mid-server-secret");
  });

  it("fails for tampered payload", () => {
    vi.stubEnv("GATEWAY_ENCRYPTION_KEY", "unit-test-key");
    const encrypted = encryptSecret("secret");
    const parts = encrypted.split(".");
    expect(() => decryptSecret(`${parts[0]}.${parts[1]}.invalid`)).toThrow();
  });
});

describe("midtrans pos helpers", () => {
  it("maps statuses", () => {
    expect(mapMidtransPosStatus("settlement")).toBe("payment.paid");
    expect(mapMidtransPosStatus("capture")).toBe("payment.paid");
    expect(mapMidtransPosStatus("pending")).toBe("payment.pending");
    expect(mapMidtransPosStatus("deny")).toBe("payment.failed");
    expect(mapMidtransPosStatus("expire")).toBe("payment.expired");
    expect(mapMidtransPosStatus("refund")).toBe("payment.refunded");
    expect(mapMidtransPosStatus("unknown")).toBeNull();
  });

  it("verifies webhook signature", () => {
    const serverKey = "SB-Mid-server-test";
    const orderId = "POS-123";
    const statusCode = "200";
    const grossAmount = "10000.00";
    const signature = crypto
      .createHash("sha512")
      .update(`${orderId}${statusCode}${grossAmount}${serverKey}`)
      .digest("hex");
    const rawBody = JSON.stringify({
      order_id: orderId,
      status_code: statusCode,
      gross_amount: grossAmount,
      signature_key: signature,
      transaction_status: "settlement",
      transaction_id: "txn-1",
      transaction_time: "2026-01-01 10:00:00",
    });

    const event = verifyMidtransPosWebhook({ rawBody, serverKey });
    expect(event.type).toBe("payment.paid");
    expect(event.providerOrderId).toBe(orderId);
    expect(event.providerPaymentId).toBe("txn-1");
    expect(event.eventId).toBe("txn-1:settlement");

    expect(() =>
      verifyMidtransPosWebhook({
        rawBody: rawBody.replace("10000.00", "20000.00"),
        serverKey,
      }),
    ).toThrow(/Signature/);
  });

  it("creates qris charge via Core API", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          status_code: "201",
          transaction_id: "txn-9",
          transaction_status: "pending",
          order_id: "POS-abc",
          gross_amount: "15000.00",
          actions: [
            {
              name: "generate-qr-code",
              method: "GET",
              url: "https://api.sandbox.midtrans.com/v2/qris/qr.png",
            },
          ],
        }),
        { status: 201, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await createMidtransQrisCharge({
      serverKey: "SB-Mid-server-test",
      isProduction: false,
      orderId: "POS-abc",
      amount: "15000",
    });

    expect(result.providerPaymentId).toBe("txn-9");
    expect(result.qrUrl).toBe(
      "https://api.sandbox.midtrans.com/v2/qris/qr.png",
    );
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.sandbox.midtrans.com/v2/charge");
    const body = JSON.parse(String(init.body)) as {
      payment_type: string;
      transaction_details: { order_id: string; gross_amount: number };
    };
    expect(body.payment_type).toBe("qris");
    expect(body.transaction_details).toEqual({
      order_id: "POS-abc",
      gross_amount: 15000,
    });
  });
});
