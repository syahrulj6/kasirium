import * as Sentry from "@sentry/nextjs";
import type { NextPage } from "next";
import type { ErrorProps } from "next/error";
import Error from "next/error";

import { logger } from "~/server/logger";

type CustomErrorPageProps = ErrorProps & {
  hasGetInitialPropsRun?: boolean;
  err?: Error;
};

const CustomErrorPage: NextPage<CustomErrorPageProps> = ({
  statusCode,
  hasGetInitialPropsRun,
  err,
}) => {
  if (!hasGetInitialPropsRun && err) {
    Sentry.captureException(err);
  }

  return <Error statusCode={statusCode} />;
};

CustomErrorPage.getInitialProps = async (contextData) => {
  const errorInitialProps = await Error.getInitialProps(contextData);

  if (contextData.err) {
    logger.error({ err: contextData.err }, "Unhandled page error");
    await Sentry.captureUnderscoreErrorException(contextData);
    return { ...errorInitialProps, hasGetInitialPropsRun: true };
  }

  if (contextData.res?.statusCode === 404) {
    return errorInitialProps;
  }

  logger.error(
    { pathname: contextData.pathname, statusCode: contextData.res?.statusCode },
    "Unexpected error on page",
  );
  await Sentry.captureUnderscoreErrorException(contextData);

  return { ...errorInitialProps, hasGetInitialPropsRun: true };
};

export default CustomErrorPage;
