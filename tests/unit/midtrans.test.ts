import crypto from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";

import { parseCsv } from "~/lib/csv";
import {
  buildMidtransSignature,
  mapMidtransStatus,
  midtransProvider,
} from "~/modules/billing/providers/midtrans";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("parseCsv", () => {
  it("parses quotes, escaped quotes, and CRLF", () => {
    const rows = parseCsv(
      'sku,name\r\nA1,"Produk ""Spesial"", Besar"\r\nA2,Biasa\r\n',
    );
    expect(rows).toEqual([
      ["sku", "name"],
      ["A1", 'Produk "Spesial", Besar'],
      ["A2", "Biasa"],
    ]);
  });

  it("skips blank rows and strips BOM", () => {
    const rows = parseCsv("\uFEFFa,b\n\n1,2\n");
    expect(rows).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });
});

describe("midtrans provider", () => {
  it("verifies webhook signature and maps settlement to payment.paid", async () => {
    vi.stubEnv("MIDTRANS_SERVER_KEY", "test-server-key");
    const orderId = "INV-BILL-202601-0001";
    const statusCode = "200";
    const grossAmount = "99000.00";
    const signature = buildMidtransSignature({
      orderId,
      statusCode,
      grossAmount,
      serverKey: "test-server-key",
    });
    const rawBody = JSON.stringify({
      order_id: orderId,
      status_code: statusCode,
      gross_amount: grossAmount,
      signature_key: signature,
      transaction_status: "settlement",
      transaction_id: "txn-123",
      transaction_time: "2026-01-01 10:00:00",
    });

    const event = await midtransProvider.verifyWebhook({
      rawBody,
      headers: {},
    });
    expect(event.type).toBe("payment.paid");
    expect(event.providerPaymentId).toBe("txn-123");
    expect(event.invoiceNo).toBe(orderId);
    expect(event.amount).toBe(grossAmount);
    expect(event.eventId).toBe("txn-123:settlement");
  });

  it("rejects invalid signatures", async () => {
    vi.stubEnv("MIDTRANS_SERVER_KEY", "test-server-key");
    const rawBody = JSON.stringify({
      order_id: "INV-1",
      status_code: "200",
      gross_amount: "10000.00",
      signature_key: "deadbeef",
      transaction_status: "capture",
      transaction_id: "txn-1",
    });
    await expect(
      midtransProvider.verifyWebhook({ rawBody, headers: {} }),
    ).rejects.toThrow(/Signature/);
  });

  it("maps midtrans statuses", () => {
    expect(mapMidtransStatus("capture")).toBe("payment.paid");
    expect(mapMidtransStatus("settlement")).toBe("payment.paid");
    expect(mapMidtransStatus("deny")).toBe("payment.failed");
    expect(mapMidtransStatus("expire")).toBe("payment.expired");
    expect(mapMidtransStatus("refund")).toBe("payment.refunded");
    expect(mapMidtransStatus("pending")).toBe("payment.pending");
  });

  it("creates a Snap checkout via Basic auth", async () => {
    vi.stubEnv("MIDTRANS_SERVER_KEY", "test-server-key");
    vi.stubEnv("MIDTRANS_CLIENT_KEY", "test-client-key");
    vi.stubEnv("MIDTRANS_IS_PRODUCTION", "false");

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          token: "snap-token",
          redirect_url:
            "https://app.sandbox.midtrans.com/snap/v2/vtweb/snap-token",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await midtransProvider.createCheckout({
      merchantId: "m-1",
      invoiceId: "inv-1",
      invoiceNo: "INV-BILL-202601-0001",
      amount: "99000",
      currency: "IDR",
      customerEmail: "owner@test.local",
      successUrl: "http://localhost:4000/dashboard/billing",
      failureUrl: "http://localhost:4000/dashboard/billing?status=failed",
    });

    expect(result).toEqual({
      providerRef: "snap-token",
      checkoutUrl: "https://app.sandbox.midtrans.com/snap/v2/vtweb/snap-token",
    });
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("app.sandbox.midtrans.com/snap/v1/transactions");
    expect(init.method).toBe("POST");
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe(
      `Basic ${Buffer.from("test-server-key:").toString("base64")}`,
    );
    const body = JSON.parse(String(init.body)) as {
      transaction_details: { order_id: string; gross_amount: number };
    };
    expect(body.transaction_details).toEqual({
      order_id: "INV-BILL-202601-0001",
      gross_amount: 99000,
    });
    expect(crypto).toBeDefined();
  });

  it("rejects invoice numbers with characters not allowed by Midtrans", async () => {
    vi.stubEnv("MIDTRANS_SERVER_KEY", "test-server-key");
    await expect(
      midtransProvider.createCheckout({
        merchantId: "m-1",
        invoiceId: "inv-1",
        invoiceNo: "INV-BILL/202601/0001",
        amount: "99000",
        currency: "IDR",
        successUrl: "http://localhost:4000/dashboard/billing",
        failureUrl: "http://localhost:4000/dashboard/billing?status=failed",
      }),
    ).rejects.toThrow(/Nomor invoice tidak valid/);
  });

  it("surfaces Midtrans error messages", async () => {
    vi.stubEnv("MIDTRANS_SERVER_KEY", "test-server-key");
    vi.stubEnv("MIDTRANS_CLIENT_KEY", "test-client-key");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            error_messages: ["transaction_details.order_id is invalid"],
          }),
          { status: 400, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );

    await expect(
      midtransProvider.createCheckout({
        merchantId: "m-1",
        invoiceId: "inv-1",
        invoiceNo: "INV-BILL-202601-0001",
        amount: "99000",
        currency: "IDR",
        successUrl: "http://localhost:4000/dashboard/billing",
        failureUrl: "http://localhost:4000/dashboard/billing?status=failed",
      }),
    ).rejects.toThrow(/order_id is invalid/);
  });
});
