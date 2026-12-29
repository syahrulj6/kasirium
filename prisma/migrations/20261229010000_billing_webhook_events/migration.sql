CREATE TABLE "t_billing_webhook_event" (
  "id" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "provider_event_id" TEXT NOT NULL,
  "event_type" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "processed_at" TIMESTAMP(3),
  "error" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "t_billing_webhook_event_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "t_billing_webhook_event_provider_provider_event_id_key" ON "t_billing_webhook_event"("provider", "provider_event_id");
CREATE INDEX "t_billing_webhook_event_provider_processed_at_idx" ON "t_billing_webhook_event"("provider", "processed_at");
