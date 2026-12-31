-- Midtrans order_id only allows alphanumeric characters and - _ ~ .
-- Normalize existing invoice numbers from INV-BILL/YYYYMM/0001 to INV-BILL-YYYYMM-0001.

UPDATE "t_billing_invoice"
SET "invoice_no" = replace("invoice_no", '/', '-')
WHERE "invoice_no" LIKE '%/%';
