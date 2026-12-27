import { useSyncExternalStore } from "react";

const emptySubscribe = () => () => undefined;

export const useIsClient = () =>
  useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
