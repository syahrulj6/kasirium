# Billing & Subscription — Spesifikasi

Dokumen ini melengkapi `docs/PRD.md` dan `docs/ERD.md`. Fokus: plan, entitlement, siklus subscription, invoice, pembayaran manual, adapter gateway, dan enforcement.

---

## 1. Plan Bawaan

Nilai di bawah adalah seed awal; angka final tersimpan di `m_plan` dan `r_plan_feature` sehingga dapat diubah tanpa deploy.

| Code     | Nama    | Harga bulanan |   Trial |    Outlet |    Member |      Transaksi/bulan | Fitur                                                |
| -------- | ------- | ------------: | ------: | --------: | --------: | -------------------: | ---------------------------------------------------- |
| `FREE`   | Starter |          Rp 0 |       – |         1 |         2 |                  100 | Laporan dasar                                        |
| `GROWTH` | Growth  |     Rp 99.000 | 14 hari |         3 |        10 |               10.000 | Laporan lengkap, export CSV/PDF, multi-outlet        |
| `PRO`    | Pro     |    Rp 249.000 | 14 hari | Unlimited | Unlimited | Unlimited (fair use) | Semua Growth + analitik lanjutan, prioritas dukungan |

Feature catalog awal (`m_feature`):

| Code                 | Tipe    | Unit           | Keterangan                                       |
| -------------------- | ------- | -------------- | ------------------------------------------------ |
| `outlet_limit`       | LIMIT   | outlet         | Jumlah outlet aktif                              |
| `member_limit`       | LIMIT   | member         | Jumlah member aktif                              |
| `sale_monthly_limit` | LIMIT   | sale_per_month | Jumlah sale non-VOID per bulan kalender merchant |
| `multi_outlet`       | BOOLEAN | –              | Akses lebih dari satu outlet                     |
| `report_advanced`    | BOOLEAN | –              | Laporan lengkap/analitik                         |
| `report_export`      | BOOLEAN | –              | Export CSV/PDF                                   |
| `audit_log`          | BOOLEAN | –              | Akses audit log                                  |
| `priority_support`   | BOOLEAN | –              | Prioritas dukungan                               |
| `custom_role`        | BOOLEAN | –              | Role kustom (P1)                                 |

Default plan saat merchant dibuat: `FREE` (atau trial `GROWTH` bila `trial_days` diaktifkan pada plan/konfigurasi).

---

## 2. Entitlement

Entitlement = gabungan `m_plan` aktif + `r_plan_feature`.

### 2.1 Aturan Resolusi

1. Cari subscription aktif merchant: status `ACTIVE` atau `TRIALING` dengan `current_period_end > now()`, atau `PAST_DUE` masih dalam grace period.
2. Bila tidak ada → pakai plan `FREE` (graceful downgrade untuk akses baca; perilaku write diatur di §5).
3. Untuk setiap feature: `enabled` dan `limit_value`.
4. Cache per request; invalidasi saat subscription berubah.

### 2.2 Enforcement

- **Limit outlet**: hitung outlet aktif (`deleted_at IS NULL`); saat create outlet, `assertLimit(merchant, 'outlet_limit', count, 1)`.
- **Limit member**: hitung `r_member` ACTIVE; check saat invite/accept.
- **Limit transaksi**: hitung `t_sale` dengan `sold_at` dalam bulan kalender timezone merchant dan `status != VOID`; dicek di `sale.create` sebelum transaksi.
- **Fitur boolean**: cek di procedure/module (mis. `report.export`).
- Semua pengecekan di server. UI hanya menyembunyikan/menampilkan CTA upgrade.
- Pelanggaran mengembalikan error domain `PLAN_LIMIT_EXCEEDED` / `FEATURE_NOT_AVAILABLE` dengan `details: { feature, limit, current, upgradePlan }`.

### 2.3 Usage

- `r_usage_event` mencatat event terkait limit (mis. `sale.created` dengan `feature_code = sale_monthly_limit`).
- Dihitung dalam transaksi yang sama dengan sale.
- Untuk laporan/limit, query count dari `t_sale` tetap menjadi sumber kebenaran; `r_usage_event` untuk audit/analitik.

---

## 3. Siklus Subscription

```text
TRIALING --(bayar/aktivasi)--> ACTIVE
TRIALING --(trial habis tanpa bayar)--> EXPIRED
ACTIVE --(invoice jatuh tempo)--> PAST_DUE
PAST_DUE --(bayar dalam grace)--> ACTIVE (perpanjang periode)
PAST_DUE --(lewat grace)--> EXPIRED / downgrade FREE
ACTIVE --(cancel_at_period_end)--> EXPIRED di akhir periode
ACTIVE --(admin cancel)--> CANCELED
```

Aturan:

- Perpanjangan: `current_period_end` ditambah 1 bulan/1 tahun dari tanggal berakhir sebelumnya (bukan dari tanggal bayar) agar tidak menggerus masa aktif.
- Upgrade: aktif langsung; invoice selisih/periode baru dibuat sesuai kebijakan (v2: mulai periode baru, prorata disederhanakan dan didokumentasikan).
- Downgrade: plan baru berlaku di akhir periode berjalan; limit dicek saat perpanjangan.
- Grace period default 7 hari: akses tetap penuh; setelah lewat → merchant menjadi read-only (baca laporan tetap boleh, create/update transaksi diblokir) sampai bayar atau downgrade ke Free.
- Cancel: akses tetap sampai akhir periode, lalu `EXPIRED` → fallback Free.

---

## 4. Invoice & Pembayaran Manual

### 4.1 State Invoice

```text
DRAFT -> OPEN -> PAID
              -> VOID
              -> EXPIRED (lewat due_at)
```

- Invoice `OPEN` memiliki `invoice_no` unik, `due_at` (default 3 hari), total, periode.
- Satu invoice dapat memiliki beberapa `t_billing_payment` (percobaan pembayaran); pembayaran `PAID` menutup invoice.
- Overpay ditolak; underpay tetap `PENDING` dan dicatat sebagai pembayaran parsial (v2: verifikasi admin memutuskan; preferred exact amount).

### 4.2 Alur Manual Transfer

1. Owner memilih plan → sistem membuat/mengambil subscription dan invoice `OPEN`.
2. Sistem menampilkan instruksi transfer (rekening tujuan dari env `BILLING_BANK_*`), nominal, kode unik invoice, dan batas waktu.
3. Owner transfer lalu submit bukti: `reference_no`, `proof_url`, catatan → membuat `t_billing_payment` status `PENDING`.
4. Admin Platform (permission `billing.verify_payment`) memeriksa mutasi bank:
   - Setujui → payment `PAID`, invoice `PAID`, `paid_at`, subscription `ACTIVE` dan periode diperpanjang; audit log.
   - Tolak → payment `FAILED` dengan alasan; invoice tetap `OPEN`.
5. Semua aksi admin tercatat di `r_audit_log` (actor, before/after).

Catatan implementasi v2: verifikasi admin menggunakan flag `m_user.is_platform_admin` (`platformAdminProcedure`), bukan permission merchant, agar owner merchant tidak otomatis dapat memverifikasi pembayaran.

Endpoint internal (tRPC):

- Merchant: `billing.getPlans`, `billing.getSubscription`, `billing.createInvoice`, `billing.submitManualPayment`, `billing.listInvoices`.
- Admin: `billing.admin.listPayments`, `billing.admin.verifyPayment`, `billing.admin.rejectPayment`, `billing.admin.changePlan`.

### 4.3 Webhook (Gateway)

- Route: `POST /api/webhooks/billing/[provider]`.
- Body mentah disimpan; signature diverifikasi memakai secret per provider.
- Idempotensi: `provider_event_id` unik pada tabel `t_billing_webhook_event` (`provider`, `provider_event_id`), event duplikat diabaikan.
- Handler memverifikasi nominal, invoice, dan status sebelum mengubah state.
- Respons selalu `2xx` untuk event yang valid/sudah diproses agar provider tidak retry tak perlu; error internal dicatat dan dibalas `5xx` bila perlu retry.
- Tidak bergantung pada session/cookie; autentikasi hanya signature provider.

---

## 5. Gating Perilaku

| Kondisi                 | Baca data | Buat/ubah transaksi                  | Billing UI |
| ----------------------- | --------- | ------------------------------------ | ---------- |
| Plan aktif/trial        | ✓         | ✓                                    | ✓          |
| Limit tercapai          | ✓         | Ditolak dengan `PLAN_LIMIT_EXCEEDED` | ✓          |
| PAST_DUE dalam grace    | ✓         | ✓                                    | ✓          |
| PAST_DUE lewat grace    | ✓         | Ditolak (`SUBSCRIPTION_PAST_DUE`)    | ✓          |
| EXPIRED → fallback FREE | ✓         | Mengikuti limit Free                 | ✓          |
| SUSPENDED               | Ditolak   | Ditolak                              | ✓          |

- Owner selalu dapat mengakses halaman billing untuk membayar.
- Kasir yang terkena blokir mendapat pesan jelas untuk menghubungi Owner.
- Gating dicek pada service (`assertWritable(merchantId)`) bukan hanya middleware UI.

---

## 6. Provider Adapter

```ts
export interface BillingProvider {
  readonly code: "MANUAL_TRANSFER" | "MIDTRANS" | "XENDIT" | "STRIPE";

  createCheckout(input: {
    merchantId: string;
    invoiceId: string;
    invoiceNo: string;
    amount: number | string;
    currency: string;
    customerEmail?: string;
    successUrl: string;
    failureUrl: string;
  }): Promise<{
    providerRef: string;
    checkoutUrl?: string;
    instructions?: Record<string, string>;
    expiresAt?: Date;
  }>;

  verifyWebhook(input: {
    rawBody: string;
    headers: Record<string, string | string[] | undefined>;
  }): Promise<{
    eventId: string;
    type:
      | "payment.paid"
      | "payment.failed"
      | "payment.expired"
      | "payment.refunded";
    providerPaymentId: string;
    invoiceNo?: string;
    amount?: string;
    paidAt?: Date;
    raw: unknown;
  }>;

  refund?(input: {
    providerPaymentId: string;
    amount: string;
    reason?: string;
  }): Promise<{
    providerRefundId: string;
    status: "PENDING" | "DONE" | "FAILED";
  }>;
}
```

- `ManualTransferProvider`: `createCheckout` mengembalikan instruksi transfer; `verifyWebhook` tidak dipakai (admin verification memakai service).
- Adapter gateway diimplementasikan pada fase 5; kredensial dari env (`MIDTRANS_SERVER_KEY`, `MIDTRANS_CLIENT_KEY`, `MIDTRANS_IS_PRODUCTION`).
- Midtrans Snap: `billing.createCheckout` membuat transaksi Snap dan menyimpan `BillingPayment` PENDING (provider `MIDTRANS`, `providerPaymentId` = Snap token); webhook `POST /api/webhooks/billing/midtrans` memverifikasi `signature_key` SHA-512 dan mencocokkan payment pending berdasarkan invoice.
- Provider dipilih per invoice dan disimpan di `t_billing_payment.provider`.

---

## 7. Konfigurasi Environment

```env
# Billing
BILLING_DEFAULT_PLAN="FREE"
BILLING_TRIAL_DAYS="14"
BILLING_GRACE_PERIOD_DAYS="7"
BILLING_BANK_NAME=""
BILLING_BANK_ACCOUNT_NUMBER=""
BILLING_BANK_ACCOUNT_NAME=""
BILLING_MANUAL_INSTRUCTIONS=""
# Gateway opsional (fase adapter)
MIDTRANS_SERVER_KEY=""
MIDTRANS_CLIENT_KEY=""
XENDIT_SECRET_KEY=""
STRIPE_SECRET_KEY=""
STRIPE_WEBHOOK_SECRET=""
```

Semua opsional divalidasi di `server/env.ts`; bila kosong, hanya `MANUAL_TRANSFER` yang tersedia.

---

## 8. Seed Awal Billing

Seed harus idempoten membuat:

- `m_feature`: seluruh feature catalog.
- `m_plan`: FREE, GROWTH, PRO.
- `r_plan_feature`: pemetaan limit dan boolean sesuai tabel §1.
- Merchant demo: subscription `ACTIVE` plan `FREE` (atau `TRIALING` bila trial diaktifkan).

---

## 9. Acceptance Criteria Billing

1. Merchant baru otomatis memiliki subscription yang valid dan entitlement dapat dibaca.
2. Create outlet/member/sale ditolak server saat limit tercapai; pesan error memuat limit dan plan.
3. Owner dapat membuat invoice OPEN, submit bukti transfer; admin dapat approve/reject; status invoice/subscription berubah konsisten dalam transaksi DB.
4. Approve pembayaran memperpanjang `current_period_end` satu periode dan mengaktifkan kembali merchant read-only.
5. Webhook adapter (bila diaktifkan) idempotent terhadap event duplikat dan memverifikasi signature.
6. Downgrade/cancel mengikuti aturan akhir periode; setelah expired fallback ke Free.
7. Semua aksi billing tercatat di `r_audit_log` dan tidak ada data pembayaran sensitif yang bocor ke client non-admin.
8. Unit test untuk state machine subscription/invoice dan perhitungan perpanjangan periode lulus.
