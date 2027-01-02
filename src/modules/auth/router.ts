import { z } from "zod";

import { db } from "~/server/db";
import { AppError } from "~/server/errors";
import { createTRPCRouter, protectedProcedure } from "~/server/trpc/trpc";

export const authRouter = createTRPCRouter({
  me: protectedProcedure.query(({ ctx }) => {
    return {
      user: {
        id: ctx.user.id,
        name: ctx.user.name,
        email: ctx.user.email,
        username: ctx.user.username,
        phone: ctx.user.phone,
        isPlatformAdmin: ctx.user.isPlatformAdmin,
        twoFactorEnabled: ctx.user.twoFactorEnabled,
      },
      memberships: ctx.memberships,
      session: {
        id: ctx.session.session.id,
        expiresAt: ctx.session.session.expiresAt,
      },
    };
  }),

  sessions: protectedProcedure.query(async ({ ctx }) => {
    const sessions = await db.session.findMany({
      where: { userId: ctx.user.id, expiresAt: { gt: new Date() } },
      orderBy: { updatedAt: "desc" },
    });

    return sessions.map((session) => ({
      id: session.id,
      isCurrent: session.id === ctx.session.session.id,
      ipAddress: session.ipAddress,
      userAgent: session.userAgent,
      createdAt: session.createdAt,
      updatedAt: session.updatedAt,
      expiresAt: session.expiresAt,
    }));
  }),

  revokeSession: protectedProcedure
    .input(z.object({ sessionId: z.uuid() }))
    .mutation(async ({ ctx, input }) => {
      const session = await db.session.findFirst({
        where: { id: input.sessionId, userId: ctx.user.id },
      });
      if (!session) {
        throw new AppError("NOT_FOUND", "Sesi tidak ditemukan", {
          httpStatus: 404,
        });
      }
      if (session.id === ctx.session.session.id) {
        throw new AppError(
          "BAD_REQUEST",
          "Gunakan logout untuk mengakhiri sesi saat ini",
        );
      }
      await db.session.delete({ where: { id: session.id } });
      return { revoked: 1 };
    }),

  revokeOtherSessions: protectedProcedure.mutation(async ({ ctx }) => {
    const result = await db.session.deleteMany({
      where: {
        userId: ctx.user.id,
        id: { not: ctx.session.session.id },
      },
    });
    return { revoked: result.count };
  }),
});
