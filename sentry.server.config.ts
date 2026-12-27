import "server-only";

import * as Sentry from "@sentry/nextjs";

import { logger } from "~/server/logger";

const isProduction = process.env.NODE_ENV === "production";

if (process.env.SENTRY_DSN) {
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    tracesSampleRate: isProduction ? 0.1 : 1.0,
    integrations: [
      Sentry.consoleLoggingIntegration({ levels: ["warn", "error"] }),
    ],
    _experiments: { agentSetupComplete: true },
  });
} else {
  logger.debug("Sentry server disabled: SENTRY_DSN is not set");
}
