# Midtrans QRIS di POS — Spesifikasi Implementasi

## Tujuan

Memungkinkan merchant menerima pembayaran QRIS pelanggan langsung dari layar kasir menggunakan akun Midtrans milik merchant sendiri (bukan akun platform).

## Skema Database

- `m_payment_gateway_config` (`MerchantPaymentGateway`):
  - `merchant_id`, `provider` (default `MIDTRANS`), `is_production`, `server_key_encrypted`, `is_active`, timestamps.
  - Unik `(merchant_id, provider)`.
- `t_payment` (`Payment`) tambahan kolom:
  - `provider`, `provider_order_id`, `provider_payment_id`, `qr_url`, `expires_at`, `gateway_payload`.
  - Unik `(provider, provider_order_id)`.
- `t_payment_webhook_event` (`PaymentWebhookEvent`): idempotensi event webhook POS (`provider`, `provider_event_id` unik).
- Enum `SaleStatus` tambahan: `PENDING_PAYMENT`.

## Alur

1. **Konfigurasi** (Owner, `/dashboard/settings`): simpan Server Key + environment (terenkripsi AES-256-GCM), aktif/nonaktif, test koneksi.
2. **Buat QRIS** (`sales.createMidtransQris`):
   - Validasi seperti checkout: shift, limit, stok, diskon, pelanggan.
   - Buat sale `PENDING_PAYMENT` + item/pajak/diskon, kurangi stok (`SALE`), buat `Payment` PENDING (`provider = MIDTRANS`, `provider_order_id = POS-{saleId}`).
   - Panggil Core API `POST /v2/charge` (`payment_type: qris`, expiry 15 menit).
   - Simpan `provider_payment_id`, `qr_url`, `expires_at`, payload.
   - Jika charge gagal: sale di-void + stok dikembalikan.
3. **Tampilan QR**: modal di POS menampilkan QR + waktu kedaluwarsa; polling `sales.paymentStatus` setiap 2,5 detik (fallback sinkronisasi Core API status) + webhook.
4. **Webhook** `POST /api/webhooks/pos/midtrans`:
   - Cari payment lewat `provider_order_id`; verifikasi signature SHA-512 memakai server key merchant terenkripsi.
   - `settlement/capture`: payment `COMPLETED`, sale `PAID`, usage event, activity/audit, notifikasi.
   - `deny/cancel/failure/expire`: sale `VOID`, stok kembali (`SALE_VOID`), payment `FAILED`.
   - Idempotensi via `t_payment_webhook_event`.
5. **Pembatalan/Expiry**:
   - `sales.cancelPendingPayment` (kasir) → sale `VOID`, payment `VOIDED`, stok kembali.
   - Expiry lazy saat `sales.paymentStatus` atau event Midtrans → sale `VOID`, stok kembali.
6. **Laporan & Limit**: `PENDING_PAYMENT` dikecualikan dari omzet/transaksi laporan, limit penjualan bulanan, dan export; tidak mencatat usage sampai lunas.

## Endpoint

- `paymentGateway.status` (semua member), `getConfig` / `saveConfig` / `testConnection` (owner/`merchant.manage`).
- `sales.createMidtransQris`, `sales.paymentStatus`, `sales.cancelPendingPayment`.
- `POST /api/webhooks/pos/midtrans`.

## Keamanan

- Server key dienkripsi di DB dan tidak pernah dikembalikan ke client (hanya masked 4 digit).
- Signature webhook diverifikasi timing-safe; nominal harus ≥ total sale.
- Hanya kasir/member berizin `sale.create` di outlet terkait yang dapat membuat/membatalkan pembayaran.
- Endpoint webhook rate-limited/terbuka tanpa session, autentikasi hanya signature.

## Batasan v1

- QRIS Midtrans hanya untuk **pembayaran penuh** (satu QR = total sale); split payment tetap memakai alur manual.
- Belum ada refund otomatis ke Midtrans (refund/void dilakukan lokal + stok).
- Belum ada retry otomatis pembuatan QR; kasir membuat transaksi baru.
