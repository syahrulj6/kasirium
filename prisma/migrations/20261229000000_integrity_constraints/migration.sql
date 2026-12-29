-- Enforce idempotency keys per outlet on payments and refunds.

ALTER TABLE "t_refund" ADD COLUMN "idempotency_key" TEXT;

CREATE UNIQUE INDEX "t_payment_outlet_id_idempotency_key_key" ON "t_payment"("outlet_id", "idempotency_key");
CREATE UNIQUE INDEX "t_debt_payment_outlet_id_idempotency_key_key" ON "t_debt_payment"("outlet_id", "idempotency_key");
CREATE UNIQUE INDEX "t_refund_outlet_id_idempotency_key_key" ON "t_refund"("outlet_id", "idempotency_key");

-- Stock balances must never go negative.

ALTER TABLE "r_stock_balance"
  ADD CONSTRAINT "r_stock_balance_qty_nonnegative"
  CHECK ("qty_on_hand" >= 0 AND "qty_reserved" >= 0);

-- A cashier can only have one OPEN shift per outlet.

CREATE UNIQUE INDEX "t_shift_one_open_per_cashier_outlet"
  ON "t_shift"("outlet_id", "cashier_user_id")
  WHERE "status" = 'OPEN';

-- Prevent duplicate system roles (merchant_id IS NULL) and merchant-wide memberships (outlet_id IS NULL).
-- Postgres treats NULLs as distinct in standard unique constraints, so these partial indexes are required.

CREATE UNIQUE INDEX "m_role_system_code_key"
  ON "m_role"("code")
  WHERE "merchant_id" IS NULL;

CREATE UNIQUE INDEX "r_member_merchant_wide_unique"
  ON "r_member"("merchant_id", "user_id")
  WHERE "outlet_id" IS NULL;
