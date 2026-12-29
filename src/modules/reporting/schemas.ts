import { z } from "zod";

import { permissionScopeSchema } from "~/server/trpc/trpc";

export const reportRangeSchema = permissionScopeSchema.extend({
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
});

export type ReportRangeInput = z.infer<typeof reportRangeSchema>;
