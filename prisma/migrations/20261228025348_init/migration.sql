-- CreateEnum
CREATE TYPE "MerchantStatus" AS ENUM ('ACTIVE', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "MemberStatus" AS ENUM ('INVITED', 'ACTIVE', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "InvitationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REVOKED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "ShiftStatus" AS ENUM ('OPEN', 'CLOSED');

-- CreateEnum
CREATE TYPE "SaleStatus" AS ENUM ('UNPAID', 'PARTIAL', 'PAID', 'VOID', 'REFUNDED', 'PARTIALLY_REFUNDED');

-- CreateEnum
CREATE TYPE "PaymentMethodType" AS ENUM ('CASH', 'NON_CASH', 'CREDIT', 'OTHER');

-- CreateEnum
CREATE TYPE "PaymentDirection" AS ENUM ('PAYMENT', 'REFUND');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('COMPLETED', 'PENDING', 'FAILED', 'VOIDED');

-- CreateEnum
CREATE TYPE "DebtStatus" AS ENUM ('OPEN', 'PARTIAL', 'PAID', 'VOID');

-- CreateEnum
CREATE TYPE "RefundType" AS ENUM ('FULL', 'PARTIAL');

-- CreateEnum
CREATE TYPE "DiscountType" AS ENUM ('PERCENT', 'AMOUNT');

-- CreateEnum
CREATE TYPE "DiscountScope" AS ENUM ('SALE', 'PRODUCT');

-- CreateEnum
CREATE TYPE "PurchaseStatus" AS ENUM ('DRAFT', 'ORDERED', 'RECEIVED', 'PARTIAL', 'CANCELED');

-- CreateEnum
CREATE TYPE "StockMovementType" AS ENUM ('SALE', 'SALE_VOID', 'SALE_REFUND', 'ADJUSTMENT_IN', 'ADJUSTMENT_OUT', 'PURCHASE_IN', 'PURCHASE_RETURN', 'TRANSFER_IN', 'TRANSFER_OUT', 'OPENING');

-- CreateEnum
CREATE TYPE "CashMovementType" AS ENUM ('OPENING', 'CASH_SALE', 'CASH_REFUND', 'CASH_IN', 'CASH_OUT', 'CLOSING');

-- CreateEnum
CREATE TYPE "SubscriptionStatus" AS ENUM ('TRIALING', 'ACTIVE', 'PAST_DUE', 'CANCELED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "BillingCycle" AS ENUM ('MONTHLY', 'YEARLY');

-- CreateEnum
CREATE TYPE "InvoiceStatus" AS ENUM ('DRAFT', 'OPEN', 'PAID', 'VOID', 'EXPIRED');

-- CreateEnum
CREATE TYPE "BillingPaymentStatus" AS ENUM ('PENDING', 'PAID', 'FAILED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "FeatureType" AS ENUM ('BOOLEAN', 'LIMIT');

-- CreateEnum
CREATE TYPE "ActivityType" AS ENUM ('SALE_CREATED', 'SALE_VOIDED', 'SALE_REFUNDED', 'PRODUCT_CREATED', 'PRODUCT_UPDATED', 'PRODUCT_STOCK_ADJUSTED', 'CUSTOMER_CREATED', 'CUSTOMER_UPDATED', 'MEMBER_INVITED', 'MEMBER_JOINED', 'MEMBER_REMOVED', 'MEMBER_ROLE_UPDATED', 'SHIFT_OPENED', 'SHIFT_CLOSED', 'DEBT_CREATED', 'DEBT_PAID', 'PURCHASE_RECEIVED', 'SETTINGS_CHANGED', 'SUBSCRIPTION_CHANGED', 'INVOICE_CREATED', 'PAYMENT_RECEIVED', 'PAYMENT_VERIFIED');

-- CreateTable
CREATE TABLE "m_user" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "email_verified" BOOLEAN NOT NULL DEFAULT false,
    "image" TEXT,
    "username" TEXT,
    "phone" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "is_platform_admin" BOOLEAN NOT NULL DEFAULT false,
    "two_factor_enabled" BOOLEAN NOT NULL DEFAULT false,
    "last_login_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "m_user_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m_account" (
    "id" TEXT NOT NULL,
    "account_id" TEXT NOT NULL,
    "provider_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "access_token" TEXT,
    "refresh_token" TEXT,
    "id_token" TEXT,
    "access_token_expires_at" TIMESTAMP(3),
    "refresh_token_expires_at" TIMESTAMP(3),
    "scope" TEXT,
    "password" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "m_account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "t_session" (
    "id" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "token" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "ip_address" TEXT,
    "user_agent" TEXT,
    "user_id" TEXT NOT NULL,

    CONSTRAINT "t_session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "t_verification" (
    "id" TEXT NOT NULL,
    "identifier" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "t_verification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "r_two_factor" (
    "id" TEXT NOT NULL,
    "secret" TEXT NOT NULL,
    "backup_codes" TEXT NOT NULL,
    "verified" BOOLEAN NOT NULL DEFAULT false,
    "failed_verification_count" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMP(3),
    "user_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "r_two_factor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m_merchant" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "owner_user_id" TEXT NOT NULL,
    "address" TEXT,
    "phone" TEXT,
    "logo_url" TEXT,
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Jakarta',
    "currency" CHAR(3) NOT NULL DEFAULT 'IDR',
    "tax_inclusive_default" BOOLEAN NOT NULL DEFAULT false,
    "require_shift" BOOLEAN NOT NULL DEFAULT true,
    "receipt_footer" TEXT,
    "status" "MerchantStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "m_merchant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m_outlet" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT,
    "phone" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "m_outlet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m_role" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "m_role_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m_permission" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "module" TEXT NOT NULL,
    "description" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "m_permission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m_plan" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "price_monthly" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "price_yearly" DECIMAL(18,2),
    "currency" CHAR(3) NOT NULL DEFAULT 'IDR',
    "trial_days" INTEGER NOT NULL DEFAULT 0,
    "grace_period_days" INTEGER NOT NULL DEFAULT 7,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "m_plan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m_feature" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "type" "FeatureType" NOT NULL,
    "unit" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "m_feature_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m_category" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "outlet_id" TEXT,
    "name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "m_category_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m_product" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "category_id" TEXT,
    "tax_id" TEXT,
    "sku" TEXT NOT NULL,
    "barcode" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "unit" TEXT NOT NULL DEFAULT 'pcs',
    "price" DECIMAL(18,2) NOT NULL,
    "cost_price" DECIMAL(18,2) NOT NULL,
    "image_url" TEXT,
    "track_stock" BOOLEAN NOT NULL DEFAULT true,
    "is_sellable" BOOLEAN NOT NULL DEFAULT true,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "min_stock" DECIMAL(18,3) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "m_product_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m_product_outlet" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "outlet_id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "price" DECIMAL(18,2),
    "cost_price" DECIMAL(18,2),
    "min_stock" DECIMAL(18,3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "m_product_outlet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m_customer" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "email" TEXT,
    "address" TEXT,
    "notes" TEXT,
    "credit_limit" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "m_customer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m_supplier" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "email" TEXT,
    "address" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "m_supplier_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m_tax" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "rate" DECIMAL(9,4) NOT NULL,
    "is_inclusive" BOOLEAN NOT NULL DEFAULT false,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "m_tax_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m_discount" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "DiscountType" NOT NULL,
    "value" DECIMAL(18,2) NOT NULL,
    "scope" "DiscountScope" NOT NULL,
    "product_id" TEXT,
    "starts_at" TIMESTAMP(3),
    "ends_at" TIMESTAMP(3),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "m_discount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m_payment_method" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "PaymentMethodType" NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "m_payment_method_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "t_shift" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "outlet_id" TEXT NOT NULL,
    "cashier_user_id" TEXT NOT NULL,
    "status" "ShiftStatus" NOT NULL DEFAULT 'OPEN',
    "opened_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closed_at" TIMESTAMP(3),
    "opening_cash" DECIMAL(18,2) NOT NULL,
    "expected_cash" DECIMAL(18,2),
    "actual_cash" DECIMAL(18,2),
    "cash_difference" DECIMAL(18,2),
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "t_shift_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "t_sale" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "outlet_id" TEXT NOT NULL,
    "shift_id" TEXT,
    "cashier_user_id" TEXT NOT NULL,
    "customer_id" TEXT,
    "voided_by_user_id" TEXT,
    "receipt_no" TEXT NOT NULL,
    "status" "SaleStatus" NOT NULL DEFAULT 'UNPAID',
    "subtotal" DECIMAL(18,2) NOT NULL,
    "item_discount_total" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "sale_discount_total" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "discount_total" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "taxable_amount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "tax_total" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(18,2) NOT NULL,
    "paid_total" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "change_total" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "currency" CHAR(3) NOT NULL DEFAULT 'IDR',
    "notes" TEXT,
    "idempotency_key" TEXT,
    "sold_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voided_at" TIMESTAMP(3),
    "void_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "t_sale_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "t_sale_item" (
    "id" TEXT NOT NULL,
    "sale_id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "product_name_snapshot" TEXT NOT NULL,
    "sku_snapshot" TEXT,
    "qty" DECIMAL(18,3) NOT NULL,
    "unit_price" DECIMAL(18,2) NOT NULL,
    "unit_cost" DECIMAL(18,2) NOT NULL,
    "discount_total" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "tax_total" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "line_total" DECIMAL(18,2) NOT NULL,
    "refunded_qty" DECIMAL(18,3) NOT NULL DEFAULT 0,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "t_sale_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "t_sale_discount" (
    "id" TEXT NOT NULL,
    "sale_id" TEXT NOT NULL,
    "sale_item_id" TEXT,
    "discount_id" TEXT,
    "approved_by_user_id" TEXT,
    "type" "DiscountType" NOT NULL,
    "value" DECIMAL(18,2) NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "t_sale_discount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "t_sale_tax" (
    "id" TEXT NOT NULL,
    "sale_id" TEXT NOT NULL,
    "sale_item_id" TEXT,
    "tax_id" TEXT,
    "name_snapshot" TEXT NOT NULL,
    "rate" DECIMAL(9,4) NOT NULL,
    "is_inclusive" BOOLEAN NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,

    CONSTRAINT "t_sale_tax_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "t_payment" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "outlet_id" TEXT NOT NULL,
    "sale_id" TEXT NOT NULL,
    "shift_id" TEXT,
    "payment_method_id" TEXT NOT NULL,
    "direction" "PaymentDirection" NOT NULL DEFAULT 'PAYMENT',
    "amount" DECIMAL(18,2) NOT NULL,
    "tendered_amount" DECIMAL(18,2),
    "change_amount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "reference_no" TEXT,
    "status" "PaymentStatus" NOT NULL DEFAULT 'COMPLETED',
    "paid_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "idempotency_key" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "t_payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "t_debt" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "outlet_id" TEXT NOT NULL,
    "sale_id" TEXT NOT NULL,
    "customer_id" TEXT NOT NULL,
    "original_amount" DECIMAL(18,2) NOT NULL,
    "paid_amount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "remaining_amount" DECIMAL(18,2) NOT NULL,
    "status" "DebtStatus" NOT NULL DEFAULT 'OPEN',
    "due_date" DATE,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "t_debt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "t_debt_payment" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "outlet_id" TEXT NOT NULL,
    "debt_id" TEXT NOT NULL,
    "payment_method_id" TEXT NOT NULL,
    "received_by_user_id" TEXT NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "notes" TEXT,
    "paid_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "idempotency_key" TEXT,

    CONSTRAINT "t_debt_payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "t_refund" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "outlet_id" TEXT NOT NULL,
    "sale_id" TEXT NOT NULL,
    "refund_no" TEXT NOT NULL,
    "type" "RefundType" NOT NULL,
    "reason" TEXT NOT NULL,
    "subtotal" DECIMAL(18,2) NOT NULL,
    "tax_total" DECIMAL(18,2) NOT NULL,
    "total" DECIMAL(18,2) NOT NULL,
    "restock" BOOLEAN NOT NULL DEFAULT true,
    "requested_by_user_id" TEXT NOT NULL,
    "approved_by_user_id" TEXT,
    "refunded_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "t_refund_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "t_refund_item" (
    "id" TEXT NOT NULL,
    "refund_id" TEXT NOT NULL,
    "sale_item_id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "qty" DECIMAL(18,3) NOT NULL,
    "unit_price" DECIMAL(18,2) NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,

    CONSTRAINT "t_refund_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "t_purchase" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "outlet_id" TEXT NOT NULL,
    "supplier_id" TEXT,
    "purchase_no" TEXT NOT NULL,
    "status" "PurchaseStatus" NOT NULL DEFAULT 'DRAFT',
    "ordered_at" TIMESTAMP(3),
    "received_at" TIMESTAMP(3),
    "total" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "t_purchase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "t_purchase_item" (
    "id" TEXT NOT NULL,
    "purchase_id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "qty_ordered" DECIMAL(18,3) NOT NULL,
    "qty_received" DECIMAL(18,3) NOT NULL DEFAULT 0,
    "unit_cost" DECIMAL(18,2) NOT NULL,
    "line_total" DECIMAL(18,2) NOT NULL,

    CONSTRAINT "t_purchase_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "t_subscription" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "plan_id" TEXT NOT NULL,
    "status" "SubscriptionStatus" NOT NULL DEFAULT 'ACTIVE',
    "billing_cycle" "BillingCycle" NOT NULL DEFAULT 'MONTHLY',
    "current_period_start" TIMESTAMP(3) NOT NULL,
    "current_period_end" TIMESTAMP(3) NOT NULL,
    "trial_ends_at" TIMESTAMP(3),
    "cancel_at_period_end" BOOLEAN NOT NULL DEFAULT false,
    "canceled_at" TIMESTAMP(3),
    "past_due_since" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "t_subscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "t_billing_invoice" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "subscription_id" TEXT,
    "invoice_no" TEXT NOT NULL,
    "plan_id" TEXT NOT NULL,
    "billing_cycle" "BillingCycle" NOT NULL,
    "subtotal" DECIMAL(18,2) NOT NULL,
    "tax_total" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(18,2) NOT NULL,
    "amount_paid" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "currency" CHAR(3) NOT NULL DEFAULT 'IDR',
    "status" "InvoiceStatus" NOT NULL DEFAULT 'OPEN',
    "due_at" TIMESTAMP(3) NOT NULL,
    "paid_at" TIMESTAMP(3),
    "period_start" TIMESTAMP(3) NOT NULL,
    "period_end" TIMESTAMP(3) NOT NULL,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "t_billing_invoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "t_billing_payment" (
    "id" TEXT NOT NULL,
    "invoice_id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "provider_payment_id" TEXT,
    "amount" DECIMAL(18,2) NOT NULL,
    "status" "BillingPaymentStatus" NOT NULL DEFAULT 'PENDING',
    "method" TEXT,
    "reference_no" TEXT,
    "proof_url" TEXT,
    "paid_at" TIMESTAMP(3),
    "verified_by_user_id" TEXT,
    "verified_at" TIMESTAMP(3),
    "raw_payload" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "t_billing_payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "r_member" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "role_id" TEXT NOT NULL,
    "outlet_id" TEXT,
    "status" "MemberStatus" NOT NULL DEFAULT 'ACTIVE',
    "max_discount_percent" DECIMAL(9,4),
    "invited_by_user_id" TEXT,
    "joined_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "r_member_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "r_invitation" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "outlet_id" TEXT,
    "email" TEXT NOT NULL,
    "role_id" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "status" "InvitationStatus" NOT NULL DEFAULT 'PENDING',
    "expires_at" TIMESTAMP(3) NOT NULL,
    "accepted_by_user_id" TEXT,
    "accepted_at" TIMESTAMP(3),
    "invited_by_user_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "r_invitation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "r_role_permission" (
    "role_id" TEXT NOT NULL,
    "permission_id" TEXT NOT NULL,

    CONSTRAINT "r_role_permission_pkey" PRIMARY KEY ("role_id","permission_id")
);

-- CreateTable
CREATE TABLE "r_plan_feature" (
    "plan_id" TEXT NOT NULL,
    "feature_id" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "limit_value" INTEGER,

    CONSTRAINT "r_plan_feature_pkey" PRIMARY KEY ("plan_id","feature_id")
);

-- CreateTable
CREATE TABLE "r_stock_balance" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "outlet_id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "qty_on_hand" DECIMAL(18,3) NOT NULL DEFAULT 0,
    "qty_reserved" DECIMAL(18,3) NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "r_stock_balance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "r_stock_movement" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "outlet_id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "type" "StockMovementType" NOT NULL,
    "qty" DECIMAL(18,3) NOT NULL,
    "balance_after" DECIMAL(18,3) NOT NULL,
    "unit_cost" DECIMAL(18,2),
    "reference_type" TEXT,
    "reference_id" TEXT,
    "notes" TEXT,
    "created_by_user_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "r_stock_movement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "r_cash_movement" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "outlet_id" TEXT NOT NULL,
    "shift_id" TEXT NOT NULL,
    "type" "CashMovementType" NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "reference_type" TEXT,
    "reference_id" TEXT,
    "notes" TEXT,
    "created_by_user_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "r_cash_movement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "r_usage_event" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "feature_code" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "occurred_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reference_type" TEXT,
    "reference_id" TEXT,

    CONSTRAINT "r_usage_event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "r_audit_log" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT,
    "outlet_id" TEXT,
    "actor_user_id" TEXT,
    "action" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" TEXT,
    "before_data" JSONB,
    "after_data" JSONB,
    "ip" TEXT,
    "user_agent" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "r_audit_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "r_activity" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "outlet_id" TEXT,
    "type" "ActivityType" NOT NULL,
    "description" TEXT NOT NULL,
    "metadata" JSONB,
    "actor_user_id" TEXT,
    "sale_id" TEXT,
    "product_id" TEXT,
    "customer_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "r_activity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "r_notification" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "user_id" TEXT,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "read_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "r_notification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "m_user_email_key" ON "m_user"("email");

-- CreateIndex
CREATE UNIQUE INDEX "m_user_username_key" ON "m_user"("username");

-- CreateIndex
CREATE INDEX "m_account_user_id_idx" ON "m_account"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "m_account_provider_id_account_id_key" ON "m_account"("provider_id", "account_id");

-- CreateIndex
CREATE UNIQUE INDEX "t_session_token_key" ON "t_session"("token");

-- CreateIndex
CREATE INDEX "t_session_user_id_idx" ON "t_session"("user_id");

-- CreateIndex
CREATE INDEX "t_verification_identifier_idx" ON "t_verification"("identifier");

-- CreateIndex
CREATE INDEX "r_two_factor_user_id_idx" ON "r_two_factor"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "m_merchant_slug_key" ON "m_merchant"("slug");

-- CreateIndex
CREATE INDEX "m_merchant_name_idx" ON "m_merchant"("name");

-- CreateIndex
CREATE UNIQUE INDEX "m_outlet_merchant_id_code_key" ON "m_outlet"("merchant_id", "code");

-- CreateIndex
CREATE INDEX "m_role_code_idx" ON "m_role"("code");

-- CreateIndex
CREATE UNIQUE INDEX "m_role_merchant_id_code_key" ON "m_role"("merchant_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "m_permission_code_key" ON "m_permission"("code");

-- CreateIndex
CREATE UNIQUE INDEX "m_plan_code_key" ON "m_plan"("code");

-- CreateIndex
CREATE UNIQUE INDEX "m_feature_code_key" ON "m_feature"("code");

-- CreateIndex
CREATE INDEX "m_category_merchant_id_idx" ON "m_category"("merchant_id");

-- CreateIndex
CREATE UNIQUE INDEX "m_category_merchant_id_name_key" ON "m_category"("merchant_id", "name");

-- CreateIndex
CREATE INDEX "m_product_merchant_id_name_idx" ON "m_product"("merchant_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "m_product_merchant_id_sku_key" ON "m_product"("merchant_id", "sku");

-- CreateIndex
CREATE UNIQUE INDEX "m_product_merchant_id_barcode_key" ON "m_product"("merchant_id", "barcode");

-- CreateIndex
CREATE UNIQUE INDEX "m_product_outlet_outlet_id_product_id_key" ON "m_product_outlet"("outlet_id", "product_id");

-- CreateIndex
CREATE INDEX "m_customer_merchant_id_name_idx" ON "m_customer"("merchant_id", "name");

-- CreateIndex
CREATE INDEX "m_customer_merchant_id_phone_idx" ON "m_customer"("merchant_id", "phone");

-- CreateIndex
CREATE INDEX "m_supplier_merchant_id_name_idx" ON "m_supplier"("merchant_id", "name");

-- CreateIndex
CREATE INDEX "m_payment_method_code_idx" ON "m_payment_method"("code");

-- CreateIndex
CREATE UNIQUE INDEX "m_payment_method_merchant_id_code_key" ON "m_payment_method"("merchant_id", "code");

-- CreateIndex
CREATE INDEX "t_shift_outlet_id_status_idx" ON "t_shift"("outlet_id", "status");

-- CreateIndex
CREATE INDEX "t_shift_cashier_user_id_status_idx" ON "t_shift"("cashier_user_id", "status");

-- CreateIndex
CREATE INDEX "t_sale_merchant_id_sold_at_idx" ON "t_sale"("merchant_id", "sold_at");

-- CreateIndex
CREATE INDEX "t_sale_outlet_id_sold_at_idx" ON "t_sale"("outlet_id", "sold_at");

-- CreateIndex
CREATE INDEX "t_sale_customer_id_status_idx" ON "t_sale"("customer_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "t_sale_outlet_id_receipt_no_key" ON "t_sale"("outlet_id", "receipt_no");

-- CreateIndex
CREATE UNIQUE INDEX "t_sale_outlet_id_idempotency_key_key" ON "t_sale"("outlet_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "t_sale_item_sale_id_idx" ON "t_sale_item"("sale_id");

-- CreateIndex
CREATE INDEX "t_sale_discount_sale_id_idx" ON "t_sale_discount"("sale_id");

-- CreateIndex
CREATE INDEX "t_sale_tax_sale_id_idx" ON "t_sale_tax"("sale_id");

-- CreateIndex
CREATE INDEX "t_payment_outlet_id_paid_at_idx" ON "t_payment"("outlet_id", "paid_at");

-- CreateIndex
CREATE INDEX "t_payment_sale_id_idx" ON "t_payment"("sale_id");

-- CreateIndex
CREATE UNIQUE INDEX "t_debt_sale_id_key" ON "t_debt"("sale_id");

-- CreateIndex
CREATE INDEX "t_debt_customer_id_status_idx" ON "t_debt"("customer_id", "status");

-- CreateIndex
CREATE INDEX "t_debt_merchant_id_status_idx" ON "t_debt"("merchant_id", "status");

-- CreateIndex
CREATE INDEX "t_debt_payment_debt_id_idx" ON "t_debt_payment"("debt_id");

-- CreateIndex
CREATE INDEX "t_refund_sale_id_idx" ON "t_refund"("sale_id");

-- CreateIndex
CREATE INDEX "t_refund_outlet_id_refunded_at_idx" ON "t_refund"("outlet_id", "refunded_at");

-- CreateIndex
CREATE UNIQUE INDEX "t_refund_outlet_id_refund_no_key" ON "t_refund"("outlet_id", "refund_no");

-- CreateIndex
CREATE UNIQUE INDEX "t_purchase_outlet_id_purchase_no_key" ON "t_purchase"("outlet_id", "purchase_no");

-- CreateIndex
CREATE INDEX "t_subscription_merchant_id_status_idx" ON "t_subscription"("merchant_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "t_billing_invoice_invoice_no_key" ON "t_billing_invoice"("invoice_no");

-- CreateIndex
CREATE INDEX "t_billing_invoice_merchant_id_status_idx" ON "t_billing_invoice"("merchant_id", "status");

-- CreateIndex
CREATE INDEX "t_billing_invoice_status_due_at_idx" ON "t_billing_invoice"("status", "due_at");

-- CreateIndex
CREATE INDEX "t_billing_payment_invoice_id_idx" ON "t_billing_payment"("invoice_id");

-- CreateIndex
CREATE UNIQUE INDEX "t_billing_payment_provider_provider_payment_id_key" ON "t_billing_payment"("provider", "provider_payment_id");

-- CreateIndex
CREATE INDEX "r_member_user_id_idx" ON "r_member"("user_id");

-- CreateIndex
CREATE INDEX "r_member_merchant_id_idx" ON "r_member"("merchant_id");

-- CreateIndex
CREATE UNIQUE INDEX "r_member_merchant_id_user_id_outlet_id_key" ON "r_member"("merchant_id", "user_id", "outlet_id");

-- CreateIndex
CREATE UNIQUE INDEX "r_invitation_token_hash_key" ON "r_invitation"("token_hash");

-- CreateIndex
CREATE INDEX "r_invitation_merchant_id_email_status_idx" ON "r_invitation"("merchant_id", "email", "status");

-- CreateIndex
CREATE UNIQUE INDEX "r_stock_balance_outlet_id_product_id_key" ON "r_stock_balance"("outlet_id", "product_id");

-- CreateIndex
CREATE INDEX "r_stock_movement_outlet_id_product_id_created_at_idx" ON "r_stock_movement"("outlet_id", "product_id", "created_at");

-- CreateIndex
CREATE INDEX "r_stock_movement_reference_type_reference_id_idx" ON "r_stock_movement"("reference_type", "reference_id");

-- CreateIndex
CREATE INDEX "r_cash_movement_shift_id_created_at_idx" ON "r_cash_movement"("shift_id", "created_at");

-- CreateIndex
CREATE INDEX "r_usage_event_merchant_id_feature_code_occurred_at_idx" ON "r_usage_event"("merchant_id", "feature_code", "occurred_at");

-- CreateIndex
CREATE INDEX "r_audit_log_merchant_id_created_at_idx" ON "r_audit_log"("merchant_id", "created_at");

-- CreateIndex
CREATE INDEX "r_audit_log_entity_type_entity_id_idx" ON "r_audit_log"("entity_type", "entity_id");

-- CreateIndex
CREATE INDEX "r_activity_merchant_id_created_at_idx" ON "r_activity"("merchant_id", "created_at");

-- CreateIndex
CREATE INDEX "r_activity_merchant_id_type_idx" ON "r_activity"("merchant_id", "type");

-- CreateIndex
CREATE INDEX "r_notification_merchant_id_user_id_read_at_idx" ON "r_notification"("merchant_id", "user_id", "read_at");

-- AddForeignKey
ALTER TABLE "m_account" ADD CONSTRAINT "m_account_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "m_user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_session" ADD CONSTRAINT "t_session_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "m_user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "r_two_factor" ADD CONSTRAINT "r_two_factor_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "m_user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "m_merchant" ADD CONSTRAINT "m_merchant_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "m_user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "m_outlet" ADD CONSTRAINT "m_outlet_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "m_merchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "m_role" ADD CONSTRAINT "m_role_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "m_merchant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "m_category" ADD CONSTRAINT "m_category_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "m_merchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "m_category" ADD CONSTRAINT "m_category_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "m_outlet"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "m_product" ADD CONSTRAINT "m_product_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "m_merchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "m_product" ADD CONSTRAINT "m_product_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "m_category"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "m_product" ADD CONSTRAINT "m_product_tax_id_fkey" FOREIGN KEY ("tax_id") REFERENCES "m_tax"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "m_product_outlet" ADD CONSTRAINT "m_product_outlet_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "m_merchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "m_product_outlet" ADD CONSTRAINT "m_product_outlet_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "m_outlet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "m_product_outlet" ADD CONSTRAINT "m_product_outlet_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "m_product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "m_customer" ADD CONSTRAINT "m_customer_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "m_merchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "m_supplier" ADD CONSTRAINT "m_supplier_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "m_merchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "m_tax" ADD CONSTRAINT "m_tax_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "m_merchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "m_discount" ADD CONSTRAINT "m_discount_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "m_merchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "m_discount" ADD CONSTRAINT "m_discount_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "m_product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "m_payment_method" ADD CONSTRAINT "m_payment_method_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "m_merchant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_shift" ADD CONSTRAINT "t_shift_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "m_merchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_shift" ADD CONSTRAINT "t_shift_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "m_outlet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_shift" ADD CONSTRAINT "t_shift_cashier_user_id_fkey" FOREIGN KEY ("cashier_user_id") REFERENCES "m_user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_sale" ADD CONSTRAINT "t_sale_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "m_merchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_sale" ADD CONSTRAINT "t_sale_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "m_outlet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_sale" ADD CONSTRAINT "t_sale_shift_id_fkey" FOREIGN KEY ("shift_id") REFERENCES "t_shift"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_sale" ADD CONSTRAINT "t_sale_cashier_user_id_fkey" FOREIGN KEY ("cashier_user_id") REFERENCES "m_user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_sale" ADD CONSTRAINT "t_sale_voided_by_user_id_fkey" FOREIGN KEY ("voided_by_user_id") REFERENCES "m_user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_sale" ADD CONSTRAINT "t_sale_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "m_customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_sale_item" ADD CONSTRAINT "t_sale_item_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "t_sale"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_sale_item" ADD CONSTRAINT "t_sale_item_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "m_product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_sale_discount" ADD CONSTRAINT "t_sale_discount_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "t_sale"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_sale_discount" ADD CONSTRAINT "t_sale_discount_sale_item_id_fkey" FOREIGN KEY ("sale_item_id") REFERENCES "t_sale_item"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_sale_discount" ADD CONSTRAINT "t_sale_discount_discount_id_fkey" FOREIGN KEY ("discount_id") REFERENCES "m_discount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_sale_discount" ADD CONSTRAINT "t_sale_discount_approved_by_user_id_fkey" FOREIGN KEY ("approved_by_user_id") REFERENCES "m_user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_sale_tax" ADD CONSTRAINT "t_sale_tax_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "t_sale"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_sale_tax" ADD CONSTRAINT "t_sale_tax_sale_item_id_fkey" FOREIGN KEY ("sale_item_id") REFERENCES "t_sale_item"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_sale_tax" ADD CONSTRAINT "t_sale_tax_tax_id_fkey" FOREIGN KEY ("tax_id") REFERENCES "m_tax"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_payment" ADD CONSTRAINT "t_payment_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "m_merchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_payment" ADD CONSTRAINT "t_payment_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "m_outlet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_payment" ADD CONSTRAINT "t_payment_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "t_sale"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_payment" ADD CONSTRAINT "t_payment_shift_id_fkey" FOREIGN KEY ("shift_id") REFERENCES "t_shift"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_payment" ADD CONSTRAINT "t_payment_payment_method_id_fkey" FOREIGN KEY ("payment_method_id") REFERENCES "m_payment_method"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_debt" ADD CONSTRAINT "t_debt_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "m_merchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_debt" ADD CONSTRAINT "t_debt_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "m_outlet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_debt" ADD CONSTRAINT "t_debt_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "t_sale"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_debt" ADD CONSTRAINT "t_debt_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "m_customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_debt_payment" ADD CONSTRAINT "t_debt_payment_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "m_merchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_debt_payment" ADD CONSTRAINT "t_debt_payment_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "m_outlet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_debt_payment" ADD CONSTRAINT "t_debt_payment_debt_id_fkey" FOREIGN KEY ("debt_id") REFERENCES "t_debt"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_debt_payment" ADD CONSTRAINT "t_debt_payment_payment_method_id_fkey" FOREIGN KEY ("payment_method_id") REFERENCES "m_payment_method"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_debt_payment" ADD CONSTRAINT "t_debt_payment_received_by_user_id_fkey" FOREIGN KEY ("received_by_user_id") REFERENCES "m_user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_refund" ADD CONSTRAINT "t_refund_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "m_merchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_refund" ADD CONSTRAINT "t_refund_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "m_outlet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_refund" ADD CONSTRAINT "t_refund_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "t_sale"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_refund" ADD CONSTRAINT "t_refund_requested_by_user_id_fkey" FOREIGN KEY ("requested_by_user_id") REFERENCES "m_user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_refund" ADD CONSTRAINT "t_refund_approved_by_user_id_fkey" FOREIGN KEY ("approved_by_user_id") REFERENCES "m_user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_refund_item" ADD CONSTRAINT "t_refund_item_refund_id_fkey" FOREIGN KEY ("refund_id") REFERENCES "t_refund"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_refund_item" ADD CONSTRAINT "t_refund_item_sale_item_id_fkey" FOREIGN KEY ("sale_item_id") REFERENCES "t_sale_item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_refund_item" ADD CONSTRAINT "t_refund_item_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "m_product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_purchase" ADD CONSTRAINT "t_purchase_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "m_merchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_purchase" ADD CONSTRAINT "t_purchase_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "m_outlet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_purchase" ADD CONSTRAINT "t_purchase_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "m_supplier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_purchase_item" ADD CONSTRAINT "t_purchase_item_purchase_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "t_purchase"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_purchase_item" ADD CONSTRAINT "t_purchase_item_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "m_product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_subscription" ADD CONSTRAINT "t_subscription_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "m_merchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_subscription" ADD CONSTRAINT "t_subscription_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "m_plan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_billing_invoice" ADD CONSTRAINT "t_billing_invoice_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "m_merchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_billing_invoice" ADD CONSTRAINT "t_billing_invoice_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "t_subscription"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_billing_invoice" ADD CONSTRAINT "t_billing_invoice_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "m_plan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_billing_payment" ADD CONSTRAINT "t_billing_payment_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "t_billing_invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_billing_payment" ADD CONSTRAINT "t_billing_payment_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "m_merchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_billing_payment" ADD CONSTRAINT "t_billing_payment_verified_by_user_id_fkey" FOREIGN KEY ("verified_by_user_id") REFERENCES "m_user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "r_member" ADD CONSTRAINT "r_member_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "m_merchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "r_member" ADD CONSTRAINT "r_member_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "m_user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "r_member" ADD CONSTRAINT "r_member_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "m_role"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "r_member" ADD CONSTRAINT "r_member_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "m_outlet"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "r_member" ADD CONSTRAINT "r_member_invited_by_user_id_fkey" FOREIGN KEY ("invited_by_user_id") REFERENCES "m_user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "r_invitation" ADD CONSTRAINT "r_invitation_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "m_merchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "r_invitation" ADD CONSTRAINT "r_invitation_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "m_outlet"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "r_invitation" ADD CONSTRAINT "r_invitation_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "m_role"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "r_invitation" ADD CONSTRAINT "r_invitation_accepted_by_user_id_fkey" FOREIGN KEY ("accepted_by_user_id") REFERENCES "m_user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "r_invitation" ADD CONSTRAINT "r_invitation_invited_by_user_id_fkey" FOREIGN KEY ("invited_by_user_id") REFERENCES "m_user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "r_role_permission" ADD CONSTRAINT "r_role_permission_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "m_role"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "r_role_permission" ADD CONSTRAINT "r_role_permission_permission_id_fkey" FOREIGN KEY ("permission_id") REFERENCES "m_permission"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "r_plan_feature" ADD CONSTRAINT "r_plan_feature_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "m_plan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "r_plan_feature" ADD CONSTRAINT "r_plan_feature_feature_id_fkey" FOREIGN KEY ("feature_id") REFERENCES "m_feature"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "r_stock_balance" ADD CONSTRAINT "r_stock_balance_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "m_merchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "r_stock_balance" ADD CONSTRAINT "r_stock_balance_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "m_outlet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "r_stock_balance" ADD CONSTRAINT "r_stock_balance_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "m_product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "r_stock_movement" ADD CONSTRAINT "r_stock_movement_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "m_merchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "r_stock_movement" ADD CONSTRAINT "r_stock_movement_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "m_outlet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "r_stock_movement" ADD CONSTRAINT "r_stock_movement_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "m_product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "r_stock_movement" ADD CONSTRAINT "r_stock_movement_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "m_user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "r_cash_movement" ADD CONSTRAINT "r_cash_movement_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "m_merchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "r_cash_movement" ADD CONSTRAINT "r_cash_movement_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "m_outlet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "r_cash_movement" ADD CONSTRAINT "r_cash_movement_shift_id_fkey" FOREIGN KEY ("shift_id") REFERENCES "t_shift"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "r_cash_movement" ADD CONSTRAINT "r_cash_movement_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "m_user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "r_usage_event" ADD CONSTRAINT "r_usage_event_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "m_merchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "r_audit_log" ADD CONSTRAINT "r_audit_log_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "m_merchant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "r_audit_log" ADD CONSTRAINT "r_audit_log_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "m_outlet"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "r_audit_log" ADD CONSTRAINT "r_audit_log_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "m_user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "r_activity" ADD CONSTRAINT "r_activity_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "m_merchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "r_activity" ADD CONSTRAINT "r_activity_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "m_outlet"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "r_activity" ADD CONSTRAINT "r_activity_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "m_user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "r_activity" ADD CONSTRAINT "r_activity_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "t_sale"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "r_activity" ADD CONSTRAINT "r_activity_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "m_product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "r_activity" ADD CONSTRAINT "r_activity_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "m_customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "r_notification" ADD CONSTRAINT "r_notification_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "m_merchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "r_notification" ADD CONSTRAINT "r_notification_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "m_user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
