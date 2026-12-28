import { createTRPCRouter } from "~/server/trpc/trpc";
import { authRouter } from "~/modules/auth/router";
import { rbacRouter } from "~/modules/rbac/router";

export const appRouter = createTRPCRouter({
  auth: authRouter,
  rbac: rbacRouter,
});

export type AppRouter = typeof appRouter;
