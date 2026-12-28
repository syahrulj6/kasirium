import { NextResponse } from "next/server";

import { db } from "~/server/db";
import { logger } from "~/server/logger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await db.$queryRaw`SELECT 1`;
    return NextResponse.json({
      status: "ok",
      uptime: Math.round(process.uptime()),
      checks: { database: "ok" },
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    logger.error({ err }, "Health check failed");
    return NextResponse.json(
      {
        status: "degraded",
        uptime: Math.round(process.uptime()),
        checks: { database: "error" },
        timestamp: new Date().toISOString(),
      },
      { status: 503 },
    );
  }
}
