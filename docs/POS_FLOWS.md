# Alur Bisnis POS — Kasirium v2

Dokumen ini merinci alur operasional yang menjadi acuan implementasi service dan UI. Semua aturan di bawah ditegakkan di server.

---

## 1. Onboarding

1. User register (email, password) → akun belum aktif (`email_verified_at` null).
2. Sistem mengirim link verifikasi; user klik → `email_verified_at` terisi.
3. User login → membuat merchant (nama, timezone, alamat) dan outlet pertama (kode, nama).
4. Sistem membuat:
   - membership Owner (`r_member`) dengan role sistem `OWNER`;
   - subscription awal (Free/trial) + `t_subscription`;
   - kategori, pajak default, dan metode bayar default (`CASH`, `QRIS`, `BANK_TRANSFER`, `E_WALLET`, `DEBT`);
   - saldo stok 0 untuk produk yang nanti dibuat.
5. Owner dapat mengundang staf, menambah produk, dan mulai berjualan.

Validasi:

- Slug merchant unik; kode outlet unik per merchant.
- Merchant/outlet baru harus aktif dan tercakup plan.

---

## 2. Katalog & Inventori

### 2.1 Produk

- Owner/Manager/Staff dengan `catalog.write` dapat membuat produk.
- SKU dan barcode dicek unik per merchant; harga/HPP ≥ 0.
- Produk dengan `track_stock = true` memiliki baris `r_stock_balance` untuk setiap outlet aktif (dibuat saat produk dibuat atau saat outlet baru dibuat).
- Produk tidak pernah dihapus permanen bila sudah dipakai transaksi; gunakan `is_active = false` atau soft delete.

### 2.2 Penyesuaian Stok

1. User memilih produk + outlet + tipe `ADJUSTMENT_IN`/`ADJUSTMENT_OUT` + qty + alasan.
2. Service dalam transaksi DB:
   - kunci/muat `r_stock_balance`;
   - hitung saldo baru; tolak bila negatif;
   - update saldo;
   - insert `r_stock_movement` dengan qty bertanda dan `balance_after`;
   - tulis `r_activity` + `r_audit_log`.
3. Saldo tidak boleh berubah tanpa movement; movement append-only.

### 2.3 Penerimaan Pembelian (P1)

1. Buat purchase order (`t_purchase`) status `ORDERED`.
2. Terima barang (penuh/parsial): update `qty_received`, buat `r_stock_movement` tipe `PURCHASE_IN` per item, update saldo, set status `RECEIVED`/`PARTIAL`.
3. Retur pembelian membuat movement `PURCHASE_RETURN` dan menyesuaikan utang supplier bila ada.

### 2.4 Transfer Antar Outlet (P1)

1. Buat transfer draft (from outlet → to outlet) → status `IN_TRANSIT`; stok asal berkurang (`TRANSFER_OUT`).
2. Outlet tujuan konfirmasi terima → `TRANSFER_IN`; bila selisih, catat adjustment dengan alasan.

---

## 3. Shift

### 3.1 Buka Shift

Input: `outletId`, `openingCash`, catatan opsional.

Aturan:

- User harus punya permission `shift.open` dan akses outlet.
- Tidak boleh ada shift `OPEN` lain untuk `(outletId, cashierUserId)`.
- Outlet harus aktif dan merchant writable (billing).
- Dalam transaksi DB: insert `t_shift`, insert `r_cash_movement` tipe `OPENING`, tulis activity/audit.

### 3.2 Selama Shift

- Sale yang dibuat saat shift aktif otomatis memiliki `shift_id`.
- Setiap pembayaran tunai/refund tunai menambah `r_cash_movement` (`CASH_SALE`/`CASH_REFUND`).
- Kas keluar/masuk (P1) mencatat `CASH_OUT`/`CASH_IN` dengan alasan.

### 3.3 Tutup Shift

Input: `shiftId`, `actualCash`, catatan.

Perhitungan server:

```text
expected_cash = opening_cash
              + total CASH_SALE
              - total CASH_REFUND
              + total CASH_IN
              - total CASH_OUT
cash_difference = actual_cash - expected_cash
```

Konvensi implementasi: `r_cash_movement.amount` disimpan bertanda — `OPENING`, `CASH_SALE`, dan `CASH_IN` bernilai positif; `CASH_REFUND` dan `CASH_OUT` bernilai negatif. Dengan begitu `expected_cash` sama dengan jumlah seluruh `amount` pada shift tersebut.

Aturan:

- Hanya pemilik shift (kasir) atau Manager/Owner yang dapat menutup.
- Shift harus `OPEN`; setelah ditutup tidak dapat diubah.
- Simpan `expected_cash`, `actual_cash`, `cash_difference`, `closed_at`, catatan; tulis activity `SHIFT_CLOSED` + audit.

---

## 4. Checkout

### 4.1 Input

- `outletId`, `customerId?`, `items[]` (`productId`, `qty`, `notes?`), `discounts[]?` (adalah hak user, bukan harga), `taxId?`, `tenders[]` (`paymentMethodId`, `amount`, `tenderedAmount?`, `referenceNo?`), `notes?`, `idempotencyKey`.
- **Tidak ada** `price`/`total` dari client yang dipercaya; bila dikirim, diabaikan.

### 4.2 Langkah Server (satu transaksi DB)

1. **Otorisasi**: user adalah member aktif merchant/outlet dengan `sale.create`; merchant writable; outlet aktif.
2. **Shift**: bila `merchant.require_shift`, cari shift `OPEN` milik user di outlet; tolak bila tidak ada.
3. **Idempotency**: bila `idempotencyKey` sudah ada di sale outlet tersebut, kembalikan sale yang ada.
4. **Muat produk**: semua produk harus milik merchant, `is_active`, `is_sellable`; ambil harga, HPP, kategori, pajak, flag stok.
5. **Hitung baris**:
   - `line_subtotal = price × qty`
   - diskon item (bila ada) divalidasi terhadap permission/batas
   - `line_total = line_subtotal − diskon_item + pajak_item`
6. **Hitung sale**:
   - `subtotal = Σ line_subtotal`
   - `discount_total = Σ diskon_item + diskon_sale`
   - `dpp = subtotal − discount_total` (floor 0)
   - `tax_total = Σ pajak` (inklusif/eksklusif sesuai `m_tax`)
   - `total = dpp + tax_total` (untuk pajak inklusif, jangan double count; ikuti helper perhitungan)
7. **Validasi stok**: untuk produk `track_stock`, kunci baris `r_stock_balance` dan pastikan `qty_on_hand ≥ qty`; tolak `INSUFFICIENT_STOCK` dengan detail produk.
8. **Tender**:
   - Total tender harus ≥ total sale untuk status `PAID`; kekurangan hanya boleh via metode bertipe `CREDIT` (DEBT) dan wajib `customerId`.
   - Tunai: `tenderedAmount ≥ amount`; `change = tenderedAmount − amount`.
   - Non-tunai: `amount` tidak boleh melebihi sisa tagihan (v2: exact/partial); reference opsional.
   - Metode `CREDIT` menciptakan `t_debt` senilai porsi kredit; cek `credit_limit` customer bila > 0.
   - Status sale: `PAID` bila `paid >= total`; `PARTIAL` bila ada pembayaran tapi kurang dan sisanya piutang; `UNPAID` bila tidak ada pembayaran (khusus penjualan kredit penuh).
9. **Simpan**:
   - nomor struk `INV/{outlet.code}/{YYYYMMDD}/{seq}` (sequence per outlet per hari, aman dari race);
   - `t_sale`, `t_sale_item`, `t_sale_discount`, `t_sale_tax`, `t_payment[]`, `t_debt`, `r_stock_movement[]` tipe `SALE`, update `r_stock_balance`, update `t_shift`/`r_cash_movement` untuk tunai, `r_usage_event`, `r_activity`, `r_audit_log`.
10. **Commit** dan kembalikan DTO sale lengkap (item, payment, debt, struk, change).

### 4.3 Contoh Split Payment

Total Rp 100.000; tender CASH Rp 50.000 + QRIS Rp 50.000 → sale `PAID`, dua baris `t_payment`, tidak ada debt.
Total Rp 100.000; tender CASH Rp 40.000 + DEBT Rp 60.000 → sale `PARTIAL` (atau `PAID` dari sisi tender? gunakan status berdasarkan porsi belum dibayar: `PARTIAL`), `t_debt` remaining Rp 60.000, customer wajib.

### 4.4 Hold/Resume (P1)

- `t_sale` status `HOLD` dengan item tersimpan; tidak mengurangi stok sampai checkout final.
- Resume memuat ulang keranjang; hold kedaluwarsa dapat dibersihkan job.

---

## 5. Void & Refund

### 5.1 Void Sale

- Permission `sale.void`; alasan wajib.
- Sale `VOID` tidak boleh sudah direfund; bila ada debt, debt di-`VOID`.
- Stok dikembalikan via `r_stock_movement` tipe `SALE_VOID` untuk produk `track_stock`.
- Payment ditandai `VOIDED`; cash movement reversal bila tunai.
- Sale asli tetap ada dengan `voided_at`, `voided_by_user_id`, `void_reason`; omzet laporan mengecualikan sale `VOID`.

### 5.2 Refund Sebagian/Penuh

1. Manager/Owner dengan `sale.refund` memilih item + qty (≤ qty terjual − refunded_qty) dan metode pengembalian dana.
2. Service dalam transaksi:
   - buat `t_refund` + `t_refund_item`;
   - update `t_sale_item.refunded_qty`;
   - bila `restock`: `r_stock_movement` tipe `SALE_REFUND` + update saldo;
   - buat `t_payment` direction `REFUND`;
   - update status sale: `PARTIALLY_REFUNDED` atau `REFUNDED` bila seluruh qty sudah direfund;
   - catat activity/audit.
3. Refund tunai menambah `r_cash_movement` `CASH_REFUND` bila shift masih terbuka; bila shift sudah tutup, catat sebagai cash out pada shift aktif atau penyesuaian sesuai kebijakan.
4. Refund tidak menghapus sale/payment asli.

---

## 6. Hutang / Piutang

1. Sale dengan tender `CREDIT`/`DEBT` membuat `t_debt` (`original_amount`, `remaining_amount`, status `OPEN`, `due_date` opsional).
2. Pembayaran piutang:
   - input `debtId` atau `saleId`, `amount`, `paymentMethodId`, `referenceNo?`, `notes?`;
   - validasi amount ≤ `remaining_amount`; update `paid_amount`/`remaining_amount`; status `PARTIAL`/`PAID`;
   - buat `t_debt_payment` dan `t_payment`? (v2: `t_debt_payment` menjadi sumber kas; bila tunai buat `r_cash_movement` `CASH_IN` pada shift aktif);
   - catat activity `DEBT_PAID` + audit.
3. Aging report: bucket 0–30, 31–60, 61–90, >90 hari berdasarkan `due_date`/`created_at`.
4. Credit limit: bila `customer.credit_limit > 0`, total `remaining_amount` + porsi kredit baru tidak boleh melebihi limit.

---

## 7. Laporan

Sumber data: `t_sale`, `t_sale_item`, `t_payment`, `t_refund`, `r_stock_movement`, `t_debt`.

Definisi:

- **Omzet kotor** = Σ `subtotal` sale non-VOID pada periode.
- **Diskon** = Σ `discount_total`.
- **Pajak** = Σ `tax_total`.
- **Omzet bersih** = Σ `total` sale non-VOID − Σ `total` refund.
- **Jumlah transaksi** = count sale non-VOID (termasuk PARTIAL/UNPAID? tampilkan terpisah; default: non-VOID).
- **Metode bayar** = agregasi `t_payment` direction PAYMENT, dikurangi refund.
- **Laba kotor (P1)** = omzet bersih − Σ(`unit_cost` × qty terjual − qty refund).
- Timezone: rentang tanggal dikonversi memakai `merchant.timezone`/`outlet.timezone`.
- Semua laporan ter-scope merchant/outlet terotorisasi; export membutuhkan `report.export`.

---

## 8. Staf & Undangan

1. Manager/Owner mengundang email + role + outlet (opsional).
2. Sistem membuat `r_invitation` (token acak disimpan hash, expiry 7 hari) dan mengirim email.
3. Penerima login/register dengan email yang sama, lalu accept:
   - token valid, belum dipakai, belum kedaluwarsa;
   - email akun = email undangan;
   - buat `r_member` ACTIVE (atau update role bila sudah ada);
   - tandai invitation `ACCEPTED`, tulis activity/audit.
4. Perubahan role divalidasi terhadap role pemanggil; tidak dapat mengangkat ke OWNER atau mengubah OWNER kecuali OWNER.
5. Hapus member: cabut `r_member`, cabut semua `t_session` user untuk merchant tersebut, tulis activity/audit; Owner terakhir tidak dapat dihapus.

---

## 9. Billing (Ringkasan Alur)

1. Owner membuka halaman billing → melihat plan & entitlement saat ini.
2. Pilih plan berbayar → sistem membuat `t_billing_invoice` OPEN dan instruksi transfer.
3. Owner transfer + submit bukti → `t_billing_payment` PENDING.
4. Admin memverifikasi → payment PAID → invoice PAID → subscription ACTIVE dan periode diperpanjang.
5. Saat limit tercapai atau grace period habis, service menolak write dengan error yang jelas; UI menampilkan CTA upgrade.
6. Detail state dan adapter ada di `docs/BILLING.md`.

---

## 10. Activity & Audit yang Wajib

| Kejadian                       | Activity                | Audit                     |
| ------------------------------ | ----------------------- | ------------------------- |
| Sale dibuat                    | SALE_CREATED            | ya (before/after ringkas) |
| Sale void                      | SALE_VOIDED             | ya (alasan, actor)        |
| Refund                         | SALE_REFUNDED           | ya (item, nominal)        |
| Stok disesuaikan               | PRODUCT_STOCK_ADJUSTED  | ya (old/new, alasan)      |
| Produk dibuat/diubah           | PRODUCT_CREATED/UPDATED | ya (diff harga/HPP)       |
| Shift buka/tutup               | SHIFT_OPENED/CLOSED     | ya (kas, selisih)         |
| Debt dibuat/dibayar            | DEBT_CREATED/DEBT_PAID  | ya                        |
| Member invite/join/remove/role | MEMBER_*                | ya                        |
| Billing invoice/payment/plan   | SUBSCRIPTION_CHANGED    | ya                        |
| Perubahan settings             | SETTINGS_CHANGED        | ya                        |

Audit log hanya append; activity boleh ditampilkan di feed dashboard.
