# Product Requirements Document (PRD) — WarungKu POS

**Version:** 2.0
**Status:** Draft for implementation
**Product:** WarungKu (Kasirium) — Point of Sale untuk UMKM hingga menengah
**Platform:** Web (Next.js App Router), responsive untuk desktop, tablet, dan mobile kasir

---

## 1. Ringkasan Produk

WarungKu adalah aplikasi Point of Sale (POS) multi-tenant dan multi-outlet untuk usaha ritel, warung, kafe, dan toko kelontong. Produk mencakup katalog produk, inventori berbasis ledger stok, kasir, shift, pembayaran tunai/non-tunai/hutang, pelanggan dan piutang, laporan, manajemen staf berbasis RBAC, serta langganan berbayar (billing).

Refactor v2 mengganti schema dan alur lama menjadi standar berikut:

- Penamaan tabel database: `m_` (master), `t_` (transaksi), `r_` (relasi/riwayat).
- Uang memakai `Decimal`, bukan `Float`; stok per outlet dengan ledger mutasi.
- Next.js App Router + modular monolith, tRPC v11, Prisma, PostgreSQL.
- Semua aturan bisnis ditegakkan di server; client hanya menampilkan.
- Billing provider-agnostic dengan adapter gateway.

### 1.1 Tujuan

1. Transaksi kasir cepat, akurat, dan aman terhadap manipulasi harga/total.
2. Stok dan kas selalu dapat direkonsiliasi dan diaudit.
3. Satu merchant dapat mengelola banyak outlet dan banyak staf tanpa kebocoran data antar tenant.
4. Laporan operasional tersedia real-time untuk pemilik.
5. Monetisasi lewat plan Free/Growth/Pro dengan entitlement yang tegas.

### 1.2 Non-Goal (v2.0)

- Akuntansi penuh (jurnal umum, neraca) — hanya laporan operasional.
- Marketplace/e-commerce storefront.
- Integrasi hardware POS (printer ESC/POS, cash drawer, scanner) — disiapkan sebagai adapter pada fase berikutnya.
- Multi-currency — semua transaksi memakai IDR.
- Mobile native (Android/iOS) — web responsive/PWA.

### 1.3 Definisi Istilah

| Istilah        | Arti                                                            |
| -------------- | --------------------------------------------------------------- |
| Merchant       | Badan usaha/tenant yang memegang langganan dan data             |
| Outlet         | Lokasi fisik/kasir di bawah satu merchant                       |
| Member         | Pengguna (user) yang terhubung ke merchant dengan role tertentu |
| Shift          | Sesi kerja kasir pada satu outlet                               |
| Sale           | Dokumen penjualan (receipt)                                     |
| Tender/Payment | Pembayaran untuk sale; bisa lebih dari satu (split payment)     |
| Stock ledger   | Catatan mutasi stok; saldo stok selalu turunan ledger           |
| Entitlement    | Hak fitur/limit yang didapat merchant dari plan aktif           |

---

## 2. Persona & Peran

| Persona             | Kebutuhan utama                                            |
| ------------------- | ---------------------------------------------------------- |
| Pemilik (Owner)     | Melihat seluruh outlet, laporan, staf, billing, pengaturan |
| Manajer (Manager)   | Operasional outlet, produk, stok, laporan, staf            |
| Kasir (Cashier)     | Transaksi cepat, shift, pembayaran, struk                  |
| Staf Gudang (Staff) | Produk, stok masuk/keluar, penyesuaian stok                |
| Admin Platform      | Verifikasi pembayaran manual, kelola plan, audit           |

### 2.1 Permission Matrix

Permission bersifat granular dan disimpan di database (`m_permission`, `r_role_permission`). Ringkasan role bawaan:

| Permission         | Owner | Manager | Cashier | Staff |
| ------------------ | :---: | :-----: | :-----: | :---: |
| merchant.manage    |   ✓   |    –    |    –    |   –   |
| outlet.manage      |   ✓   |    ✓    |    –    |   –   |
| member.manage      |   ✓   |    ✓    |    –    |   –   |
| role.manage        |   ✓   |    –    |    –    |   –   |
| catalog.read       |   ✓   |    ✓    |    ✓    |   ✓   |
| catalog.write      |   ✓   |    ✓    |    –    |   ✓   |
| category.write     |   ✓   |    ✓    |    –    |   ✓   |
| inventory.adjust   |   ✓   |    ✓    |    –    |   ✓   |
| inventory.purchase |   ✓   |    ✓    |    –    |   ✓   |
| sale.create        |   ✓   |    ✓    |    ✓    |   –   |
| sale.discount      |   ✓   |    ✓    |   ✓*    |   –   |
| sale.void          |   ✓   |    ✓    |    –    |   –   |
| sale.refund        |   ✓   |    ✓    |    –    |   –   |
| shift.open         |   ✓   |    ✓    |    ✓    |   –   |
| shift.close        |   ✓   |    ✓    |   ✓**   |   –   |
| shift.view_all     |   ✓   |    ✓    |    –    |   –   |
| customer.manage    |   ✓   |    ✓    |    ✓    |   ✓   |
| debt.manage        |   ✓   |    ✓    |    ✓    |   –   |
| report.view        |   ✓   |    ✓    |    –    |   –   |
| report.export      |   ✓   |    ✓    |    –    |   –   |
| billing.view       |   ✓   |    –    |    –    |   –   |
| billing.manage     |   ✓   |    –    |    –    |   –   |

`*` Kasir hanya boleh diskon sampai batas yang diizinkan (`max_discount_percent` pada role/member).
`**` Kasir hanya dapat menutup shift miliknya sendiri.

Aturan tambahan:

- Hanya Owner yang dapat mengubah role dan billing.
- Manager tidak dapat mengangkat member menjadi Owner atau menurunkan Owner.
- Owner terakhir merchant tidak boleh dihapus/diturunkan.
- Semua pengecekan role/permission dilakukan di server untuk setiap request.

---

## 3. Ruang Lingkup Fungsional

Prioritas: **P0** wajib untuk rilis v2.0, **P1** penting setelah fondasi stabil, **P2** lanjutan.

### 3.1 Autentikasi & Akun (P0)

- Register dengan email + password (kebijakan password kuat), verifikasi email.
- Login/logout dengan session server-side; token sesi disimpan sebagai hash, dapat dicabut.
- MFA TOTP opsional; backup code sekali pakai.
- Reset/change password; rate limit login dan endpoint publik.
- Profil pengguna: nama, email, foto (opsional).
- Session list & revoke device (P1).

Acceptance criteria:

- Session tidak valid/kedaluwarsa selalu ditolak di API dan halaman terproteksi.
- Logout mencabut session di server, bukan hanya menghapus cookie.
- MFA wajib diverifikasi sebelum akses dashboard bila diaktifkan.

### 3.2 Merchant & Outlet (P0)

- Satu akun dapat membuat satu atau lebih merchant sesuai plan.
- Data merchant: nama, alamat, telepon, logo, timezone, mata uang (IDR), pengaturan pajak default.
- Outlet: nama, alamat, telepon, kode outlet, status aktif, jam operasional (P1), pengaturan receipt.
- Soft delete untuk merchant/outlet; data transaksi tetap tersimpan.

Aturan:

- Semua query domain wajib ter-scope ke `merchant_id` dan `outlet_id` yang diotorisasi.
- Outlet nonaktif tidak dapat dibuatkan transaksi baru.

### 3.3 Staf & RBAC (P0)

- Undang staf lewat email dengan token single-use, kedaluwarsa 7 hari, disimpan sebagai hash.
- Penerima undangan harus login dengan email yang sama; email harus cocok.
- Role assignment dibatasi oleh permission pemanggil.
- Hapus member mencabut akses dan seluruh session aktifnya.

### 3.4 Katalog Produk (P0)

- Kategori per merchant/outlet.
- Produk: nama, SKU unik per merchant, barcode opsional, deskripsi, harga jual, harga modal (HPP), satuan, kategori, gambar, status aktif, pajak opsional, flag "dapat dijual" dan "dilacak stok".
- Varian produk (ukuran/rasa) dan bundling (P1).
- Harga dan HPP per outlet (P1); default mengikuti merchant.
- Import/export CSV produk (P1).

Aturan:

- SKU wajib unik dalam satu merchant; barcode wajib unik dalam satu merchant.
- Harga jual dan HPP tidak boleh negatif; HPP tidak tampil untuk role tanpa permission.
- Produk nonaktif tidak muncul di kasir namun tetap valid di riwayat transaksi.

### 3.5 Inventori (P0)

- Saldo stok per produk per outlet (`r_stock_balance`).
- Semua perubahan stok melalui `r_stock_movement` (tipe: SALE, SALE_VOID, SALE_REFUND, ADJUSTMENT_IN, ADJUSTMENT_OUT, PURCHASE_IN, PURCHASE_RETURN, TRANSFER_IN, TRANSFER_OUT, OPENING).
- Penyesuaian stok manual wajib alasan.
- Stok minimum (`min_stock`) dan alert stok rendah.
- Transfer antar-outlet (P1) dengan status draft/in-transit/received.
- Purchase order dan penerimaan barang (P1).
- Stock opname/cycle count (P1).

Aturan:

- Stok tidak boleh negatif; penjualan melebihi stok ditolak.
- Penyesuaian/transfer/purchase mengubah saldo dan ledger dalam satu transaksi DB.
- `r_stock_balance` hanya boleh berubah bersamaan dengan baris `r_stock_movement` (service layer).

### 3.6 Pelanggan & Piutang (P0)

- Data pelanggan: nama, telepon, email, alamat, catatan, status aktif.
- Riwayat transaksi pelanggan.
- Penjualan kredit (`tender_type = DEBT`) wajib pelanggan; simpan sisa piutang di `t_debt`.
- Credit limit opsional per pelanggan.
- Pembayaran piutang (`t_debt_payment`) dengan alokasi ke sale/piutang.
- Laporan aging piutang (P1).

Aturan:

- Total pembayaran piutang tidak boleh melebihi sisa piutang.
- Piutang lunas mengubah status menjadi PAID.
- Pelanggan dengan piutang aktif tidak dapat dihapus permanen.

### 3.7 Shift Kasir (P0)

- Buka shift: outlet, kasir, modal awal, waktu buka; satu member hanya boleh punya satu shift OPEN.
- Tutup shift: input kas aktual, catatan; sistem menghitung kas seharusnya.
- Kas seharusnya = modal awal + penjualan tunai − refund tunai − kas keluar + kas masuk.
- Selisih kas tercatat (`cash_difference`) dan alasan.
- Kas keluar/masuk selama shift (`r_cash_movement`, P1).
- Riwayat shift: kasir hanya melihat miliknya; manager/owner melihat semua outlet.

Aturan:

- Bila outlet mewajibkan shift, transaksi tidak dapat dibuat tanpa shift OPEN.
- Satu sale terkait ke shift yang aktif saat transaksi dibuat.
- Shift yang sudah ditutup bersifat final untuk audit.

### 3.8 Kasir & Penjualan (P0)

- Pencarian produk berdasarkan nama/SKU/barcode.
- Keranjang: tambah/kurang qty, ubah harga hanya dengan permission, catatan item.
- Diskon: per item dan per sale (nominal/persen), dibatasi permission dan batas maksimum.
- Pajak: pajak inklusif/eksklusif dari `m_tax`.
- Split payment: lebih dari satu tender (CASH, QRIS, BANK_TRANSFER, E_WALLET, CARD, DEBT, OTHER).
- Tunai: input uang diterima, hitung kembalian; tender tidak boleh melebihi sisa tagihan kecuali tunai.
- Sales order/hold dan resume (P1).
- Nomor struk unik per outlet (format `INV/{outlet_code}/{YYYYMMDD}/{sequence}`).
- Cetak/unduh struk PDF/thermal (P1).
- Idempotency key pada checkout untuk mencegah duplikasi saat retry.

Aturan perhitungan (server-side):

1. Subtotal = Σ(harga jual × qty) diambil dari DB, bukan dari client.
2. Diskon divalidasi terhadap batas permission.
3. DPP = Subtotal − Diskon.
4. Pajak dihitung dari DPP sesuai mode pajak.
5. Total = DPP + Pajak.
6. Total yang dibayar = Σ tender. Sale `PAID` bila total pembayaran ≥ total; `PARTIAL` bila kurang; `UNPAID` bila nol.
7. Tender DEBT menciptakan `t_debt` sebesar kekurangan/tender kredit.
8. Perubahan stok, payment, debt, shift total, activity, audit terjadi dalam satu transaksi DB.

### 3.9 Void & Refund (P0)

- Void sale (`VOID`): membatalkan sale sebelum/sesudah bayar dengan permission `sale.void`; stok dikembalikan; payment dianggap dibatalkan; alasan wajib.
- Refund penuh atau sebagian per item (`t_refund`, `t_refund_item`): mengembalikan stok dan mencatat pengembalian dana.
- Tidak menghapus sale asli; semua perubahan berupa dokumen baru plus status.
- Refund tunai mengurangi kas shift aktif/terakhir sesuai kebijakan.
- Refund ke metode non-tunai dicatat sebagai `REFUND` payment/reversal.

Aturan:

- Sale yang sudah direfund penuh tidak dapat direfund lagi.
- Qty refund tidak boleh melebihi qty terjual − qty sudah direfund.
- Sale VOID/REFUNDED tidak dihitung dalam omzet bersih, tetap tersimpan untuk jejak audit.

### 3.10 Laporan (P0)

- Ringkasan harian: omzet bersih, jumlah transaksi, rata-rata transaksi, laba kotor (omzet − HPP, P1).
- Laporan penjualan per periode, per outlet, per kasir, per metode bayar, per produk, per kategori, diskon, pajak.
- Laporan stok: saldo, mutasi, stok rendah, nilai persediaan (P1).
- Laporan piutang dan aging (P1).
- Filter wajib: merchant/outlet (terotorisasi), rentang tanggal berbasis timezone outlet.
- Export CSV/PDF dibatasi entitlement `report.export`.
- Semua laporan mengecualikan sale VOID/REFUNDED dari omzet, kecuali laporan audit.

### 3.11 Activity & Audit (P0)

- Activity log bisnis yang mudah dibaca (`r_activity`).
- Audit log teknis (`r_audit_log`) mencatat actor, aksi, entitas, sebelum/sesudah (diff), IP, user agent, waktu.
- Mutation penting: perubahan harga/stok, void/refund, perubahan role, billing, login gagal berulang.

### 3.12 Notifikasi & Email (P1)

- Email verifikasi, undangan staf, reset password, invoice/kuitansi billing.
- Adapter email: SMTP/provider; pada development tanpa konfigurasi, link ditulis ke log dan dikembalikan sebagai `devLink` hanya di luar production.

### 3.13 Billing & Langganan (P0)

Lihat `docs/BILLING.md` untuk detail. Ringkasan:

- Plan: Free, Growth, Pro; harga dan fitur disimpan di DB (`m_plan`, `m_feature`, `r_plan_feature`).
- Trial 14 hari untuk plan berbayar (opsional dikonfigurasi).
- Subscription lifecycle: TRIALING, ACTIVE, PAST_DUE, CANCELED, EXPIRED.
- Invoice dan pembayaran: manual bank transfer dengan verifikasi Admin Platform; adapter gateway (Midtrans/Xendit/Stripe) disiapkan.
- Entitlement ditegakkan di server untuk limit (outlet, member, transaksi/bulan) dan fitur (export, analytics, multi-outlet).
- Saat limit tercapai: transaksi baru diblokir dengan pesan upgrade; data tetap dapat dibaca.
- Saat PAST_DUE melewati grace period: merchant menjadi read-only sampai pembayaran atau downgrade ke Free.

### 3.14 Admin Platform (P1)

- Melihat merchant, subscription, invoice.
- Verifikasi/tolak pembayaran manual dengan catatan.
- Mengubah plan merchant, memperpanjang masa aktif, membatalkan.
- Impersonation tidak termasuk v2.0.

---

## 4. Alur Bisnis Utama

### 4.1 Onboarding Merchant

1. User register dan verifikasi email.
2. User membuat merchant (nama, alamat, timezone) dan outlet pertama.
3. Sistem membuat subscription Free/trial dan membership Owner.
4. Sistem menyediakan kategori/metode bayar/pajak default.
5. Owner mengundang staf dan mulai menambah produk.

### 4.2 Siklus Penjualan

1. Kasir login → pilih outlet → buka shift (modal awal).
2. Tambah produk ke keranjang (scan/cari).
3. Terapkan diskon/pajak bila diizinkan.
4. Checkout → pilih metode bayar (bisa split) → input tunai/kartu/QRIS → selesai.
5. Server memvalidasi harga, stok, diskon, entitlement, shift, lalu menyimpan sale + item + payment + stock movement + activity dalam satu transaksi DB.
6. Struk tampil/cetak; saldo stok dan laporan langsung terbarui.
7. Kasir tutup shift → input kas aktual → sistem hitung selisih.

### 4.3 Penjualan Kredit (Hutang)

1. Kasir memilih pelanggan (wajib).
2. Checkout dengan tender DEBT (sebagian/seluruh total).
3. Sistem membuat piutang sebesar porsi kredit.
4. Pembayaran piutang kapan pun lewat menu pelanggan/piutang; alokasi otomatis ke sale tertua atau dipilih manual.
5. Piutang lunas → status PAID, tercatat di laporan.

### 4.4 Void/Refund

1. Manager/Owner membuka sale → pilih void atau refund.
2. Pilih item & qty refund, metode pengembalian dana, alasan.
3. Sistem memvalidasi batas qty, mengembalikan stok via ledger, mencatat payment reversal, mengubah status sale.
4. Audit log dan activity tertulis.

### 4.5 Billing

1. Owner memilih plan → sistem membuat invoice OPEN.
2. Owner transfer manual lalu upload bukti/referensi.
3. Admin memverifikasi → pembayaran PAID → subscription aktif/perpanjang.
4. Gateway adapter (fase lanjut) membuat checkout dan menerima webhook idempotent.

---

## 5. Kebutuhan Non-Fungsional

### 5.1 Keamanan

- Password scrypt/argon2 dengan salt unik; tidak pernah disimpan/log dalam bentuk plain.
- Session token acak minimal 256-bit, disimpan hash di DB, cookie `HttpOnly`, `SameSite=Lax`, `Secure` di production; rotasi saat login dan hak istimewa berubah.
- CSRF: mutation memakai cookie session dengan verifikasi origin; webhook memverifikasi signature.
- Otorisasi dicek di setiap procedure berdasarkan membership/permission dan scoping merchant/outlet.
- Input selalu divalidasi Zod; output tidak membocorkan field sensitif (password hash, token).
- Rate limiting untuk login, register, resend email, dan endpoint publik.
- Audit log tidak dapat diubah dari API; hanya append.

### 5.2 Integritas Data

- Semua operasi multi-tabel menggunakan transaksi DB dengan isolation memadai.
- Uang disimpan `Decimal(18,2)`; pembulatan eksplisit di service.
- Stok diubah atomik dengan syarat saldo cukup (conditional update/row lock).
- Idempotency key untuk checkout, payment, refund, webhook.
- Foreign key + index untuk tenant/outlet/waktu/status.

### 5.3 Performa

- Query list wajib pagination (cursor/offset) dan filter index.
- Target response tRPC p95 < 500ms untuk operasi kasir pada data 100k sale.
- Dashboard memakai agregasi terjadwal/materialized view bila diperlukan (P1).

### 5.4 Observability

- Structured logging dengan request id; error server tercatat tanpa data sensitif.
- Health check endpoint; metrik dasar error rate dan latency.

### 5.5 Aksesibilitas & UX

- Responsive; alur kasir dapat dioperasikan dengan keyboard.
- Bahasa UI Indonesia; format Rupiah `id-ID`; tanggal sesuai timezone outlet.
- Loading/empty/error state konsisten.

### 5.6 Kompatibilitas & Deployment

- Node.js 20+; PostgreSQL 15+; build Next.js standalone.
- Variabel environment tervalidasi saat start; migrasi dijalankan sebelum rilis.
- Backup database terjadwal didokumentasikan.

---

## 6. Metrik Keberhasilan

- Waktu checkout rata-rata < 30 detik untuk 5 item.
- 0 selisih stok antara ledger dan saldo pada rekonsiliasi harian.
- 0 kebocoran data antar merchant pada uji otorisasi.
- Error rate 5xx < 1%.
- Conversion merchant Free → berbayar terukur lewat event billing.

---

## 7. Roadmap & Prioritas

| Fase | Isi                                                                 | Prioritas |
| ---- | ------------------------------------------------------------------- | --------- |
| 0    | PRD, arsitektur, ERD, spesifikasi billing, alur POS                 | P0        |
| 1    | Schema baru, seed, foundation App Router/tRPC/auth/RBAC             | P0        |
| 2    | Merchant/outlet/member, katalog, inventori ledger                   | P0        |
| 3    | Shift, sale, payment, debt, void/refund, activity                   | P0        |
| 4    | Laporan inti, UI kasir & dashboard                                  | P0        |
| 5    | Billing manual + entitlement + adapter gateway                      | P0        |
| 6    | Transfer stok, purchase order, stock opname, export, notifikasi     | P1        |
| 7    | Varian/bundling, laporan laba kotor, session device, admin platform | P1/P2     |

---

## 8. Kriteria Penerimaan Rilis v2.0

1. Schema database mengikuti prefix `m_`, `t_`, `r_`, uang `Decimal`, stok ledger per outlet.
2. Checkout menghitung semua harga/pajak/diskon di server dan atomik; tidak ada oversell.
3. Split payment, penjualan kredit, pembayaran piutang, void/refund, buka/tutup shift berfungsi dan teruji.
4. Seluruh endpoint terotorisasi per merchant/outlet dan permission; permission matrix lulus uji.
5. Session server-side dengan revoke; MFA dan verifikasi email berfungsi.
6. Laporan inti sesuai periode/outlet dan mengecualikan transaksi void/refund dengan benar.
7. Billing plan, entitlement, invoice, pembayaran manual, dan webhook adapter berfungsi; gating ditegakkan server.
8. `typecheck`, `lint`, unit/integration test service, build, dan smoke test end-to-end lulus.
9. Seed menghasilkan environment lokal siap pakai: plan, permission, demo merchant/outlet, owner, kasir, produk, dan metode bayar.

---

## Lampiran A. Tech Stack v2

| Area           | Pilihan                                                            |
| -------------- | ------------------------------------------------------------------ |
| Runtime        | Node 24 LTS, pnpm 12                                               |
| Framework      | Next.js 16.5 App Router, React 19.3                                |
| Bahasa         | TypeScript 6.0 strict                                              |
| Data           | PostgreSQL 16, Prisma 7.10.1 + driver adapter `pg`                 |
| API / validasi | tRPC v11, TanStack Query 5, Zod 4                                  |
| Auth           | Better Auth 1.7 (Phase 1)                                          |
| UI             | Tailwind CSS v4, shadcn/ui, Radix, Recharts 3, react-day-picker 10 |
| Email / jobs   | SMTP/Resend adapter, pg-boss                                       |
| Observability  | pino, Sentry opsional, `/api/health`                               |
| Testing        | Vitest 5, Testing Library, Playwright                              |
| CI             | GitHub Actions, Node 24, pnpm, PostgreSQL 16                       |

Detail dan catatan kompatibilitas ada di `docs/ARCHITECTURE.md` bagian 14.
