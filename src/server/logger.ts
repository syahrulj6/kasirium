import pino, { type Logger } from "pino";

const REDACT_PATHS = [
  "req.headers.cookie",
  "req.headers.authorization",
  "res.headers['set-cookie']",
  "password",
  "passwordHash",
  "token",
  "secret",
  "mfaSecret",
  "apiKey",
  "*.password",
  "*.passwordHash",
  "*.token",
  "*.secret",
  "*.mfaSecret",
  "*.apiKey",
];

const globalForLogger = globalThis as unknown as { logger?: Logger };

function createLogger(): Logger {
  const level = process.env.LOG_LEVEL ?? "info";
  const isDev = process.env.NODE_ENV === "development";

  return pino({
    level,
    redact: { paths: REDACT_PATHS, censor: "[REDACTED]" },
    timestamp: pino.stdTimeFunctions.isoTime,
    ...(isDev
      ? {
          transport: {
            target: "pino-pretty",
            options: {
              colorize: true,
              singleLine: true,
              translateTime: "SYS:standard",
            },
          },
        }
      : {}),
  });
}

export const logger: Logger = globalForLogger.logger ?? createLogger();

if (process.env.NODE_ENV !== "production") globalForLogger.logger = logger;

export function createRequestLogger(context: Record<string, unknown>) {
  return logger.child(context);
}
