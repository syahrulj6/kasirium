import { NextResponse } from "next/server";

import { db } from "~/server/db";
import { logger } from "~/server/logger";
import { getActiveMerchantGatewayConfig } from "~/modules/payment-gateway/service";
import { verifyMidtransPosWebhook } from "~/modules/payment-gateway/midtrans";
import { applyPosMidtransEvent } from "~/modules/sales/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const rawBody = await request.text();
  try {
    let orderId: string | undefined;
    try {
      const parsed = JSON.parse(rawBody) as { order_id?: string };
      orderId = parsed.order_id;
    } catch {
      return NextResponse.json(
        { error: "Payload webhook tidak valid" },
        { status: 400 },
      );
    }

    if (!orderId) {
      return NextResponse.json(
        { error: "order_id wajib ada" },
        { status: 400 },
      );
    }

    const payment = await db.payment.findFirst({
      where: { provider: "MIDTRANS", providerOrderId: orderId },
      select: { merchantId: true },
    });
    if (!payment) {
      return NextResponse.json(
        { received: true, ignored: true },
        { status: 200 },
      );
    }

    const gateway = await getActiveMerchantGatewayConfig(payment.merchantId);
    if (!gateway) {
      return NextResponse.json(
        { error: "Gateway Midtrans merchant belum aktif" },
        { status: 400 },
      );
    }

    const event = verifyMidtransPosWebhook({
      rawBody,
      serverKey: gateway.serverKey,
    });
    const result = await applyPosMidtransEvent(event);
    return NextResponse.json(
      { received: true, duplicate: result.duplicate },
      { status: 200 },
    );
  } catch (error) {
    logger.warn({ err: error }, "POS Midtrans webhook failed");
    return NextResponse.json({ error: "Webhook tidak valid" }, { status: 400 });
  }
}
