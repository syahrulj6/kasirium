import type { NextApiRequest, NextApiResponse } from "next";

import { db } from "~/server/db";
import { logger } from "~/server/logger";

type HealthResponse = {
  status: "ok" | "degraded";
  uptime: number;
  checks: {
    database: "ok" | "error";
  };
  timestamp: string;
};

export default async function healthHandler(
  _req: NextApiRequest,
  res: NextApiResponse<HealthResponse>,
) {
  const startedAt = Date.now();

  try {
    await db.$queryRaw`SELECT 1`;
    res.status(200).json({
      status: "ok",
      uptime: Math.round(process.uptime()),
      checks: { database: "ok" },
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    logger.error({ err }, "Health check failed");
    res.status(503).json({
      status: "degraded",
      uptime: Math.round(process.uptime()),
      checks: { database: "error" },
      timestamp: new Date().toISOString(),
    });
  } finally {
    logger.debug({ durationMs: Date.now() - startedAt }, "Health check");
  }
}
