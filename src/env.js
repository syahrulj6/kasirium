import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

const optionalString = z.string().min(1).optional();

export const env = createEnv({
  server: {
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    BETTER_AUTH_SECRET: z
      .string()
      .min(32)
      .default("kasirium-local-better-auth-secret-change-me"),
    BETTER_AUTH_URL: z.url().default("http://localhost:4000"),
    DATABASE_URL: z.url(),
    LOG_LEVEL: z
      .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
      .default("info"),
    SENTRY_DSN: z.url().optional(),
    SMTP_HOST: optionalString,
    SMTP_PORT: z.coerce.number().int().positive().default(587),
    SMTP_SECURE: z.stringbool().default(false),
    SMTP_USER: optionalString,
    SMTP_PASS: optionalString,
    SMTP_FROM: optionalString,
    RESEND_API_KEY: optionalString,
    CLOUDINARY_CLOUD_NAME: optionalString,
    CLOUDINARY_API_KEY: optionalString,
    CLOUDINARY_API_SECRET: optionalString,
    BILLING_DEFAULT_PLAN: z.string().min(1).default("FREE"),
    BILLING_TRIAL_DAYS: z.coerce.number().int().min(0).default(14),
    BILLING_GRACE_PERIOD_DAYS: z.coerce.number().int().min(0).default(7),
    BILLING_BANK_NAME: optionalString,
    BILLING_BANK_ACCOUNT_NUMBER: optionalString,
    BILLING_BANK_ACCOUNT_NAME: optionalString,
    BILLING_MANUAL_INSTRUCTIONS: optionalString,
    MIDTRANS_SERVER_KEY: optionalString,
    MIDTRANS_CLIENT_KEY: optionalString,
    MIDTRANS_IS_PRODUCTION: z.stringbool().default(false),
    GATEWAY_ENCRYPTION_KEY: optionalString,
  },
  client: {
    NEXT_PUBLIC_BASE_URL: z.url(),
    NEXT_PUBLIC_GA_ID: optionalString,
    NEXT_PUBLIC_SENTRY_DSN: z.url().optional(),
  },
  runtimeEnv: {
    NODE_ENV: process.env.NODE_ENV,
    BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
    BETTER_AUTH_URL: process.env.BETTER_AUTH_URL,
    DATABASE_URL: process.env.DATABASE_URL,
    LOG_LEVEL: process.env.LOG_LEVEL,
    SENTRY_DSN: process.env.SENTRY_DSN,
    SMTP_HOST: process.env.SMTP_HOST,
    SMTP_PORT: process.env.SMTP_PORT,
    SMTP_SECURE: process.env.SMTP_SECURE,
    SMTP_USER: process.env.SMTP_USER,
    SMTP_PASS: process.env.SMTP_PASS,
    SMTP_FROM: process.env.SMTP_FROM,
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    CLOUDINARY_CLOUD_NAME: process.env.CLOUDINARY_CLOUD_NAME,
    CLOUDINARY_API_KEY: process.env.CLOUDINARY_API_KEY,
    CLOUDINARY_API_SECRET: process.env.CLOUDINARY_API_SECRET,
    BILLING_DEFAULT_PLAN: process.env.BILLING_DEFAULT_PLAN,
    BILLING_TRIAL_DAYS: process.env.BILLING_TRIAL_DAYS,
    BILLING_GRACE_PERIOD_DAYS: process.env.BILLING_GRACE_PERIOD_DAYS,
    BILLING_BANK_NAME: process.env.BILLING_BANK_NAME,
    BILLING_BANK_ACCOUNT_NUMBER: process.env.BILLING_BANK_ACCOUNT_NUMBER,
    BILLING_BANK_ACCOUNT_NAME: process.env.BILLING_BANK_ACCOUNT_NAME,
    BILLING_MANUAL_INSTRUCTIONS: process.env.BILLING_MANUAL_INSTRUCTIONS,
    MIDTRANS_SERVER_KEY: process.env.MIDTRANS_SERVER_KEY,
    MIDTRANS_CLIENT_KEY: process.env.MIDTRANS_CLIENT_KEY,
    MIDTRANS_IS_PRODUCTION: process.env.MIDTRANS_IS_PRODUCTION,
    GATEWAY_ENCRYPTION_KEY: process.env.GATEWAY_ENCRYPTION_KEY,
    NEXT_PUBLIC_BASE_URL: process.env.NEXT_PUBLIC_BASE_URL,
    NEXT_PUBLIC_GA_ID: process.env.NEXT_PUBLIC_GA_ID,
    NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN,
  },
  skipValidation: Boolean(process.env.SKIP_ENV_VALIDATION),
  emptyStringAsUndefined: true,
});
