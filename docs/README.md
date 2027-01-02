# Dokumentasi Kasirium POS v2

Dokumen acuan sebelum dan selama refactor v2 (schema `m_`/`t_`/`r_`, App Router, modular monolith, billing).

| Dokumen                              | Isi                                                                                                        |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| [PRD.md](./PRD.md)                   | Visi produk, persona, permission matrix, ruang lingkup fungsional, NFR, roadmap, acceptance criteria       |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | Modular monolith, struktur direktori, multi-tenancy, auth/session, transaksi, billing, testing, deployment |
| [ERD.md](./ERD.md)                   | Skema tabel `m_`, `t_`, `r_`, enum, aturan data, pemetaan dari schema lama                                 |
| [BILLING.md](./BILLING.md)           | Plan, feature/entitlement, lifecycle subscription, invoice, pembayaran manual, adapter gateway, gating     |
| [POS_FLOWS.md](./POS_FLOWS.md)       | Alur onboarding, katalog/inventori, shift, checkout, void/refund, hutang, laporan, staf, billing           |

## Status

- **Phase 0 — Selesai:** dokumentasi PRD, arsitektur, ERD, billing, dan alur POS.
- **Phase 0.5 — Selesai:** upgrade tech stack (Node 24 LTS, pnpm 12, Next 16.5, React 19.3, TypeScript 6, Prisma 7.10, Zod 4, tRPC 11.37, ESLint 9 flat config, Vitest 5, Playwright, pino/Sentry, adapter email, pg-boss, CI Node 24).
- **Phase 1 — Selesai:** clean cutover ke App Router, schema `m_`/`t_`/`r_` + baseline migration, seed RBAC/plan/feature/demo tenant, Better Auth (session, verifikasi email, reset password, TOTP + backup codes), tRPC fetch handler + permission guard, halaman auth/dashboard/security, test & e2e.
- **Phase 2 — Selesai:** fondasi `AppError`/audit/activity/storage, modul Merchant & Outlet (onboarding, pengaturan, outlet), Staf & undangan (invite/accept/role/remove), Katalog (kategori, produk, gambar, stok awal), Inventori (saldo & ledger penyesuaian), halaman dashboard terkait.
- **Phase 3 — Selesai:** pelanggan, shift (buka/tutup + kas seharusnya), checkout penjualan (pajak inklusif/eksklusif, diskon, split payment, kredit/piutang, idempotency, nomor struk), void & refund dengan pemulihan stok, pembayaran piutang, laporan inti, halaman dashboard terkait + layar kasir dasar `/pos/[outletId]`.
- **Phase 4a — Selesai:** overhaul UI/UX — design tokens semantik, komponen bersama (PageHeader, DataTable, StatusBadge, Dialog, ConfirmDialog, Tabs), app shell sidebar + topbar responsif dengan switcher merchant/outlet, layout POS fullscreen, dan refactor seluruh halaman dashboard/auth/onboarding/POS.
- **Phase 5 — Selesai:** entitlement (limit outlet/member/transaksi + fitur laporan), gating write (past due/suspended), billing manual transfer (plan, invoice, submit bukti, verifikasi/tolak admin, perpanjangan periode), provider interface + webhook idempotent (`t_billing_webhook_event`), admin billing UI, export laporan CSV dan gating laporan lanjutan.
- **Phase 6 — Selesai (core P1):** supplier & purchase order (penerimaan parsial/penuh + `PURCHASE_IN`), transfer stok antar outlet (`TRANSFER_OUT`/`TRANSFER_IN`), stock opname (snapshot, hitung, penyesuaian, deteksi stok berubah), notifikasi (low stock, billing, member, transfer) + bell di topbar, halaman dashboard terkait.
- **Phase 7 — Selesai:** adapter gateway Midtrans (Snap checkout, verifikasi signature webhook, pencocokan payment pending), laporan P1 (laba kotor, valuasi stok, aging piutang) + export CSV, import/export produk CSV, retur pembelian (`PURCHASE_RETURN` + `qty_returned`), perbaikan alur POS (preview total server, auto-fill nominal non-tunai, validasi tender + error jelas, filter kategori, barcode Enter), dan toggle tema Terang/Gelap/Sistem.
- **Phase 8 — Selesai:** tindak lanjut Midtrans billing (status pending, batalkan/auto-expire pending, cek status opsional), kas masuk/keluar shift, halaman cetak struk, manajemen sesi perangkat, custom role (plan Pro), viewer aktivitas & audit log, dan thumbnail gambar produk di POS.
- **Phase 9 — Selesai:** Midtrans QRIS di POS per merchant (konfigurasi server key terenkripsi, Core API QRIS charge, sale `PENDING_PAYMENT`, polling status, webhook `POST /api/webhooks/pos/midtrans`, cancel/expire + restore stok, pengecualian dari laporan/limit, pengaturan gateway di Settings).

## Keputusan yang Disepakati

1. Prefix tabel: `m_` master, `t_` transaksi, `r_` relasi/riwayat.
2. Database dev di-reset dan dibangun ulang dengan schema baru (bukan migrasi data lama).
3. Arsitektur: Next.js App Router + modular monolith.
4. Billing: provider-agnostic (manual bank transfer + adapter gateway Midtrans/Xendit/Stripe).
