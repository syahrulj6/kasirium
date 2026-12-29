import type { Prisma } from "~/generated/prisma/client";
import { db } from "~/server/db";

export type TransactionClient = Prisma.TransactionClient;

export function withTransaction<T>(
  fn: (tx: TransactionClient) => Promise<T>,
): Promise<T> {
  return db.$transaction(fn);
}
