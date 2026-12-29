import { NextResponse } from "next/server";

import { logger } from "~/server/logger";
import { getBillingProvider } from "~/modules/billing/providers/manual";
import { handleBillingWebhook } from "~/modules/billing/webhook";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ provider: string }> },
) {
  const { provider: providerParam } = await context.params;
  const provider = getBillingProvider(providerParam.toUpperCase());

  if (!provider) {
    return NextResponse.json(
      { error: "Provider billing tidak dikenal" },
      { status: 404 },
    );
  }

  if (provider.code === "MANUAL_TRANSFER") {
    return NextResponse.json(
      { error: "Provider ini tidak menggunakan webhook" },
      { status: 400 },
    );
  }

  const rawBody = await request.text();
  const headers: Record<string, string> = {};
  request.headers.forEach((value, key) => {
    headers[key] = value;
  });

  try {
    const event = await provider.verifyWebhook({ rawBody, headers });
    const result = await handleBillingWebhook({
      provider: provider.code,
      event,
    });
    return NextResponse.json(
      { received: true, duplicate: result.duplicate },
      { status: 200 },
    );
  } catch (error) {
    logger.warn(
      { err: error, provider: provider.code },
      "Billing webhook failed",
    );
    return NextResponse.json({ error: "Webhook tidak valid" }, { status: 400 });
  }
}
