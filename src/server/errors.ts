import { TRPCError } from "@trpc/server";

export class AppError extends Error {
  readonly code: string;
  readonly httpStatus: number;
  readonly details?: Record<string, unknown>;

  constructor(
    code: string,
    message: string,
    options?: { httpStatus?: number; details?: Record<string, unknown> },
  ) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.httpStatus = options?.httpStatus ?? 400;
    this.details = options?.details;
  }
}

const TRPC_CODE_MAP: Record<string, TRPCError["code"]> = {
  UNAUTHORIZED: "UNAUTHORIZED",
  FORBIDDEN: "FORBIDDEN",
  NOT_FOUND: "NOT_FOUND",
  CONFLICT: "CONFLICT",
  TOO_MANY_REQUESTS: "TOO_MANY_REQUESTS",
};

export function appErrorToTRPCError(error: AppError): TRPCError {
  return new TRPCError({
    code: TRPC_CODE_MAP[error.code] ?? "BAD_REQUEST",
    message: error.message,
    cause: error,
  });
}
