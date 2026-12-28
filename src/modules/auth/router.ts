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
});
