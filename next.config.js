import { withSentryConfig } from "@sentry/nextjs/config";

import "./src/env.js";

/** @type {import("next").NextConfig} */
const config = {
  reactStrictMode: true,
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
      },
      {
        protocol: "https",
        hostname: "api.sandbox.midtrans.com",
      },
      {
        protocol: "https",
        hostname: "api.midtrans.com",
      },
      {
        protocol: "https",
        hostname: "app.sandbox.midtrans.com",
      },
      {
        protocol: "https",
        hostname: "app.midtrans.com",
      },
    ],
  },
  serverExternalPackages: ["pino", "pino-pretty", "pg", "cloudinary"],
};

const shouldEnableSentry =
  Boolean(process.env.SENTRY_DSN) &&
  Boolean(process.env.NEXT_PUBLIC_SENTRY_DSN);

export default shouldEnableSentry
  ? withSentryConfig(config, {
      org: process.env.SENTRY_ORG,
      project: process.env.SENTRY_PROJECT,
      widenClientFileUpload: false,
      tunnelRoute: "/monitoring",
    })
  : config;
