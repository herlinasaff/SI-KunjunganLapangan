# Daftar Akun Testing Lokal — RuteKu

> **Catatan:** File ini hanya untuk keperluan pengembangan dan pengujian lokal. Jangan gunakan password ini di lingkungan produksi dan sebaiknya tidak di-commit ke repositori publik.

## Akun Pengguna

| Role | Nama | Email | Password | No. Telepon | Kualifikasi & Area |
|---|---|---|---|---|---|
| `admin` | Admin RuteKu | `admin@ruteku.id` | `admin123` | `081100000001` | Akses penuh (jadwal, master data, klien, petugas) |
| `petugas` | Siti Aminah | `perawat@ruteku.id` | `petugas123` | `081200000002` | **Perawat** · Purwokerto Utara (`-7.4034, 109.2402`) |
| `petugas` | Andi Pratama | `teknisi@ruteku.id` | `petugas123` | `081200000003` | **Teknisi AC, PLN** · Purwokerto Selatan (`-7.4312, 109.2465`) |

## Akses Cepat Lokal

- **Frontend:** http://localhost:5173/
- **Login Admin & Petugas:** http://localhost:5173/login
- **Cek Status Klien (tanpa login):** http://localhost:5173/cek-status
- **Backend API:** http://localhost:3000/api

## Contoh Kode Tiket untuk Uji Portal Klien

- `TKT-35C8FN` (Dalam Perjalanan)
- `TKT-35C9RX` (Menunggu)
- `TKT-ZA9XK7` (Selesai)
