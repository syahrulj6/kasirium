# Midtrans Setup Guide

Dokumen ini menjelaskan dua pemakaian Midtrans di Kasirium:

1. **Billing langganan merchant** (platform) — env `MIDTRANS_SERVER_KEY` / `MIDTRANS_CLIENT_KEY`.
2. **Pembayaran pelanggan di POS** (per merchant) — Server Key masing-masing merchant disimpan terenkripsi di menu Pengaturan.

## 1. Akun & Sandbox

1. Daftar/login di https://dashboard.midtrans.com
2. Pilih environment **Sandbox**.
3. Buka **Settings → Access Keys** untuk melihat **Server Key** (`SB-Mid-server-...`) dan **Client Key** (`SB-Mid-client-...`).

## 2. Billing langganan merchant (opsional)

Isi `.env`:

```env
MIDTRANS_SERVER_KEY="SB-Mid-server-xxxxxxxx"
MIDTRANS_CLIENT_KEY="SB-Mid-client-xxxxxxxx"
MIDTRANS_IS_PRODUCTION="false"
```

- Server key untuk billing sebaiknya diberi izin **Snap Checkout Read + Write**.
- Notification URL di dashboard Midtrans global/platform:

```text
https://<domain-atau-tunnel>/api/webhooks/billing/midtrans
```

- Untuk dev lokal: jalankan `cloudflared tunnel --url http://localhost:4000` (atau `ngrok http 4000`) lalu daftarkan URL tunnel.

## 3. Pembayaran QRIS di POS (per merchant)

1. Login sebagai **Owner**, buka `/dashboard/settings` → kartu **Payment Gateway (Midtrans QRIS)**.
2. Isi **Server Key** merchant (disarankan yang memiliki izin **Core API Write + Read**), pilih environment Sandbox/Production, centang **Aktifkan**, klik Simpan lalu **Test Koneksi**.
3. Di dashboard Midtrans merchant:
   - Aktifkan channel **QRIS**.
   - Set Notification URL ke:
     ```text
     https://<domain-atau-tunnel>/api/webhooks/pos/midtrans
     ```
4. Server key disimpan terenkripsi AES-256-GCM (key dari `GATEWAY_ENCRYPTION_KEY` atau fallback `BETTER_AUTH_SECRET`). Jangan ganti secret tersebut setelah menyimpan konfigurasi tanpa menyimpan ulang server key.

### Alur pembayaran POS

- Kasir memilih metode **QRIS** (opsional toggle “Gunakan Midtrans QRIS (online)”).
- Sistem membuat sale berstatus `PENDING_PAYMENT`, mengurangi stok, membuat `Payment` PENDING, lalu memanggil Core API `/v2/charge` (`payment_type: qris`).
- Modal QR ditampilkan; aplikasi melakukan polling status ke Midtrans Core API dan menerima webhook.
- Saat lunas: sale `PAID`, payment `COMPLETED`, struk tampil.
- Jika gagal/kedaluwarsa/dibatalkan: sale `VOID`, stok dikembalikan, payment `FAILED`/`VOIDED`.
- Sale `PENDING_PAYMENT` dikecualikan dari laporan omzet dan limit transaksi bulanan sampai lunas.

## 4. Troubleshooting

| Gejala                                   | Penyebab / Solusi                                                                                                                                                                      |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Midtrans gagal membuat transaksi (400)` | Lihat pesan error yang ditampilkan (mis. `order_id` hanya boleh alfanumerik dan `- _ ~ .`). Invoice Kasirium memakai format `INV-BILL-YYYYMM-0001`.                                    |
| 401 / Server key tidak valid             | Pastikan key environment cocok (`SB-Mid-...` untuk Sandbox, `MIDTRANS_IS_PRODUCTION="false"`).                                                                                         |
| Invoice tetap “Menunggu”/“Terbuka”       | Webhook belum masuk. Cek Notification URL + tunnel aktif, atau gunakan tombol **Cek Status** (butuh izin Core API Read). Pembayaran pending juga bisa dibatalkan dari halaman billing. |
| QRIS POS tidak muncul                    | Pastikan konfigurasi merchant aktif, channel QRIS aktif di dashboard Midtrans, dan server key punya izin Core API.                                                                     |
| Webhook POS 400                          | Signature tidak cocok: pastikan Notification URL mengarah ke server key merchant yang sama dengan yang disimpan di Pengaturan.                                                         |

## 5. Uji Sandbox

- Simulator: https://simulator.sandbox.midtrans.com/
- Kartu uji: `4811 1111 1111 1114`, CVV `123`, OTP `112233`.
- Untuk POS, buka `/pos/[outletId]`, tambah produk, pilih QRIS, klik **Bayar QRIS**, lalu selesaikan di simulator. Tanpa tunnel, status tetap dapat tersinkron lewat polling Core API; untuk produksi webhook wajib publik.
