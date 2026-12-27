import * as Sentry from "@sentry/nextjs";
import { createNextApiHandler } from "@trpc/server/adapters/next";

import { env } from "~/env";
import { appRouter } from "~/server/api/root";
import { createTRPCContext } from "~/server/api/trpc";
import { logger } from "~/server/logger";

// export API handler
export default createNextApiHandler({
  router: appRouter,
  createContext: createTRPCContext,
  onError: ({ path, error }) => {
    const logContext = { path: path ?? "<no-path>", code: error.code };
    if (error.code === "INTERNAL_SERVER_ERROR") {
      logger.error({ ...logContext, err: error }, "tRPC request failed");
      if (env.NODE_ENV === "production") {
        Sentry.captureException(error);
      }
      return;
    }

    if (env.NODE_ENV === "development") {
      logger.debug({ ...logContext, message: error.message }, "tRPC error");
    }
  },
});
