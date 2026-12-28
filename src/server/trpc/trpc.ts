import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import { z } from "zod";

import { logger } from "~/server/logger";
import { findMembershipForScope, hasPermission } from "~/server/auth/authorize";
import type { PermissionCode } from "~/server/auth/permissions";
import type { TRPCContext } from "~/server/trpc/context";

const t = initTRPC.context<TRPCContext>().create({
  transformer: superjson,
  errorFormatter({ shape, error }) {
    return {
      ...shape,
      data: {
        ...shape.data,
        zodError:
          error.cause instanceof z.ZodError ? error.cause.flatten() : null,
      },
    };
  },
});

export const createTRPCRouter = t.router;
export const createCallerFactory = t.createCallerFactory;

const rateLimitStore = new Map<string, { count: number; resetAt: number }>();
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX = process.env.NODE_ENV === "production" ? 120 : 300;

const rateLimitMiddleware = t.middleware(async ({ ctx, next, path }) => {
  const requestHeaders = ctx.headers;
  const forwarded = requestHeaders?.get("x-forwarded-for");
  const ip = forwarded?.split(",")[0]?.trim() ?? "unknown";
  const now = Date.now();
  const entry = rateLimitStore.get(ip);

  if (!entry || entry.resetAt <= now) {
    rateLimitStore.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
  } else {
    entry.count += 1;
    if (entry.count > RATE_LIMIT_MAX) {
      logger.warn({ path, ip }, "tRPC rate limit exceeded");
      throw new TRPCError({
        code: "TOO_MANY_REQUESTS",
        message: "Rate limit exceeded",
      });
    }
  }

  return next();
});

const timingMiddleware = t.middleware(async ({ next, path, type }) => {
  const start = Date.now();
  const result = await next();
  const durationMs = Date.now() - start;

  if (result.ok) {
    logger.debug({ path, type, durationMs }, "tRPC procedure completed");
  } else {
    logger.warn(
      { path, type, durationMs, error: result.error.message },
      "tRPC procedure failed",
    );
  }

  return result;
});

const requireAuthMiddleware = t.middleware(({ ctx, next }) => {
  if (!ctx.user || !ctx.session) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "Unauthorized" });
  }

  return next({
    ctx,
  });
});

export const publicProcedure = t.procedure
  .use(rateLimitMiddleware)
  .use(timingMiddleware);

export const protectedProcedure = publicProcedure.use(requireAuthMiddleware);

export const permissionScopeSchema = z.object({
  merchantId: z.uuid(),
  outletId: z.uuid().optional(),
});

export type PermissionScope = z.infer<typeof permissionScopeSchema>;

export function permissionProcedure(permission: PermissionCode) {
  return protectedProcedure
    .input(permissionScopeSchema)
    .use(async ({ ctx, input, next }) => {
      const membership = findMembershipForScope(ctx.memberships, input);

      if (!membership) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Anda bukan anggota aktif merchant/outlet ini",
        });
      }

      if (!hasPermission(membership, permission)) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: `Permission tidak cukup: ${permission}`,
        });
      }

      return next({
        ctx: { ...ctx, membership },
      });
    });
}
