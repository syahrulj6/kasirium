import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import { z } from "zod";

import { logger } from "~/server/logger";
import {
  findMembershipForPermission,
  findMembershipForScope,
  findMembershipsForScope,
} from "~/server/auth/authorize";
import type { PermissionCode } from "~/server/auth/permissions";
import { AppError, appErrorToTRPCError } from "~/server/errors";
import { MemoryRateLimiter, getClientIp } from "~/server/trpc/rate-limit";
import type { TRPCContext } from "~/server/trpc/context";

const t = initTRPC.context<TRPCContext>().create({
  transformer: superjson,
  errorFormatter({ shape, error }) {
    const appError = error.cause instanceof AppError ? error.cause : undefined;
    const zodError =
      error.cause instanceof z.ZodError ? error.cause : undefined;
    return {
      ...shape,
      message: zodError?.issues[0]?.message ?? shape.message,
      data: {
        ...shape.data,
        httpStatus: appError?.httpStatus ?? shape.data.httpStatus,
        appCode: appError?.code ?? null,
        details: appError?.details ?? null,
        zodError: zodError ? zodError.flatten() : null,
      },
    };
  },
});

export const createTRPCRouter = t.router;
export const createCallerFactory = t.createCallerFactory;

const rateLimitStore = new MemoryRateLimiter({
  maxRequests: process.env.NODE_ENV === "production" ? 120 : 300,
});

const rateLimitMiddleware = t.middleware(async ({ ctx, next, path }) => {
  const ip = getClientIp(ctx.headers);
  const result = rateLimitStore.check(ip);

  if (!result.allowed) {
    logger.warn({ path, ip }, "tRPC rate limit exceeded");
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: "Rate limit exceeded",
    });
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

const appErrorMiddleware = t.middleware(async ({ next }) => {
  const result = await next();

  if (!result.ok && result.error.cause instanceof AppError) {
    throw appErrorToTRPCError(result.error.cause);
  }

  return result;
});

export const publicProcedure = t.procedure
  .use(appErrorMiddleware)
  .use(rateLimitMiddleware)
  .use(timingMiddleware);

export const protectedProcedure = publicProcedure.use(requireAuthMiddleware);

export const platformAdminProcedure = protectedProcedure.use(
  ({ ctx, next }) => {
    if (!ctx.user.isPlatformAdmin) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "Hanya admin platform yang dapat mengakses endpoint ini",
      });
    }
    return next({ ctx });
  },
);

export const permissionScopeSchema = z.object({
  merchantId: z.uuid(),
  outletId: z.uuid().optional(),
});

export const outletScopeSchema = permissionScopeSchema.extend({
  outletId: z.uuid(),
});

export type PermissionScope = z.infer<typeof permissionScopeSchema>;

function scopedMembershipProcedure(permission?: PermissionCode) {
  return protectedProcedure
    .input(permissionScopeSchema)
    .use(async ({ ctx, input, next }) => {
      const candidates = findMembershipsForScope(ctx.memberships, input);

      if (candidates.length === 0) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Anda bukan anggota aktif merchant/outlet ini",
        });
      }

      if (!permission) {
        const membership = findMembershipForScope(ctx.memberships, input);
        if (!membership) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "Anda bukan anggota aktif merchant/outlet ini",
          });
        }
        return next({ ctx: { ...ctx, membership } });
      }

      const membership = findMembershipForPermission(
        ctx.memberships,
        input,
        permission,
      );

      if (!membership) {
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

export const scopedProcedure = scopedMembershipProcedure();

export function permissionProcedure(permission: PermissionCode) {
  return scopedMembershipProcedure(permission);
}

export function merchantProcedure(permission: PermissionCode) {
  return scopedMembershipProcedure(permission);
}

export function outletProcedure(permission: PermissionCode) {
  return protectedProcedure
    .input(outletScopeSchema)
    .use(async ({ ctx, input, next }) => {
      const candidates = findMembershipsForScope(ctx.memberships, input);

      if (candidates.length === 0) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Anda bukan anggota aktif merchant/outlet ini",
        });
      }

      const membership = findMembershipForPermission(
        ctx.memberships,
        input,
        permission,
      );

      if (!membership) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: `Permission tidak cukup: ${permission}`,
        });
      }

      const outlet = await ctx.db.outlet.findFirst({
        where: {
          id: input.outletId,
          merchantId: input.merchantId,
          deletedAt: null,
        },
        select: { id: true, name: true, code: true, isActive: true },
      });

      if (!outlet) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Outlet tidak ditemukan",
        });
      }

      if (!outlet.isActive) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Outlet tidak aktif",
        });
      }

      return next({
        ctx: { ...ctx, membership, outlet },
      });
    });
}
