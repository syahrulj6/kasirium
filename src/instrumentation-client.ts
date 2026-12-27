import * as Sentry from "@sentry/nextjs";

const isProduction = process.env.NODE_ENV === "production";

if (process.env.NEXT_PUBLIC_SENTRY_DSN) {
  Sentry.init({
    dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
    tracesSampleRate: isProduction ? 0.1 : 1.0,
    integrations: [Sentry.consoleLoggingIntegration({ levels: ["error"] })],
    replaysOnErrorSampleRate: 0,
    replaysSessionSampleRate: 0,
  });
}

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
