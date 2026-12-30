# ERD & Skema Database — Kasirium POS v2

Konvensi: prefix `m_` (master), `t_` (transaksi), `r_` (relasi/riwayat). Model Prisma tanpa prefix; nama tabel lewat `@@map`. Semua PK `id UUID`. Uang `DECIMAL(18,2)`, qty `DECIMAL(18,3)`, persen `DECIMAL(9,4)`. Kolom audit standar: `created_at`, `updated_at`, `deleted_at` (bila soft delete).

---

## 1. Master (`m_`)

### m_user

Model Better Auth `User` dipetakan ke `m_user`.

| Kolom                   | Tipe                  | Catatan                    |
| ----------------------- | --------------------- | -------------------------- |
| id                      | uuid PK               |                            |
| name                    | varchar(150)          | required oleh Better Auth  |
| email                   | varchar(255) UNIQUE   | lowercase                  |
| email_verified          | boolean default false | Better Auth                |
| image                   | text                  | nullable                   |
| username                | varchar(100) UNIQUE   | nullable                   |
| phone                   | varchar(30)           | nullable                   |
| is_active               | boolean default true  | dicek di tRPC context      |
| is_platform_admin       | boolean default false | admin billing              |
| two_factor_enabled      | boolean default false | dikelola plugin two-factor |
| last_login_at           | timestamptz           | nullable                   |
| created_at / updated_at | timestamptz           |                            |

### m_account

Model Better Auth `Account` (kredensial email/password dan OAuth di masa depan).

| Kolom                                              | Tipe                      | Catatan                     |
| -------------------------------------------------- | ------------------------- | --------------------------- |
| id                                                 | uuid PK                   |                             |
| account_id                                         | varchar                   |                             |
| provider_id                                        | varchar                   | `credential` untuk password |
| user_id                                            | uuid FK m_user            |                             |
| access_token / refresh_token / id_token            | text                      | nullable                    |
| access_token_expires_at / refresh_token_expires_at | timestamptz               | nullable                    |
| scope                                              | text                      | nullable                    |
| password                                           | text                      | hash password (Better Auth) |
| created_at / updated_at                            | timestamptz               |                             |
| UNIQUE                                             | (provider_id, account_id) |                             |

### m_merchant

| Kolom                                | Tipe                               | Catatan          |
| ------------------------------------ | ---------------------------------- | ---------------- |
| id                                   | uuid PK                            | tenant           |
| name                                 | varchar(150)                       |                  |
| slug                                 | varchar(100) UNIQUE                |                  |
| owner_user_id                        | uuid FK m_user                     |                  |
| address                              | text                               | nullable         |
| phone                                | varchar(30)                        | nullable         |
| logo_url                             | text                               | nullable         |
| timezone                             | varchar(64) default 'Asia/Jakarta' |                  |
| currency                             | char(3) default 'IDR'              |                  |
| tax_inclusive_default                | boolean default false              |                  |
| require_shift                        | boolean default true               |                  |
| receipt_footer                       | text                               | nullable         |
| status                               | enum merchant_status               | ACTIVE/SUSPENDED |
| created_at / updated_at / deleted_at |                                    |                  |

### m_outlet

| Kolom                                | Tipe                                                               | Catatan           |
| ------------------------------------ | ------------------------------------------------------------------ | ----------------- |
| id                                   | uuid PK                                                            |                   |
| merchant_id                          | uuid FK m_merchant                                                 |                   |
| code                                 | varchar(20)                                                        | unik per merchant |
| name                                 | varchar(150)                                                       |                   |
| address / phone                      |                                                                    | nullable          |
| is_active                            | boolean default true                                               |                   |
| is_default                           | boolean default false                                              |                   |
| created_at / updated_at / deleted_at |                                                                    |                   |
| UNIQUE                               | (merchant_id, code); partial unique code WHERE merchant_id IS NULL |                   |

### m_role

| Kolom       | Tipe                  | Catatan                                     |
| ----------- | --------------------- | ------------------------------------------- |
| id          | uuid PK               |                                             |
| merchant_id | uuid FK nullable      | null = role sistem                          |
| code        | varchar(50)           | OWNER, MANAGER, CASHIER, STAFF, atau custom |
| name        | varchar(100)          |                                             |
| is_system   | boolean default false |                                             |
| UNIQUE      | (merchant_id, code)   |                                             |

### m_permission

| Kolom       | Tipe                | Catatan            |
| ----------- | ------------------- | ------------------ |
| id          | uuid PK             |                    |
| code        | varchar(100) UNIQUE | mis. `sale.create` |
| module      | varchar(50)         |                    |
| description | text                | nullable           |

### r_role_permission

| Kolom         | Tipe                     |
| ------------- | ------------------------ |
| role_id       | uuid FK m_role           |
| permission_id | uuid FK m_permission     |
| PK            | (role_id, permission_id) |

### m_plan

| Kolom             | Tipe                    | Catatan           |
| ----------------- | ----------------------- | ----------------- |
| id                | uuid PK                 |                   |
| code              | varchar(50) UNIQUE      | FREE, GROWTH, PRO |
| name              | varchar(100)            |                   |
| description       | text                    | nullable          |
| price_monthly     | DECIMAL(18,2) default 0 |                   |
| price_yearly      | DECIMAL(18,2)           | nullable          |
| currency          | char(3) default 'IDR'   |                   |
| trial_days        | int default 0           |                   |
| grace_period_days | int default 7           |                   |
| is_active         | boolean default true    |                   |
| sort_order        | int default 0           |                   |

### m_feature

| Kolom       | Tipe                | Catatan                                             |
| ----------- | ------------------- | --------------------------------------------------- |
| id          | uuid PK             |                                                     |
| code        | varchar(100) UNIQUE | mis. `report.export`, `multi_outlet`                |
| name        | varchar(100)        |                                                     |
| description | text                | nullable                                            |
| type        | enum feature_type   | BOOLEAN / LIMIT                                     |
| unit        | varchar(50)         | nullable, mis. `outlet`, `member`, `sale_per_month` |

### r_plan_feature

| Kolom       | Tipe                  | Catatan          |
| ----------- | --------------------- | ---------------- |
| plan_id     | uuid FK m_plan        |                  |
| feature_id  | uuid FK m_feature     |                  |
| enabled     | boolean default true  |                  |
| limit_value | int                   | null = unlimited |
| PK          | (plan_id, feature_id) |                  |

### m_category

| Kolom                   | Tipe                 | Catatan                     |
| ----------------------- | -------------------- | --------------------------- |
| id                      | uuid PK              |                             |
| merchant_id             | uuid FK              |                             |
| outlet_id               | uuid FK nullable     | null = berlaku semua outlet |
| name                    | varchar(100)         |                             |
| is_active               | boolean default true |                             |
| UNIQUE                  | (merchant_id, name)  |                             |
| created_at / updated_at |                      |                             |

### m_product

| Kolom                                | Tipe                                       | Catatan                     |
| ------------------------------------ | ------------------------------------------ | --------------------------- |
| id                                   | uuid PK                                    |                             |
| merchant_id                          | uuid FK                                    |                             |
| category_id                          | uuid FK m_category nullable                |                             |
| sku                                  | varchar(64)                                | unik per merchant           |
| barcode                              | varchar(64)                                | nullable, unik per merchant |
| name                                 | varchar(150)                               |                             |
| description                          | text                                       | nullable                    |
| unit                                 | varchar(20) default 'pcs'                  |                             |
| price                                | DECIMAL(18,2)                              | harga jual default          |
| cost_price                           | DECIMAL(18,2)                              | HPP default                 |
| tax_id                               | uuid FK m_tax nullable                     |                             |
| image_url                            | text                                       | nullable                    |
| track_stock                          | boolean default true                       |                             |
| is_sellable                          | boolean default true                       |                             |
| is_active                            | boolean default true                       |                             |
| min_stock                            | DECIMAL(18,3) default 0                    |                             |
| created_at / updated_at / deleted_at |                                            |                             |
| UNIQUE                               | (merchant_id, sku), (merchant_id, barcode) |                             |

### m_product_outlet (P1)

Override harga/HPP/min stok per outlet.

| Kolom       | Tipe                    |
| ----------- | ----------------------- |
| id          | uuid PK                 |
| merchant_id | uuid FK                 |
| outlet_id   | uuid FK m_outlet        |
| product_id  | uuid FK m_product       |
| price       | DECIMAL(18,2) nullable  |
| cost_price  | DECIMAL(18,2) nullable  |
| min_stock   | DECIMAL(18,3) nullable  |
| UNIQUE      | (outlet_id, product_id) |

### m_customer

| Kolom                                | Tipe                                      | Catatan          |
| ------------------------------------ | ----------------------------------------- | ---------------- |
| id                                   | uuid PK                                   |                  |
| merchant_id                          | uuid FK                                   |                  |
| name                                 | varchar(150)                              |                  |
| phone                                | varchar(30)                               | nullable         |
| email                                | varchar(255)                              | nullable         |
| address                              | text                                      | nullable         |
| notes                                | text                                      | nullable         |
| credit_limit                         | DECIMAL(18,2) default 0                   | 0 = tanpa kredit |
| is_active                            | boolean default true                      |                  |
| created_at / updated_at / deleted_at |                                           |                  |
| INDEX                                | (merchant_id, name), (merchant_id, phone) |                  |

### m_supplier (P1)

| Kolom                   | Tipe                 |
| ----------------------- | -------------------- |
| id                      | uuid PK              |
| merchant_id             | uuid FK              |
| name                    | varchar(150)         |
| phone / email / address | nullable             |
| is_active               | boolean default true |

### m_tax

| Kolom        | Tipe                  | Catatan      |
| ------------ | --------------------- | ------------ |
| id           | uuid PK               |              |
| merchant_id  | uuid FK               |              |
| name         | varchar(100)          | mis. PPN 11% |
| rate         | DECIMAL(9,4)          | persen       |
| is_inclusive | boolean default false |              |
| is_default   | boolean default false |              |
| is_active    | boolean default true  |              |

### m_discount (P1)

Diskon tersimpan (promo). Diskon ad-hoc tetap bisa lewat permission.

| Kolom               | Tipe                              |
| ------------------- | --------------------------------- |
| id                  | uuid PK                           |
| merchant_id         | uuid FK                           |
| name                | varchar(100)                      |
| type                | enum discount_type PERCENT/AMOUNT |
| value               | DECIMAL(18,2)                     |
| scope               | enum discount_scope SALE/PRODUCT  |
| product_id          | uuid FK nullable                  |
| starts_at / ends_at | nullable                          |
| is_active           | boolean default true              |

### m_payment_method

| Kolom       | Tipe                     | Catatan                                                |
| ----------- | ------------------------ | ------------------------------------------------------ |
| id          | uuid PK                  |                                                        |
| merchant_id | uuid FK nullable         | null = sistem                                          |
| code        | varchar(30)              | CASH, QRIS, BANK_TRANSFER, E_WALLET, CARD, DEBT, OTHER |
| name        | varchar(100)             |                                                        |
| type        | enum payment_method_type | CASH/NON_CASH/CREDIT/OTHER                             |
| is_active   | boolean default true     |                                                        |
| sort_order  | int default 0            |                                                        |
| UNIQUE      | (merchant_id, code)      |                                                        |

---

## 2. Transaksi (`t_`)

### t_session

Model Better Auth `Session` dipetakan ke `t_session`.

| Kolom                   | Tipe           | Catatan                   |
| ----------------------- | -------------- | ------------------------- |
| id                      | uuid PK        |                           |
| user_id                 | uuid FK m_user |                           |
| token                   | text UNIQUE    | token session Better Auth |
| expires_at              | timestamptz    |                           |
| ip_address              | varchar(64)    | nullable                  |
| user_agent              | text           | nullable                  |
| created_at / updated_at | timestamptz    |                           |
| INDEX                   | (user_id)      |                           |

### t_verification

Model Better Auth `Verification` untuk token verifikasi email/reset password.

| Kolom                   | Tipe         | Catatan |
| ----------------------- | ------------ | ------- |
| id                      | uuid PK      |         |
| identifier              | varchar      |         |
| value                   | text         |         |
| expires_at              | timestamptz  |         |
| created_at / updated_at | timestamptz  |         |
| INDEX                   | (identifier) |         |

### t_shift

| Kolom                   | Tipe                                                       | Catatan                       |
| ----------------------- | ---------------------------------------------------------- | ----------------------------- |
| id                      | uuid PK                                                    |                               |
| merchant_id             | uuid FK                                                    |                               |
| outlet_id               | uuid FK m_outlet                                           |                               |
| cashier_user_id         | uuid FK m_user                                             |                               |
| status                  | enum shift_status                                          | OPEN/CLOSED                   |
| opened_at               | timestamptz                                                |                               |
| closed_at               | timestamptz                                                | nullable                      |
| opening_cash            | DECIMAL(18,2)                                              |                               |
| expected_cash           | DECIMAL(18,2)                                              | nullable, dihitung saat tutup |
| actual_cash             | DECIMAL(18,2)                                              | nullable                      |
| cash_difference         | DECIMAL(18,2)                                              | nullable                      |
| notes                   | text                                                       | nullable                      |
| created_at / updated_at |                                                            |                               |
| INDEX                   | (outlet_id, status), (cashier_user_id, status)             |                               |
| Aturan                  | partial unique: satu OPEN per (outlet_id, cashier_user_id) |                               |

### t_sale

| Kolom                   | Tipe                                                                | Catatan                                              |
| ----------------------- | ------------------------------------------------------------------- | ---------------------------------------------------- |
| id                      | uuid PK                                                             |                                                      |
| merchant_id             | uuid FK                                                             |                                                      |
| outlet_id               | uuid FK                                                             |                                                      |
| shift_id                | uuid FK t_shift nullable                                            |                                                      |
| cashier_user_id         | uuid FK m_user                                                      |                                                      |
| customer_id             | uuid FK m_customer nullable                                         |                                                      |
| receipt_no              | varchar(50)                                                         | unik per outlet                                      |
| status                  | enum sale_status                                                    | UNPAID/PARTIAL/PAID/VOID/REFUNDED/PARTIALLY_REFUNDED |
| subtotal                | DECIMAL(18,2)                                                       | harga × qty                                          |
| item_discount_total     | DECIMAL(18,2) default 0                                             |                                                      |
| sale_discount_total     | DECIMAL(18,2) default 0                                             |                                                      |
| discount_total          | DECIMAL(18,2) default 0                                             |                                                      |
| taxable_amount (dpp)    | DECIMAL(18,2)                                                       |                                                      |
| tax_total               | DECIMAL(18,2) default 0                                             |                                                      |
| total                   | DECIMAL(18,2)                                                       |                                                      |
| paid_total              | DECIMAL(18,2) default 0                                             |                                                      |
| change_total            | DECIMAL(18,2) default 0                                             |                                                      |
| currency                | char(3) default 'IDR'                                               |                                                      |
| notes                   | text                                                                | nullable                                             |
| idempotency_key         | varchar(100)                                                        | nullable, unik per outlet                            |
| sold_at                 | timestamptz default now()                                           |                                                      |
| voided_at               | timestamptz                                                         | nullable                                             |
| voided_by_user_id       | uuid FK nullable                                                    |                                                      |
| void_reason             | text                                                                | nullable                                             |
| created_at / updated_at |                                                                     |                                                      |
| UNIQUE                  | (outlet_id, receipt_no), (outlet_id, idempotency_key)               |                                                      |
| INDEX                   | (merchant_id, sold_at), (outlet_id, sold_at), (customer_id, status) |                                                      |

### t_sale_item

| Kolom                 | Tipe                    | Catatan                             |
| --------------------- | ----------------------- | ----------------------------------- |
| id                    | uuid PK                 |                                     |
| sale_id               | uuid FK t_sale          |                                     |
| product_id            | uuid FK m_product       |                                     |
| product_name_snapshot | varchar(150)            |                                     |
| sku_snapshot          | varchar(64)             | nullable                            |
| qty                   | DECIMAL(18,3)           |                                     |
| unit_price            | DECIMAL(18,2)           | snapshot harga DB saat jual         |
| unit_cost             | DECIMAL(18,2)           | snapshot HPP                        |
| discount_total        | DECIMAL(18,2) default 0 |                                     |
| tax_total             | DECIMAL(18,2) default 0 |                                     |
| line_total            | DECIMAL(18,2)           | (unit_price × qty) − diskon + pajak |
| refunded_qty          | DECIMAL(18,3) default 0 |                                     |
| notes                 | varchar(255)            | nullable                            |

### t_sale_discount

| Kolom               | Tipe                         | Catatan                  |
| ------------------- | ---------------------------- | ------------------------ |
| id                  | uuid PK                      |                          |
| sale_id             | uuid FK t_sale               |                          |
| sale_item_id        | uuid FK t_sale_item nullable | null = diskon level sale |
| discount_id         | uuid FK m_discount nullable  |                          |
| type                | enum discount_type           | PERCENT/AMOUNT           |
| value               | DECIMAL(18,2)                | persen atau nominal      |
| amount              | DECIMAL(18,2)                | hasil hitung             |
| reason              | varchar(255)                 | nullable                 |
| approved_by_user_id | uuid FK nullable             | bila butuh approval      |

### t_sale_tax

| Kolom         | Tipe                   |
| ------------- | ---------------------- |
| id            | uuid PK                |
| sale_id       | uuid FK t_sale         |
| sale_item_id  | uuid FK nullable       |
| tax_id        | uuid FK m_tax nullable |
| name_snapshot | varchar(100)           |
| rate          | DECIMAL(9,4)           |
| is_inclusive  | boolean                |
| amount        | DECIMAL(18,2)          |

### t_payment

| Kolom             | Tipe                            | Catatan                                    |
| ----------------- | ------------------------------- | ------------------------------------------ |
| id                | uuid PK                         |                                            |
| merchant_id       | uuid FK                         |                                            |
| outlet_id         | uuid FK                         |                                            |
| sale_id           | uuid FK t_sale                  |                                            |
| shift_id          | uuid FK t_shift nullable        |                                            |
| payment_method_id | uuid FK m_payment_method        |                                            |
| direction         | enum payment_direction          | PAYMENT/REFUND                             |
| amount            | DECIMAL(18,2)                   |                                            |
| tendered_amount   | DECIMAL(18,2)                   | nullable, khusus tunai                     |
| change_amount     | DECIMAL(18,2) default 0         |                                            |
| reference_no      | varchar(100)                    | nullable, nomor referensi gateway/transfer |
| status            | enum payment_status             | COMPLETED/PENDING/FAILED/VOIDED            |
| paid_at           | timestamptz                     |                                            |
| idempotency_key   | varchar(100)                    | nullable, unik per outlet                  |
| created_at        | timestamptz                     |                                            |
| INDEX             | (outlet_id, paid_at), (sale_id) |                                            |
| UNIQUE            | (outlet_id, idempotency_key)    |                                            |

### t_debt

| Kolom                   | Tipe                                         | Catatan                |
| ----------------------- | -------------------------------------------- | ---------------------- |
| id                      | uuid PK                                      |                        |
| merchant_id             | uuid FK                                      |                        |
| outlet_id               | uuid FK                                      |                        |
| sale_id                 | uuid FK t_sale                               |                        |
| customer_id             | uuid FK m_customer                           |                        |
| original_amount         | DECIMAL(18,2)                                |                        |
| paid_amount             | DECIMAL(18,2) default 0                      |                        |
| remaining_amount        | DECIMAL(18,2)                                |                        |
| status                  | enum debt_status                             | OPEN/PARTIAL/PAID/VOID |
| due_date                | date                                         | nullable               |
| created_at / updated_at |                                              |                        |
| INDEX                   | (customer_id, status), (merchant_id, status) |                        |

### t_debt_payment

| Kolom               | Tipe                     | Catatan         |
| ------------------- | ------------------------ | --------------- |
| id                  | uuid PK                  |                 |
| merchant_id         | uuid FK                  |                 |
| outlet_id           | uuid FK                  |                 |
| debt_id             | uuid FK t_debt           |                 |
| payment_method_id   | uuid FK m_payment_method |                 |
| amount              | DECIMAL(18,2)            |                 |
| received_by_user_id | uuid FK m_user           |                 |
| notes               | text                     | nullable        |
| paid_at             | timestamptz              |                 |
| idempotency_key     | varchar(100) nullable    | unik per outlet |

### t_refund

| Kolom                | Tipe                                                 | Catatan         |
| -------------------- | ---------------------------------------------------- | --------------- |
| id                   | uuid PK                                              |                 |
| merchant_id          | uuid FK                                              |                 |
| outlet_id            | uuid FK                                              |                 |
| sale_id              | uuid FK t_sale                                       |                 |
| refund_no            | varchar(50)                                          | unik per outlet |
| type                 | enum refund_type                                     | FULL/PARTIAL    |
| reason               | text                                                 |                 |
| subtotal             | DECIMAL(18,2)                                        |                 |
| tax_total            | DECIMAL(18,2)                                        |                 |
| total                | DECIMAL(18,2)                                        |                 |
| restock              | boolean default true                                 |                 |
| requested_by_user_id | uuid FK                                              |                 |
| approved_by_user_id  | uuid FK nullable                                     |                 |
| refunded_at          | timestamptz                                          |                 |
| idempotency_key      | varchar(100) nullable                                | unik per outlet |
| created_at           | timestamptz                                          |                 |
| UNIQUE               | (outlet_id, refund_no), (outlet_id, idempotency_key) |                 |
| INDEX                | (sale_id), (outlet_id, refunded_at)                  |                 |

### t_refund_item

| Kolom        | Tipe                |
| ------------ | ------------------- |
| id           | uuid PK             |
| refund_id    | uuid FK t_refund    |
| sale_item_id | uuid FK t_sale_item |
| product_id   | uuid FK m_product   |
| qty          | DECIMAL(18,3)       |
| unit_price   | DECIMAL(18,2)       |
| amount       | DECIMAL(18,2)       |

### t_purchase / t_purchase_item (P1)

Header purchase: `id`, `merchant_id`, `outlet_id`, `supplier_id`, `purchase_no`, `status` (DRAFT/ORDERED/RECEIVED/PARTIAL/CANCELED), `ordered_at`, `received_at`, `total`, `notes`.
Item: `id`, `purchase_id`, `product_id`, `qty_ordered`, `qty_received`, `qty_returned` (default 0), `unit_cost`, `line_total`.

### t_stock_transfer / t_stock_transfer_item

Header: `id`, `merchant_id`, `from_outlet_id`, `to_outlet_id`, `transfer_no` (unik per merchant), `status` (DRAFT/IN_TRANSIT/RECEIVED/PARTIAL/CANCELED), `notes`, `created_by_user_id`, `sent_at`, `received_at`, `created_at`, `updated_at`.
Item: `id`, `transfer_id`, `product_id`, `qty`, `qty_received`, `unit_cost` (nullable).

### t_stock_opname / t_stock_opname_item

Header: `id`, `merchant_id`, `outlet_id`, `opname_no` (unik per merchant), `status` (DRAFT/COMPLETED/CANCELED), `notes`, `completed_by_user_id`, `completed_at`, `created_at`, `updated_at`.
Item: `id`, `opname_id`, `product_id`, `system_qty`, `counted_qty` (nullable), `difference_qty` (nullable); unik `(opname_id, product_id)`.

### t_billing_webhook_event

`id`, `provider`, `provider_event_id` (unik per provider), `event_type`, `payload` (jsonb), `processed_at`, `error`, `created_at`.

### t_subscription

| Kolom                   | Tipe                     | Catatan                                   |
| ----------------------- | ------------------------ | ----------------------------------------- |
| id                      | uuid PK                  |                                           |
| merchant_id             | uuid FK                  |                                           |
| plan_id                 | uuid FK m_plan           |                                           |
| status                  | enum subscription_status | TRIALING/ACTIVE/PAST_DUE/CANCELED/EXPIRED |
| billing_cycle           | enum billing_cycle       | MONTHLY/YEARLY                            |
| current_period_start    | timestamptz              |                                           |
| current_period_end      | timestamptz              |                                           |
| trial_ends_at           | timestamptz              | nullable                                  |
| cancel_at_period_end    | boolean default false    |                                           |
| canceled_at             | timestamptz              | nullable                                  |
| past_due_since          | timestamptz              | nullable                                  |
| created_at / updated_at |                          |                                           |
| INDEX                   | (merchant_id, status)    |                                           |

### t_billing_invoice

| Kolom                     | Tipe                                    | Catatan                      |
| ------------------------- | --------------------------------------- | ---------------------------- |
| id                        | uuid PK                                 |                              |
| merchant_id               | uuid FK                                 |                              |
| subscription_id           | uuid FK t_subscription nullable         |                              |
| invoice_no                | varchar(50) UNIQUE                      |                              |
| plan_id                   | uuid FK m_plan                          |                              |
| billing_cycle             | enum billing_cycle                      |                              |
| subtotal                  | DECIMAL(18,2)                           |                              |
| tax_total                 | DECIMAL(18,2) default 0                 |                              |
| total                     | DECIMAL(18,2)                           |                              |
| amount_paid               | DECIMAL(18,2) default 0                 |                              |
| currency                  | char(3) default 'IDR'                   |                              |
| status                    | enum invoice_status                     | DRAFT/OPEN/PAID/VOID/EXPIRED |
| due_at                    | timestamptz                             |                              |
| paid_at                   | timestamptz                             | nullable                     |
| period_start / period_end | timestamptz                             |                              |
| notes                     | text                                    | nullable                     |
| created_at / updated_at   |                                         |                              |
| INDEX                     | (merchant_id, status), (status, due_at) |                              |

### t_billing_payment

| Kolom                   | Tipe                            | Catatan                                   |
| ----------------------- | ------------------------------- | ----------------------------------------- |
| id                      | uuid PK                         |                                           |
| invoice_id              | uuid FK t_billing_invoice       |                                           |
| merchant_id             | uuid FK                         |                                           |
| provider                | varchar(50)                     | MANUAL_TRANSFER, MIDTRANS, XENDIT, STRIPE |
| provider_payment_id     | varchar(255)                    | nullable, unik bila ada                   |
| amount                  | DECIMAL(18,2)                   |                                           |
| status                  | enum billing_payment_status     | PENDING/PAID/FAILED/REFUNDED              |
| method                  | varchar(50)                     | nullable, mis. BANK_TRANSFER              |
| reference_no            | varchar(255)                    | nullable, nomor referensi transfer        |
| proof_url               | text                            | nullable                                  |
| paid_at                 | timestamptz                     | nullable                                  |
| verified_by_user_id     | uuid FK m_user nullable         |                                           |
| verified_at             | timestamptz                     | nullable                                  |
| raw_payload             | jsonb                           | nullable                                  |
| created_at / updated_at |                                 |                                           |
| UNIQUE                  | (provider, provider_payment_id) |                                           |

---

## 3. Relasi & Riwayat (`r_`)

### r_two_factor

Model Better Auth `TwoFactor` untuk TOTP dan backup codes.

| Kolom                     | Tipe                  | Catatan                              |
| ------------------------- | --------------------- | ------------------------------------ |
| id                        | uuid PK               |                                      |
| user_id                   | uuid FK m_user        |                                      |
| secret                    | text                  | terenkripsi oleh Better Auth         |
| backup_codes              | text                  | terenkripsi oleh Better Auth         |
| verified                  | boolean default false | true setelah verifikasi TOTP pertama |
| failed_verification_count | int default 0         | rate limit plugin                    |
| locked_until              | timestamptz           | nullable                             |
| created_at / updated_at   | timestamptz           |                                      |

### r_member

| Kolom                   | Tipe                                                                                             | Catatan                   |
| ----------------------- | ------------------------------------------------------------------------------------------------ | ------------------------- |
| id                      | uuid PK                                                                                          |                           |
| merchant_id             | uuid FK                                                                                          |                           |
| user_id                 | uuid FK m_user                                                                                   |                           |
| role_id                 | uuid FK m_role                                                                                   |                           |
| outlet_id               | uuid FK m_outlet nullable                                                                        | null = akses semua outlet |
| status                  | enum member_status                                                                               | INVITED/ACTIVE/SUSPENDED  |
| max_discount_percent    | DECIMAL(9,4)                                                                                     | nullable                  |
| invited_by_user_id      | uuid FK nullable                                                                                 |                           |
| joined_at               | timestamptz                                                                                      | nullable                  |
| created_at / updated_at |                                                                                                  |                           |
| UNIQUE                  | (merchant_id, user_id, outlet_id); partial unique (merchant_id, user_id) WHERE outlet_id IS NULL |                           |
| INDEX                   | (user_id), (merchant_id)                                                                         |                           |

### r_invitation

| Kolom               | Tipe                         | Catatan                          |
| ------------------- | ---------------------------- | -------------------------------- |
| id                  | uuid PK                      |                                  |
| merchant_id         | uuid FK                      |                                  |
| outlet_id           | uuid FK nullable             |                                  |
| email               | varchar(255)                 |                                  |
| role_id             | uuid FK m_role               |                                  |
| token_hash          | char(64) UNIQUE              |                                  |
| status              | enum invitation_status       | PENDING/ACCEPTED/REVOKED/EXPIRED |
| expires_at          | timestamptz                  |                                  |
| accepted_by_user_id | uuid FK nullable             |                                  |
| accepted_at         | timestamptz                  | nullable                         |
| invited_by_user_id  | uuid FK                      |                                  |
| created_at          | timestamptz                  |                                  |
| INDEX               | (merchant_id, email, status) |                                  |

### r_stock_balance

| Kolom        | Tipe                                | Catatan |
| ------------ | ----------------------------------- | ------- |
| id           | uuid PK                             |         |
| merchant_id  | uuid FK                             |         |
| outlet_id    | uuid FK                             |         |
| product_id   | uuid FK                             |         |
| qty_on_hand  | DECIMAL(18,3) default 0             |         |
| qty_reserved | DECIMAL(18,3) default 0             |         |
| updated_at   | timestamptz                         |         |
| UNIQUE       | (outlet_id, product_id)             |         |
| CHECK        | qty_on_hand >= 0, qty_reserved >= 0 |         |

### r_stock_movement

| Kolom              | Tipe                                                                | Catatan                                                                                                              |
| ------------------ | ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| id                 | uuid PK                                                             |                                                                                                                      |
| merchant_id        | uuid FK                                                             |                                                                                                                      |
| outlet_id          | uuid FK                                                             |                                                                                                                      |
| product_id         | uuid FK                                                             |                                                                                                                      |
| type               | enum stock_movement_type                                            | SALE/SALE_VOID/SALE_REFUND/ADJUSTMENT_IN/ADJUSTMENT_OUT/PURCHASE_IN/PURCHASE_RETURN/TRANSFER_IN/TRANSFER_OUT/OPENING |
| qty                | DECIMAL(18,3)                                                       | bertanda (+/−)                                                                                                       |
| balance_after      | DECIMAL(18,3)                                                       |                                                                                                                      |
| unit_cost          | DECIMAL(18,2)                                                       | nullable                                                                                                             |
| reference_type     | varchar(50)                                                         | mis. SALE, REFUND, ADJUSTMENT                                                                                        |
| reference_id       | uuid                                                                | nullable                                                                                                             |
| notes              | text                                                                | nullable                                                                                                             |
| created_by_user_id | uuid FK                                                             |                                                                                                                      |
| created_at         | timestamptz                                                         |                                                                                                                      |
| INDEX              | (outlet_id, product_id, created_at), (reference_type, reference_id) |                                                                                                                      |
| Aturan             | append-only                                                         |                                                                                                                      |

### r_cash_movement

| Kolom              | Tipe                    | Catatan                                                |
| ------------------ | ----------------------- | ------------------------------------------------------ |
| id                 | uuid PK                 |                                                        |
| merchant_id        | uuid FK                 |                                                        |
| outlet_id          | uuid FK                 |                                                        |
| shift_id           | uuid FK t_shift         |                                                        |
| type               | enum cash_movement_type | OPENING/CASH_SALE/CASH_REFUND/CASH_IN/CASH_OUT/CLOSING |
| amount             | DECIMAL(18,2)           | bertanda                                               |
| reference_type     | varchar(50)             | nullable                                               |
| reference_id       | uuid                    | nullable                                               |
| notes              | text                    | nullable                                               |
| created_by_user_id | uuid FK                 |                                                        |
| created_at         | timestamptz             |                                                        |
| INDEX              | (shift_id, created_at)  |                                                        |

### r_usage_event

| Kolom                         | Tipe                                          | Catatan               |
| ----------------------------- | --------------------------------------------- | --------------------- |
| id                            | uuid PK                                       |                       |
| merchant_id                   | uuid FK                                       |                       |
| feature_code                  | varchar(100)                                  | mis. `sale_per_month` |
| quantity                      | int default 1                                 |                       |
| occurred_at                   | timestamptz                                   |                       |
| reference_type / reference_id |                                               | nullable              |
| INDEX                         | (merchant_id, feature_code, occurred_at)      |                       |
| Aturan                        | append-only, dipakai menghitung limit periode |                       |

### r_audit_log

| Kolom         | Tipe                                                | Catatan          |
| ------------- | --------------------------------------------------- | ---------------- |
| id            | uuid PK                                             |                  |
| merchant_id   | uuid FK nullable                                    |                  |
| outlet_id     | uuid FK nullable                                    |                  |
| actor_user_id | uuid FK nullable                                    |                  |
| action        | varchar(100)                                        | mis. `sale.void` |
| entity_type   | varchar(100)                                        |                  |
| entity_id     | uuid                                                | nullable         |
| before_data   | jsonb                                               | nullable         |
| after_data    | jsonb                                               | nullable         |
| ip            | varchar(64)                                         | nullable         |
| user_agent    | text                                                | nullable         |
| created_at    | timestamptz                                         |                  |
| INDEX         | (merchant_id, created_at), (entity_type, entity_id) |                  |
| Aturan        | append-only                                         |                  |

### r_activity

| Kolom         | Tipe                                           | Catatan  |
| ------------- | ---------------------------------------------- | -------- |
| id            | uuid PK                                        |          |
| merchant_id   | uuid FK                                        |          |
| outlet_id     | uuid FK nullable                               |          |
| type          | enum activity_type                             |          |
| description   | text                                           |          |
| metadata      | jsonb                                          | nullable |
| actor_user_id | uuid FK nullable                               |          |
| sale_id       | uuid FK nullable                               |          |
| product_id    | uuid FK nullable                               |          |
| customer_id   | uuid FK nullable                               |          |
| created_at    | timestamptz                                    |          |
| INDEX         | (merchant_id, created_at), (merchant_id, type) |          |

### r_notification (P1)

| Kolom       | Tipe                 |
| ----------- | -------------------- |
| id          | uuid PK              |
| merchant_id | uuid FK              |
| user_id     | uuid FK nullable     |
| type        | varchar(50)          |
| title       | varchar(150)         |
| body        | text                 |
| read_at     | timestamptz nullable |
| created_at  | timestamptz          |

---

## 4. Enum Utama

- `merchant_status`: ACTIVE, SUSPENDED
- `member_status`: INVITED, ACTIVE, SUSPENDED
- `invitation_status`: PENDING, ACCEPTED, REVOKED, EXPIRED
- `shift_status`: OPEN, CLOSED
- `sale_status`: UNPAID, PARTIAL, PAID, VOID, REFUNDED, PARTIALLY_REFUNDED
- `payment_method_type`: CASH, NON_CASH, CREDIT, OTHER
- `payment_direction`: PAYMENT, REFUND
- `payment_status`: COMPLETED, PENDING, FAILED, VOIDED
- `debt_status`: OPEN, PARTIAL, PAID, VOID
- `refund_type`: FULL, PARTIAL
- `discount_type`: PERCENT, AMOUNT
- `discount_scope`: SALE, PRODUCT
- `stock_movement_type`: SALE, SALE_VOID, SALE_REFUND, ADJUSTMENT_IN, ADJUSTMENT_OUT, PURCHASE_IN, PURCHASE_RETURN, TRANSFER_IN, TRANSFER_OUT, OPENING
- `cash_movement_type`: OPENING, CASH_SALE, CASH_REFUND, CASH_IN, CASH_OUT, CLOSING
- `subscription_status`: TRIALING, ACTIVE, PAST_DUE, CANCELED, EXPIRED
- `billing_cycle`: MONTHLY, YEARLY
- `invoice_status`: DRAFT, OPEN, PAID, VOID, EXPIRED
- `billing_payment_status`: PENDING, PAID, FAILED, REFUNDED
- `feature_type`: BOOLEAN, LIMIT
- `activity_type`: SALE_CREATED, SALE_VOIDED, SALE_REFUNDED, PRODUCT_CREATED, PRODUCT_UPDATED, PRODUCT_STOCK_ADJUSTED, CUSTOMER_CREATED, CUSTOMER_UPDATED, MEMBER_INVITED, MEMBER_JOINED, MEMBER_REMOVED, SHIFT_OPENED, SHIFT_CLOSED, DEBT_CREATED, DEBT_PAID, PURCHASE_RECEIVED, SETTINGS_CHANGED, SUBSCRIPTION_CHANGED

---

## 5. Pemetaan dari Schema Lama

| Lama            | Baru                                                                  |
| --------------- | --------------------------------------------------------------------- |
| Warung          | `m_merchant` + `m_outlet` (warung menjadi outlet default di merchant) |
| User            | `m_user`                                                              |
| WarungStaff     | `r_member` + `m_role`                                                 |
| StaffInvitation | `r_invitation` (token disimpan hash)                                  |
| Category        | `m_category`                                                          |
| Product         | `m_product` + `r_stock_balance` per outlet                            |
| StockAdjustment | `r_stock_movement`                                                    |
| Customer        | `m_customer`                                                          |
| Sale            | `t_sale` + `t_sale_discount` + `t_sale_tax`                           |
| SaleItem        | `t_sale_item`                                                         |
| DebtPayment     | `t_debt` + `t_debt_payment`                                           |
| Shift           | `t_shift` + `r_cash_movement`                                         |
| Subscription    | `t_subscription` + `t_billing_invoice` + `t_billing_payment`          |
| WarungActivity  | `r_activity` + `r_audit_log`                                          |

Schema lama di-reset untuk environment dev sesuai keputusan; data production (bila ada kelak) memerlukan skrip migrasi terpisah.
