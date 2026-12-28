# Arsitektur — Kasirium POS v2

Dokumen ini mendampingi `docs/PRD.md` dan menjelaskan keputusan teknis implementasi refactor.

---

## 1. Gaya Arsitektur

**Modular monolith** di dalam satu aplikasi Next.js (App Router):

- Setiap domain adalah modul mandiri di `src/modules/*` dengan batas jelas (schema, service, repository, router/controller, komponen UI).
- Tidak ada akses langsung dari modul lain ke tabel internal modul lain; komunikasi lewat service publik modul atau kontrak yang jelas.
- Satu deployment, satu database, memudahkan transaksi lintas domain (mis. sale + stok + shift) dalam satu transaksi DB.
- Modul dapat diekstrak menjadi service terpisah bila skala menuntut, karena batas domain sudah tegas.

### Lapisan

| Lapisan       | Tanggung jawab                                           | Lokasi                                            |
| ------------- | -------------------------------------------------------- | ------------------------------------------------- |
| Transport     | Validasi input, auth/permission check, memanggil service | `modules/*/router.ts`, `app/api/**`               |
| Service       | Aturan bisnis, transaksi DB, koordinasi lintas modul     | `modules/*/service.ts`                            |
| Repository    | Query Prisma, mapping data                               | `modules/*/repository.ts`                         |
| Domain schema | Zod schema input/output, tipe domain                     | `modules/*/schema.ts`                             |
| UI            | Halaman & komponen; tidak menghitung uang/stok           | `app/**`, `modules/*/components`, `components/ui` |
| Platform      | DB, auth, trpc, audit, billing provider, storage, email  | `server/**`                                       |

Aturan penting:

- Router tRPC tipis: tanpa query Prisma langsung, kecuali query baca sederhana yang tetap melalui repository/service.
- Semua perhitungan uang, pajak, diskon, stok, entitlement terjadi di service.
- Client tidak pernah mengirim total final, harga jual, sisa stok, atau status pembayaran yang dipercaya.

---

## 2. Struktur Direktori Target

```text
src/
  app/
    (marketing)/page.tsx
    (auth)/login/page.tsx
    (auth)/register/page.tsx
    (auth)/verify-email/page.tsx
    (auth)/verify-mfa/page.tsx
    (auth)/invitations/accept/page.tsx
    (onboarding)/onboarding/page.tsx
    (dashboard)/dashboard/layout.tsx
    (dashboard)/dashboard/outlets/page.tsx
    (dashboard)/dashboard/catalog/...
    (dashboard)/dashboard/inventory/...
    (dashboard)/dashboard/customers/...
    (dashboard)/dashboard/shifts/...
    (dashboard)/dashboard/reports/...
    (dashboard)/dashboard/staff/...
    (dashboard)/dashboard/billing/...
    (dashboard)/dashboard/settings/...
    (pos)/pos/[outletId]/page.tsx        # layar kasir fullscreen
    api/trpc/[trpc]/route.ts
    api/webhooks/billing/[provider]/route.ts
    api/health/route.ts
  modules/
    auth/
    merchant/
    staff/
    catalog/
    inventory/
    customer/
    shift/
    sales/
    reporting/
    billing/
    notification/
    audit/
  server/
    db/
      client.ts
      transaction.ts
    trpc/
      trpc.ts
      root.ts
      context.ts
      procedures.ts
    auth/
      session.ts
      password.ts
      mfa.ts
    billing/
      provider.ts
      providers/manual.ts
      providers/midtrans.ts
    storage/
      driver.ts
      local.ts
      cloudinary.ts
    email/
      mailer.ts
    audit/
    env.ts
  components/
    ui/           # primitives shadcn-style
    layout/
  shared/
    schemas/
    utils/
    constants/
    types/
  tests/
    unit/
    integration/
    e2e/
  styles/
```

Struktur lama (`src/pages`, `src/features`, `src/server/api/routers`) dipensiunkan bertahap saat modul baru selesai. Selama transisi, route lama dapat tetap berjalan sampai halaman penggantinya siap.

---

## 3. Database & Penamaan

- PostgreSQL + Prisma 7 dengan `@prisma/adapter-pg`.
- Prefix tabel:
  - `m_` master: `m_user`, `m_merchant`, `m_outlet`, `m_role`, `m_permission`, `m_plan`, `m_feature`, `m_category`, `m_product`, `m_customer`, `m_supplier`, `m_tax`, `m_discount`, `m_payment_method`.
  - `t_` transaksi: `t_session`, `t_shift`, `t_sale`, `t_sale_item`, `t_sale_discount`, `t_sale_tax`, `t_payment`, `t_refund`, `t_refund_item`, `t_debt`, `t_debt_payment`, `t_purchase`, `t_purchase_item`, `t_subscription`, `t_billing_invoice`, `t_billing_payment`.
  - `r_` relasi/riwayat: `r_member`, `r_role_permission`, `r_plan_feature`, `r_invitation`, `r_stock_balance`, `r_stock_movement`, `r_cash_movement`, `r_usage_event`, `r_audit_log`, `r_activity`, `r_notification`.
- Nama model Prisma tanpa prefix (mis. `Merchant`), nama tabel lewat `@@map("m_merchant")`; kolom `snake_case` lewat `@map`.
- Primary key UUID v4 (`@default(uuid())`) untuk semua tabel domain; tabel referensi kecil boleh memakai kode unik.
- Kolom standar: `id`, `created_at`, `updated_at`, `deleted_at` (soft delete bila relevan), `merchant_id`, `outlet_id` pada data operasional.
- Uang: `Decimal @db.Decimal(18, 2)`; kurs/persen: `Decimal(9,4)`; qty boleh `Decimal(18,3)` untuk produk berat.
- Enum untuk status yang terbatas. Hindari string bebas untuk state machine.
- Index komposit: `(merchant_id, ...)`, `(outlet_id, created_at)`, `(outlet_id, receipt_no)` unik.
- Semua FK memakai `ON DELETE RESTRICT` atau `SET NULL` sesuai kebutuhan audit; cascade hanya untuk tabel anak murni (mis. `t_sale_item`).

---

## 4. Multi-Tenancy & Otorisasi

- Tenant = `merchant_id`. Semua tabel domain wajib punya `merchant_id` (langsung atau melalui parent yang jelas).
- Outlet = `outlet_id`; transaksi operasional wajib punya `outlet_id`.
- Context tRPC memuat:
  - `user` (dari session valid),
  - `session` (id, expiresAt),
  - `memberships` (merchant → role → permissions),
  - resolver `requirePermission(permission, { merchantId, outletId })` yang mengembalikan konteks terotorisasi.
- Procedure private hanya memastikan login; procedure berizin memakai middleware yang memeriksa membership + permission + scoping.
- `merchantProcedure` / `outletProcedure` adalah procedure factory dengan input/konteks `merchantId`/`outletId` yang sudah diverifikasi.
- Repository menerima `merchantId`/`outletId` sebagai argumen wajib, bukan mengandalkan filter dari luar.
- Permission di-cache per request (bukan global) untuk memastikan pencabutan role langsung berlaku.

---

## 5. Autentikasi & Session

- Identity & session dikelola **Better Auth 1.7** dengan Prisma adapter dan model yang dipetakan ke prefix: `User → m_user`, `Account → m_account`, `Session → t_session`, `Verification → t_verification`, `TwoFactor → r_two_factor`.
- Route handler App Router: `src/app/api/auth/[...all]/route.ts` (`toNextJsHandler`). Cookie session diurus Better Auth (`HttpOnly`, `Secure` di production).
- Email/password: `requireEmailVerification`; verifikasi email dan reset password dikirim lewat `src/server/email/mailer.ts` (SMTP/Resend/log di development).
- MFA: plugin `twoFactor` (TOTP + backup codes) dengan rate limit built-in Better Auth.
- Field domain tambahan pada user: `username`, `phone`, `isActive`, `isPlatformAdmin`, `lastLoginAt`, `twoFactorEnabled`.
- tRPC context memuat session Better Auth, user aktif, dan membership/permission dari `r_member`/`m_role`/`r_role_permission`; user nonaktif ditolak.
- Rate limit tRPC in-memory untuk development/single instance; untuk produksi multi-instance gunakan store bersama (Redis) di Phase berikutnya.
- RBAC tidak memakai organization plugin Better Auth; domain merchant/outlet/member tetap dikelola sendiri agar sesuai kebutuhan POS.

---

## 6. Transaksi & Konsistensi

- Service memakai helper `withTransaction(async (tx) => ...)`; semua repository di dalamnya menerima `tx`.
- Pola checkout:
  1. Muat produk + harga + pajak + diskon dari DB.
  2. Validasi stok dengan conditional update (`UPDATE ... WHERE stock >= qty`) atau `SELECT ... FOR UPDATE` via raw/Prisma interactive transaction.
  3. Buat sale, item, diskon, pajak, payment, debt, stock movement, update balance, activity, audit dalam satu transaksi.
  4. Commit; kembalikan DTO lengkap dengan struk.
- Idempotency: tabel atau kolom `idempotency_key` unik per outlet pada `t_sale`, `t_payment`, `t_refund`; jika key sama mengembalikan hasil sebelumnya.
- Penomoran struk: sequence per outlet per hari; dibuat dalam transaksi dengan `INSERT ... ON CONFLICT` atau row lock pada counter.
- Uang dihitung memakai helper decimal (`Decimal.js`/Prisma.Decimal); pembulatan setengah ke atas pada 2 desimal di titik yang ditentukan.

---

## 7. Error Handling & Logging

- Error domain memakai kelas `AppError` dengan `code`, `message`, `httpStatus`, `details`.
- tRPC `errorFormatter` memetakan error domain ke kode tRPC yang sesuai.
- Error tak terduga dicatat dengan request id; client menerima pesan generik.
- Validasi input gagal → `BAD_REQUEST` dengan detail field.
- Tidak ada `console.log` data sensitif di production.

---

## 8. Audit & Activity

- `r_activity`: log bisnis ramah pengguna (mis. "Penjualan INV/... dibuat", "Stok produk X disesuaikan").
- `r_audit_log`: `actor_user_id`, `merchant_id`, `outlet_id`, `action`, `entity_type`, `entity_id`, `before`, `after`, `ip`, `user_agent`, `created_at`.
- Ditulis di dalam transaksi yang sama dengan perubahan datanya untuk mutation kritis.
- Hanya append; tidak ada endpoint update/delete.

---

## 9. Billing Architecture

- Plan/feature/entitlement dipisahkan dari kode: `m_plan`, `m_feature`, `r_plan_feature`, `t_subscription`, `t_billing_invoice`, `t_billing_payment`, `r_usage_event`.
- `EntitlementService`:
  - `getActiveSubscription(merchantId)` → plan + status + periode.
  - `hasFeature(merchantId, featureCode)` → boolean.
  - `assertLimit(merchantId, limitCode, currentCount, delta)` → throw `PLAN_LIMIT_EXCEEDED`.
  - `getUsage(merchantId, period)` dari `r_usage_event`/agregasi transaksi.
- Billing provider adapter:
  ```ts
  interface BillingProvider {
    code: string;
    createCheckout(input: CheckoutInput): Promise<CheckoutResult>;
    createInvoice?(input: InvoiceInput): Promise<InvoiceResult>;
    verifyWebhook(req: WebhookRequest): Promise<WebhookEvent>;
    refund?(input: RefundInput): Promise<RefundResult>;
  }
  ```
- Provider manual (`MANUAL_TRANSFER`) membuat instruksi transfer; webhook tidak ada; verifikasi oleh Admin Platform.
- Webhook handler menyimpan `provider_event_id` unik untuk idempotensi, memverifikasi signature, lalu memproses event di transaksi DB.

Detail skema dan status ada di `docs/BILLING.md`.

---

## 10. Storage & Email

- `StorageDriver`: `put(key, buffer, contentType)`, `delete(key)`, `url(key)`.
- Driver local untuk development (`public/uploads`), Cloudinary untuk production; dipilih dari env.
- `Mailer`: template-based (`verification`, `invitation`, `password_reset`, `billing_invoice`); driver SMTP; di development tanpa SMTP, pesan ditulis ke log (dan link dikembalikan hanya untuk dev/test).
- Semua email dikirim asinkron/best-effort; kegagalan email tidak menggagalkan transaksi bisnis utama (kecuali alur yang memang butuh email).

---

## 11. Frontend

- App Router dengan server components untuk data awal bila cocok; tRPC React Query untuk interaksi klien.
- Layout dashboard memuat outlet switcher dan menu berdasarkan permission.
- Halaman `/pos/[outletId]` dioptimalkan untuk kecepatan: keyboard-first, keranjang di memori klien, checkout satu request.
- State lokal minimal (Zustand untuk keranjang); tidak ada duplikasi aturan bisnis di client.
- Form memakai react-hook-form + Zod resolver yang berbagi schema dengan server.
- Komponen UI memakai Radix + Tailwind sesuai yang sudah ada.

---

## 12. Testing & CI

- Unit test: perhitungan uang/pajak/diskon, entitlement, state machine (sale, shift, refund, subscription), validasi schema.
- Integration test: service dengan database test (transaksi rollback atau schema terpisah), terutama checkout, stok, refund, billing.
- E2E smoke: register → verifikasi (dev link) → onboarding → produk → buka shift → checkout tunai/split/debt → refund → tutup shift → laporan → upgrade plan manual.
- CI: `pnpm install --frozen-lockfile`, `prisma migrate deploy` pada DB test, lint, typecheck, test, build, e2e smoke.
- Coverage minimum untuk service domain inti ditetapkan di CI (target awal 70% untuk `modules/sales`, `modules/inventory`, `modules/billing`).

---

## 13. Deployment & Environment

- Environment wajib tervalidasi (Zod): `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `NEXT_PUBLIC_BASE_URL`, storage/email/billing opsional.
- Migrasi Prisma dijalankan sebagai langkah rilis terpisah sebelum aplikasi baru menerima trafik.
- Backup database sebelum migrasi; restore diuji berkala.
- Log terstruktur ke stdout; health check `/api/health` memeriksa DB.
- Tidak ada secret di repository; `.env.example` selalu diperbarui.

---

## 14. Tech Stack v2 (Upgraded)

| Area          | Versi / pilihan                                                                                               |
| ------------- | ------------------------------------------------------------------------------------------------------------- |
| Runtime       | Node 24 LTS (`.nvmrc`), pnpm 12 + Corepack                                                                    |
| Framework     | Next.js 16.5 (Turbopack, `proxy.ts`), React 19.3                                                              |
| Bahasa        | TypeScript 6.0 strict, `verbatimModuleSyntax`, `noUncheckedIndexedAccess`                                     |
| Database      | PostgreSQL 16, Prisma 7.10.1, `@prisma/client`, `@prisma/adapter-pg`, `pg`                                    |
| API           | tRPC 11.37, TanStack Query 5, Zod 4, `@t3-oss/env-nextjs`                                                     |
| Auth          | Better Auth 1.7 (integrasi penuh Phase 1; legacy cookie auth tetap jalan)                                     |
| UI            | Tailwind CSS 4.3, shadcn/ui, Radix, Lucide, Recharts 3, `react-day-picker` 10, Sonner, Zustand                |
| Email         | Adapter `src/server/email/mailer.ts`: SMTP (Nodemailer) → Resend → log di development                         |
| Jobs          | `pg-boss` 12 (schema `pgboss`) dengan abstraksi `src/server/jobs`                                             |
| Observability | pino (redact cookie/password/token), Sentry opsional (`SENTRY_DSN` + `NEXT_PUBLIC_SENTRY_DSN`), `/api/health` |
| Testing       | Vitest 5 (unit/component/integration projects), Testing Library, Playwright 1.66                              |
| Lint/format   | ESLint 9 flat config (`eslint-config-next` 16), Prettier 3 + Tailwind plugin, Husky, lint-staged, Commitlint  |
| CI            | GitHub Actions: Node 24, pnpm, PostgreSQL 16 service, migrate + seed + lint + typecheck + test + build + e2e  |

Catatan kompatibilitas:

- **Prisma 8 belum dipakai:** Better Auth 1.7 mendukung Prisma sampai v7; engine Prisma 8 juga mensyaratkan Node `>=22.18`. Evaluasi ulang setelah Better Auth mendukung Prisma 8.
- **TypeScript 7 belum dipakai:** `eslint-config-next@16` mensyaratkan TypeScript `<6.1.0`; pakai TS 6.0.x.
- **ESLint 10 belum dipakai:** plugin bawaan `eslint-config-next@16` (`eslint-plugin-import`, `eslint-plugin-react`, `eslint-plugin-jsx-a11y`) belum semuanya mendukung ESLint 10; pakai ESLint 9.39.x.
- **Sentry** tidak aktif tanpa DSN; trace sample rate 0.1 production / 1.0 non-production. Source map upload memerlukan `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT`.
- **pg-boss** memakai schema terpisah `pgboss`; queue belum menjalankan job sampai modul billing/email Phase 1 menggunakannya.
- **server-only** belum dapat dipakai di Pages Router lama; akan ditambahkan kembali saat migrasi ke App Router.
