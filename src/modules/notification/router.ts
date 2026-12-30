import { z } from "zod";

import {
  createTRPCRouter,
  permissionScopeSchema,
  protectedProcedure,
} from "~/server/trpc/trpc";
import { db } from "~/server/db";

export const notificationRouter = createTRPCRouter({
  list: protectedProcedure
    .input(
      permissionScopeSchema.extend({
        unreadOnly: z.boolean().optional(),
        limit: z.coerce.number().int().min(1).max(50).default(20),
      }),
    )
    .query(async ({ ctx, input }) => {
      const merchantMember = ctx.memberships.some(
        (membership) => membership.merchantId === input.merchantId,
      );
      if (!merchantMember) {
        return { items: [], unreadCount: 0 };
      }

      const where = {
        merchantId: input.merchantId,
        OR: [{ userId: null }, { userId: ctx.user.id }],
        ...(input.unreadOnly ? { readAt: null } : {}),
      };

      const [items, unreadCount] = await Promise.all([
        db.notification.findMany({
          where,
          orderBy: { createdAt: "desc" },
          take: input.limit,
        }),
        db.notification.count({
          where: {
            merchantId: input.merchantId,
            OR: [{ userId: null }, { userId: ctx.user.id }],
            readAt: null,
          },
        }),
      ]);

      return {
        items: items.map((notification) => ({
          id: notification.id,
          type: notification.type,
          title: notification.title,
          body: notification.body,
          readAt: notification.readAt,
          createdAt: notification.createdAt,
        })),
        unreadCount,
      };
    }),

  markRead: protectedProcedure
    .input(z.object({ notificationId: z.uuid() }))
    .mutation(async ({ ctx, input }) => {
      await db.notification.updateMany({
        where: {
          id: input.notificationId,
          OR: [{ userId: null }, { userId: ctx.user.id }],
        },
        data: { readAt: new Date() },
      });
      return { ok: true };
    }),

  markAllRead: protectedProcedure
    .input(permissionScopeSchema)
    .mutation(async ({ ctx, input }) => {
      await db.notification.updateMany({
        where: {
          merchantId: input.merchantId,
          OR: [{ userId: null }, { userId: ctx.user.id }],
          readAt: null,
        },
        data: { readAt: new Date() },
      });
      return { ok: true };
    }),
});
