-- AlterEnum
ALTER TYPE "SaleStatus" ADD VALUE 'PENDING_PAYMENT';

-- AlterTable
ALTER TABLE "t_payment" ADD COLUMN     "expires_at" TIMESTAMP(3),
ADD COLUMN     "gateway_payload" JSONB,
ADD COLUMN     "provider" TEXT,
ADD COLUMN     "provider_order_id" TEXT,
ADD COLUMN     "provider_payment_id" TEXT,
ADD COLUMN     "qr_url" TEXT;

-- CreateTable
CREATE TABLE "m_payment_gateway_config" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'MIDTRANS',
    "is_production" BOOLEAN NOT NULL DEFAULT false,
    "server_key_encrypted" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "m_payment_gateway_config_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "t_payment_webhook_event" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "provider_event_id" TEXT NOT NULL,
    "event_type" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "processed_at" TIMESTAMP(3),
    "error" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "t_payment_webhook_event_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "m_payment_gateway_config_merchant_id_provider_key" ON "m_payment_gateway_config"("merchant_id", "provider");

-- CreateIndex
CREATE INDEX "t_payment_webhook_event_provider_processed_at_idx" ON "t_payment_webhook_event"("provider", "processed_at");

-- CreateIndex
CREATE UNIQUE INDEX "t_payment_webhook_event_provider_provider_event_id_key" ON "t_payment_webhook_event"("provider", "provider_event_id");

-- CreateIndex
CREATE UNIQUE INDEX "t_payment_provider_provider_order_id_key" ON "t_payment"("provider", "provider_order_id");

-- AddForeignKey
ALTER TABLE "m_payment_gateway_config" ADD CONSTRAINT "m_payment_gateway_config_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "m_merchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

