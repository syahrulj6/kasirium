import * as Sentry from "@sentry/nextjs";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";

import { env } from "~/env";
import { logger } from "~/server/logger";
import { createTRPCContext } from "~/server/trpc/context";
import { appRouter } from "~/server/trpc/root";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const handler = (req: Request) =>
  fetchRequestHandler({
    endpoint: "/api/trpc",
    req,
    router: appRouter,
    createContext: () => createTRPCContext({ headers: req.headers }),
    onError: ({ path, error }) => {
      const context = { path: path ?? "<no-path>", code: error.code };
      if (error.code === "INTERNAL_SERVER_ERROR") {
        logger.error({ ...context, err: error }, "tRPC request failed");
        if (env.NODE_ENV === "production") {
          Sentry.captureException(error);
        }
        return;
      }

      logger.debug({ ...context, message: error.message }, "tRPC error");
    },
  });

export { handler as GET, handler as POST };
