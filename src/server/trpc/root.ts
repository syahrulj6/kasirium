import { createTRPCRouter } from "~/server/trpc/trpc";
import { authRouter } from "~/modules/auth/router";
import { rbacRouter } from "~/modules/rbac/router";
import { merchantRouter } from "~/modules/merchant/router";
import { staffRouter } from "~/modules/staff/router";
import { catalogRouter } from "~/modules/catalog/router";
import { inventoryRouter } from "~/modules/inventory/router";
import { customerRouter } from "~/modules/customer/router";
import { shiftRouter } from "~/modules/shift/router";
import { salesRouter } from "~/modules/sales/router";
import { debtRouter } from "~/modules/debt/router";
import { reportingRouter } from "~/modules/reporting/router";
import { billingRouter } from "~/modules/billing/router";
import { purchaseRouter } from "~/modules/purchase/router";
import { transferRouter } from "~/modules/transfer/router";
import { opnameRouter } from "~/modules/opname/router";
import { notificationRouter } from "~/modules/notification/router";
import { auditRouter } from "~/modules/audit/router";
import { paymentGatewayRouter } from "~/modules/payment-gateway/router";

export const appRouter = createTRPCRouter({
  auth: authRouter,
  rbac: rbacRouter,
  merchant: merchantRouter,
  staff: staffRouter,
  catalog: catalogRouter,
  inventory: inventoryRouter,
  customer: customerRouter,
  shift: shiftRouter,
  sales: salesRouter,
  debt: debtRouter,
  reporting: reportingRouter,
  billing: billingRouter,
  purchase: purchaseRouter,
  transfer: transferRouter,
  opname: opnameRouter,
  notification: notificationRouter,
  audit: auditRouter,
  paymentGateway: paymentGatewayRouter,
});

export type AppRouter = typeof appRouter;
