import {
  createTRPCRouter,
  permissionProcedure,
  scopedProcedure,
} from "~/server/trpc/trpc";
import { getAccessibleOutletIds } from "~/server/auth/authorize";
import { assertFeature } from "~/modules/billing/entitlement";
import { listActivitySchema, listAuditSchema } from "~/modules/audit/schemas";
import { listActivity, listAuditLogs } from "~/modules/audit/service";

export const auditRouter = createTRPCRouter({
  activity: scopedProcedure.input(listActivitySchema).query(({ ctx, input }) =>
    listActivity({
      merchantId: input.merchantId,
      allowedOutletIds: getAccessibleOutletIds(
        ctx.memberships,
        input.merchantId,
      ),
      input,
    }),
  ),

  logs: permissionProcedure("merchant.manage")
    .input(listAuditSchema)
    .query(async ({ input }) => {
      await assertFeature(
        input.merchantId,
        "audit_log",
        "Audit log memerlukan plan Pro",
      );
      return listAuditLogs({ merchantId: input.merchantId, input });
    }),
});
