-- CreateEnum
CREATE TYPE "TransferStatus" AS ENUM ('DRAFT', 'IN_TRANSIT', 'RECEIVED', 'PARTIAL', 'CANCELED');

-- CreateEnum
CREATE TYPE "OpnameStatus" AS ENUM ('DRAFT', 'COMPLETED', 'CANCELED');

-- CreateTable
CREATE TABLE "t_stock_transfer" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "from_outlet_id" TEXT NOT NULL,
    "to_outlet_id" TEXT NOT NULL,
    "transfer_no" TEXT NOT NULL,
    "status" "TransferStatus" NOT NULL DEFAULT 'DRAFT',
    "notes" TEXT,
    "created_by_user_id" TEXT NOT NULL,
    "sent_at" TIMESTAMP(3),
    "received_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "t_stock_transfer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "t_stock_transfer_item" (
    "id" TEXT NOT NULL,
    "transfer_id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "qty" DECIMAL(18,3) NOT NULL,
    "qty_received" DECIMAL(18,3) NOT NULL DEFAULT 0,
    "unit_cost" DECIMAL(18,2),

    CONSTRAINT "t_stock_transfer_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "t_stock_opname" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "outlet_id" TEXT NOT NULL,
    "opname_no" TEXT NOT NULL,
    "status" "OpnameStatus" NOT NULL DEFAULT 'DRAFT',
    "notes" TEXT,
    "completed_by_user_id" TEXT,
    "completed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "t_stock_opname_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "t_stock_opname_item" (
    "id" TEXT NOT NULL,
    "opname_id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "system_qty" DECIMAL(18,3) NOT NULL,
    "counted_qty" DECIMAL(18,3),
    "difference_qty" DECIMAL(18,3),

    CONSTRAINT "t_stock_opname_item_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "t_stock_transfer_merchant_id_status_idx" ON "t_stock_transfer"("merchant_id", "status");

-- CreateIndex
CREATE INDEX "t_stock_transfer_from_outlet_id_status_idx" ON "t_stock_transfer"("from_outlet_id", "status");

-- CreateIndex
CREATE INDEX "t_stock_transfer_to_outlet_id_status_idx" ON "t_stock_transfer"("to_outlet_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "t_stock_transfer_merchant_id_transfer_no_key" ON "t_stock_transfer"("merchant_id", "transfer_no");

-- CreateIndex
CREATE INDEX "t_stock_transfer_item_transfer_id_idx" ON "t_stock_transfer_item"("transfer_id");

-- CreateIndex
CREATE INDEX "t_stock_opname_merchant_id_status_idx" ON "t_stock_opname"("merchant_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "t_stock_opname_merchant_id_opname_no_key" ON "t_stock_opname"("merchant_id", "opname_no");

-- CreateIndex
CREATE UNIQUE INDEX "t_stock_opname_item_opname_id_product_id_key" ON "t_stock_opname_item"("opname_id", "product_id");

-- AddForeignKey
ALTER TABLE "t_stock_transfer" ADD CONSTRAINT "t_stock_transfer_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "m_merchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_stock_transfer" ADD CONSTRAINT "t_stock_transfer_from_outlet_id_fkey" FOREIGN KEY ("from_outlet_id") REFERENCES "m_outlet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_stock_transfer" ADD CONSTRAINT "t_stock_transfer_to_outlet_id_fkey" FOREIGN KEY ("to_outlet_id") REFERENCES "m_outlet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_stock_transfer" ADD CONSTRAINT "t_stock_transfer_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "m_user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_stock_transfer_item" ADD CONSTRAINT "t_stock_transfer_item_transfer_id_fkey" FOREIGN KEY ("transfer_id") REFERENCES "t_stock_transfer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_stock_transfer_item" ADD CONSTRAINT "t_stock_transfer_item_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "m_product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_stock_opname" ADD CONSTRAINT "t_stock_opname_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "m_merchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_stock_opname" ADD CONSTRAINT "t_stock_opname_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "m_outlet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_stock_opname_item" ADD CONSTRAINT "t_stock_opname_item_opname_id_fkey" FOREIGN KEY ("opname_id") REFERENCES "t_stock_opname"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "t_stock_opname_item" ADD CONSTRAINT "t_stock_opname_item_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "m_product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

