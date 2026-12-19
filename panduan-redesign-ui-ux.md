# Panduan & Catatan Arsitektur Sistem untuk Redesign UI/UX — RuteKu

Dokumen ini merupakan **acuan wajib (preservation blueprint)** saat Anda merombak tampilan UI/UX sistem **RuteKu (Sistem Penjadwalan Kunjungan Lapangan Multi-Sektor)** ke desain yang baru. Tujuannya agar perubahan tampilan **100% aman**: tidak menghapus data di database, tidak merusak kontrak API/real-time, dan tidak menghilangkan satu pun fitur krusial yang sudah berjalan.

---

## 1. Aturan Emas Saat Mengubah UI/UX

### A. Area yang BOLEH Dirombak Total (Lapisan Presentasi)
- Struktur JSX / layout halaman di `frontend/src/pages/*` dan komponen UI di `frontend/src/components/*`.
- Seluruh stylesheet (`frontend/src/styles/*`, `*.css`, atau migrasi penuh ke Tailwind CSS v4 yang sudah terpasang di `frontend/src/index.css`).
- Palet warna, tipografi, ikon, ilustrasi, gaya kartu/tabel/modal/drawer, navigasi desktop & mobile, animasi, serta pola UX (mis. *Toast*, *Skeleton Loader*, *Mobile Card View*, tombol *1-tap status*).

### B. Area yang WAJIB Dijaga & DILARANG Dirusak (Lapisan Data, Logika & Kontrak)
1. **Database & Prisma (`backend/prisma/*`):**
   - **JANGAN** menjalankan `prisma migrate reset` atau menghapus tabel/kolom saat redesign UI — perubahan UI murni berada di folder `frontend/`.
   - Seluruh 8 tabel (`users`, `petugas_profil`, `kualifikasi`, `petugas_kualifikasi`, `jenis_layanan`, `klien`, `kunjungan`, `notifikasi`) harus tetap utuh.
2. **Backend API & Socket.io (`backend/src/**`, `backend/index.js`):**
   - Tidak perlu diubah untuk redesign UI, kecuali jika Anda menambah kebutuhan data baru.
3. **Lapisan Service & Helper Frontend (pertahankan kontrak fungsi & logika bisnisnya):**
   - `frontend/src/services/api.js` — Axios baseURL (`VITE_API_URL`), auto-attach `Authorization: Bearer`, dan auto-logout `401` ke `/login?expired=1`.
   - `frontend/src/services/kunjunganService.js` — CRUD kunjungan, update status, update checklist, cek tiket publik.
   - `frontend/src/services/masterDataService.js` — CRUD klien, petugas (+ `updateLokasiPetugasSaya`), jenis layanan, kualifikasi.
   - `frontend/src/services/notifikasiService.js` — notifikasi in-app, tandai dibaca, riwayat kronologis kunjungan.
   - `frontend/src/services/socket.js` — `createAuthSocket()` & `createPublicSocket()`.
   - `frontend/src/utils/prioritasHelper.js` — perhitungan pratinjau & kategori prioritas Model B (`0–100`), harus selalu 100% sinkron dengan `backend/src/utils/prioritasUtils.js`.
   - `frontend/src/utils/kunjunganHelper.js` — label status, `ALASAN_GAGAL_OPSI`, durasi rentang jam, filter kualifikasi petugas, deteksi bentrok jadwal lokal, gaya notifikasi.
   - `frontend/src/components/ProtectedRoute.jsx` — penjaga login & `allowedRoles`.
4. **Kunci Penyimpanan Sesi (`localStorage`):**
   - `localStorage.getItem('token')` — token JWT.
   - `localStorage.getItem('user')` — JSON objek `{ id, nama, email, role, noTelepon }`.

---

## 2. Peta Role, Hak Akses (RBAC), & Routing

Sistem melayani **3 persona pengguna**. Saat membuat layout/navigasi baru, pastikan batasan peran berikut tidak bocor:

| Role | Hak Akses Utama | Route yang Boleh Diakses |
|---|---|---|
| **Publik / Klien** (tanpa login) | Masuk Landing, cek progres tiket real-time via kode tiket (`TKT-XXXXXX`) | `/`, `/landing`, `/login`, `/cek-status` |
| **Petugas** (`role === 'petugas'`) | Lihat dashboard & tugas miliknya sendiri (terurut prioritas), update lokasi GPS sendiri, update status + alasan gagal, isi checklist layanan, lihat notifikasi & riwayat miliknya | `/dashboard`, `/kunjungan` *(terfilter otomatis milik sendiri)*, `/cek-status` |
| **Admin** (`role === 'admin'`) | Akses penuh: lihat semua kunjungan, buat/edit/reschedule/hapus kunjungan, kelola seluruh master data lintas sektor, export CSV, lihat semua log aktivitas & notifikasi gagal | Semua route termasuk `/kunjungan/baru`, `/klien`, `/jenis-layanan`, `/kualifikasi`, `/petugas` (`allowedRoles={['admin']}`) |

> **Wajib di `App.jsx`:** Jangan menghapus pembungkus `<ProtectedRoute>` dan prop `allowedRoles={['admin']}` pada 5 route khusus admin (`/kunjungan/baru`, `/klien`, `/jenis-layanan`, `/kualifikasi`, `/petugas`). Backend juga menegakkan RBAC dengan `403 Forbidden`.

---

## 3. Ringkasan Data & Kontrak API Backend

### A. Enum & Field Data Krusial (PostgreSQL / Prisma)
- `Role`: `admin` | `petugas` | `klien`
- `StatusKunjungan`: `menunggu` | `dijadwalkan` | `dalam_perjalanan` | `tiba` | `selesai` | `gagal`
- `TingkatUrgensi`: `rendah` | `sedang` | `tinggi`
- Field penting yang **wajib tetap terhubung ke UI baru**:
  - `JenisLayanan`: `namaLayanan`, `estimasiDurasi` (menit), `bobotWaktu` + `bobotLokasi` (total **harus `1.00`**), `kualifikasiId`, `templateChecklist` (`string[] | null`).
  - `Klien`: `nama`, `noTelepon`, `alamat`, `latitude`, `longitude`, `dataTambahan` (`Record<string, string> | null` — fleksibel lintas sektor).
  - `PetugasProfil`: `userId`, `areaKerja`, `latitude`, `longitude`, `kualifikasiList` (many-to-many).
  - `Kunjungan`: `kodeTiket` (unik), `klienId`, `petugasId` (nullable), `jenisLayananId`, `jadwalMulai`, `tingkatUrgensi`, `catatan`, `hasilChecklist` (`Array<{ label: string, selesai: boolean }>`), `skorPrioritas` (`0.00–100.00`), `status`, `alasanGagal`.
  - `Notifikasi`: `userId`, `kunjunganId` (`onDelete: Cascade`), `jenisNotifikasi`, `pesan`, `dibaca` (`boolean`), `createdAt`.

### B. Daftar Endpoint REST API (`/api`)

| Modul | Endpoint | Role | Catatan Kontrak Penting |
|---|---|---|---|
| **Auth** | `POST /auth/login` | Publik | Body: `{ email, password }` → `{ token, user }`. `401` berarti password salah (jangan auto-redirect). |
| **Auth** | `POST /auth/register` | Admin | Terproteksi admin. `409` jika email duplikat. |
| **Kunjungan** | `GET /kunjungan/tiket/:kodeTiket` | Publik | Tanpa token; mengembalikan kunjungan + relasi + detail prioritas. |
| **Kunjungan** | `GET /kunjungan` | Admin, Petugas | Otomatis hitung ulang skor kunjungan aktif, urutkan aktif di atas final (`skor DESC`), sertakan `kategoriPrioritas` & `detailPrioritas`. |
| **Kunjungan** | `GET /kunjungan/:id` | Admin, Petugas* | `*Petugas` hanya boleh akses kunjungan miliknya (`403` jika bukan). |
| **Kunjungan** | `GET /kunjungan/:id/riwayat` | Admin, Petugas* | Kronologi aktivitas terdeduplikasi dari tabel `notifikasi`. |
| **Kunjungan** | `POST /kunjungan` | Admin | Body: `{ klienId, jenisLayananId, petugasId?, jadwalMulai, tingkatUrgensi?, catatan? }`. Validasi kualifikasi (`400`) & bentrok jadwal (`409`). Otomatis inisialisasi `hasilChecklist` dari template layanan. |
| **Kunjungan** | `PUT /kunjungan/:id` | Admin | Edit/Reschedule/Re-assign petugas + hitung ulang skor prioritas. Validasi kualifikasi (`400`) & bentrok jadwal (`409`). |
| **Kunjungan** | `PATCH /kunjungan/:id/status` | Admin, Petugas* | Body: `{ status, alasanGagal? }`. **Wajib kirim `alasanGagal` jika `status === 'gagal'` (`400` jika kosong).** |
| **Kunjungan** | `PATCH /kunjungan/:id/checklist` | Admin, Petugas* | Body: `{ hasilChecklist: [{ label, selesai }] }`. |
| **Kunjungan** | `DELETE /kunjungan/:id` | Admin | Cascade menghapus notifikasi terkait secara aman. |
| **Notifikasi** | `GET /notifikasi?limit=20` | Admin, Petugas | Mengembalikan `{ unreadCount, items }` khusus user login. |
| **Notifikasi** | `PATCH /notifikasi/:id/baca` | Pemilik | Menandai 1 notifikasi dibaca (`403` jika milik user lain). |
| **Notifikasi** | `PATCH /notifikasi/baca-semua` | Admin, Petugas | Menandai seluruh notifikasi user login sudah dibaca. |
| **Klien** | `GET /klien`, `POST`, `PUT /:id`, `DELETE /:id` | GET: Login · Mutasi: Admin | Validasi pasangan `latitude`/`longitude` (harus keduanya isi atau keduanya kosong, `400`), mendukung `dataTambahan` JSON. |
| **Petugas** | `GET /petugas`, `POST`, `PUT /:id`, `DELETE /:id` | GET: Login · Mutasi: Admin | `POST` atomik: `{ nama, email, password, noTelepon, areaKerja, latitude, longitude, kualifikasiIds }` dalam 1 transaksi. `DELETE` menolak jika masih ada kunjungan aktif (`400`). |
| **Petugas** | `PATCH /petugas/me/lokasi` | Petugas | Body: `{ latitude, longitude }` (wajib keduanya valid) untuk update GPS lapangan. |
| **Layanan** | `GET /jenis-layanan`, `POST`, `PUT /:id`, `DELETE /:id` | GET: Login · Mutasi: Admin | Wajib `bobotWaktu + bobotLokasi === 1.00` (`400` jika tidak). Perubahan bobot otomatis menghitung ulang skor kunjungan aktif terkait. Mendukung `templateChecklist`. |
| **Kualifikasi** | `GET /kualifikasi`, `POST`, `PUT /:id`, `DELETE /:id` | GET: Login · Mutasi: Admin | Master spesialisasi bebas lintas sektor. |

### C. Kontrak Real-Time `Socket.io`
- **Autentikasi socket:** Kirim `{ auth: { token } }` (`createAuthSocket()`) → otomatis bergabung ke room `user:<id>` dan `role:<role>`.
- **Room tiket publik:** Pada `/cek-status`, gunakan `createPublicSocket()`, emit `tiket:join` dengan `kodeTiket` saat hasil tampil, dan `tiket:leave` saat unmount/reset.
- **Event yang didengarkan frontend:**
  - `kunjungan:updated` → segarkan daftar kunjungan, dashboard, drawer aktif, & riwayat.
  - `notifikasi:baru` → segarkan badge angka & daftar lonceng notifikasi serta panel aktivitas dashboard.
  - `tiket:updated` → segarkan detail tiket di `/cek-status` tanpa reload halaman.

---

## 4. Fitur Krusial per Layar (Checklist Anti-Regresi Redesign)

Saat membangun komponen tampilan baru, pastikan **setiap poin berikut tetap berfungsi**:

### 1. Mesin & Tampilan Prioritas — Model B (Sangat Krusial)
- **Rumus baku (Skala `0.00 – 100.00`):**
  - **80% Otomatis** sesuai bobot layanan (`bobotWaktu + bobotLokasi = 1.00`):
    - Sub-skor Waktu (half-life 6 jam, jadwal lewat/terlambat = `100`).
    - Sub-skor Lokasi Haversine (radius acuan 5 km, dari kunjungan aktif sebelumnya di hari yang sama atau posisi petugas; fallback **netral `50`** bila koordinat belum lengkap).
  - **20% Tingkat Urgensi Kasus:** `rendah = 25`, `sedang = 60`, `tinggi = 100`.
- **Ambang kategori tunggal:** `Tinggi` (≥ 70), `Sedang` (40–69.99), `Rendah` (< 40).
- **Larangan keras di UI baru:**
  - Jangan pernah hardcode badge `"Prioritas Tinggi"`.
  - Jangan pernah memakai fallback `skor || 75` atau `skor || 50` (karena nilai `0` dianggap falsy di JavaScript). Selalu pakai `getPrioritasInfo(kunjungan)`.
- **Elemen wajib tampil:**
  - Badge `Kategori · Skor` pada tabel/kartu kunjungan.
  - **Pratinjau Estimasi Skor Otomatis** secara live di form Buat & Edit Kunjungan.
  - **Kartu Rincian Skor Prioritas** (sub-skor Waktu, Lokasi/Jarak km & sumbernya, Urgensi, serta status `Hitung Otomatis` vs `Skor Historis`) pada Detail Kunjungan.

### 2. Header / Navigasi Global (`Navbar`)
- Penyesuaian menu berdasarkan `user.role` (Admin melihat Master Data & Kelola Klien; Petugas tidak).
- Tombol **Pencarian** cepat menuju input pencarian di `/kunjungan`.
- **Lonceng Notifikasi Real-Time:** tampilkan `unreadCount`, daftar item dengan indikator belum dibaca, tombol **"Tandai semua dibaca"**, dan klik item menandai dibaca lalu langsung membuka detail kunjungan (`navigate('/kunjungan', { state: { openKunjunganId, notifId } })`).
- Tautan ke Portal Klien (`/cek-status`) dan tombol **Logout** (hapus `token` & `user` dari `localStorage`).

### 3. Halaman Landing (`/`) & Login (`/login`)
- Dua jalur masuk jelas: **Cek Status Kunjungan** (klien tanpa login) dan **Login Admin & Petugas**.
- Form login menampilkan pesan ramah bila URL memiliki `?expired=1`, menangani error server, dan menyediakan toggle tampil/sembunyikan password.

### 4. Halaman Portal Klien (`/cek-status`)
- Input `kodeTiket` (auto-uppercase) tanpa login.
- Tampilan 3 state jelas: **Form Pencarian**, **Tiket Tidak Ditemukan**, dan **Hasil Status**.
- Indikator **`● Live`** saat Socket.io terhubung dan auto-refresh saat `tiket:updated` masuk.
- **Wajib menangani seluruh 6 status**, termasuk **`gagal`** (banner merah + tampilkan `alasanGagal` secara jelas, jangan pernah tampil hijau!).
- Waktu jadwal asli menggunakan `jadwalMulai` + `jenisLayanan.estimasiDurasi`.
- Tombol hubungi petugas hanya aktif bila `petugas.user.noTelepon` tersedia (jangan pakai nomor dummy).

### 5. Halaman Dashboard (`/dashboard`)
- **Mode Admin:**
  - 4 kartu metrik **100% dari data aktual** (tanpa angka fallback dummy!): Menunggu/Dijadwalkan, Dalam Perjalanan/Tiba, Selesai (total + hari ini), dan Prioritas Tinggi (kunjungan aktif dengan skor ≥ 70).
  - Menu cepat ke 5 modul utama.
  - Ringkasan kunjungan aktif prioritas teratas + panel **Aktivitas Terbaru** nyata dari `GET /api/notifikasi` (bisa diklik langsung ke detail kunjungan).
- **Mode Petugas:**
  - Tombol **Perbarui Lokasi GPS** (`PATCH /api/petugas/me/lokasi`) yang langsung menyegarkan skor jarak.
  - Kartu **Kunjungan Prioritas Berikutnya** (jam berdasarkan `estimasiDurasi`, alamat asli, badge prioritas dinamis, tombol hubungi klien, dan aksi update status).
  - Daftar **Tugas Saya** dengan modal update status yang mewajibkan `alasanGagal` terstruktur saat memilih `gagal`.
- Terhubung `Socket.io` (`kunjungan:updated` & `notifikasi:baru`).

### 6. Halaman Daftar Kunjungan (`/kunjungan`)
- Pencarian teks (kode tiket, klien, petugas) + filter Status, Petugas (admin), Prioritas (`Tinggi`/`Sedang`/`Rendah`), Jenis Layanan + tombol Reset.
- Tombol **Export CSV** (UTF-8 BOM, mengekspor hasil sesuai filter aktif, khusus `admin`) dan tombol **Buat Kunjungan** (khusus `admin`).
- **Form Buat & Edit/Reschedule Kunjungan (khusus `admin`):**
  - Dropdown petugas **otomatis disaring sesuai kualifikasi** jenis layanan (`filterPetugasSesuaiLayanan`) dan auto-reset bila layanan diganti.
  - **Peringatan bentrok jadwal real-time** (`deteksiBentrokLokal`) yang menonaktifkan tombol Simpan saat bentrok + menampilkan pesan error `409 Conflict` dari backend.
  - Input `tingkatUrgensi` (`rendah` / `sedang` / `tinggi`), `catatan`, dan pratinjau skor prioritas live.
- **Panel Detail Kunjungan (Drawer/Modal):**
  - Info jadwal & durasi asli, alert `alasanGagal` (bila gagal), `catatan` asli, **Data Tambahan Klien (`dataTambahan`)**, **Checklist Layanan interaktif** + tombol Simpan Checklist (`PATCH /kunjungan/:id/checklist`), **Rincian Skor Prioritas**, dan **Riwayat Aktivitas kronologis** (`GET /kunjungan/:id/riwayat`).
  - Aksi Update Status (dengan input `alasanGagal` terstruktur saat `gagal`), plus **Edit / Reschedule** dan **Hapus Kunjungan** khusus `admin`.
- Terhubung `Socket.io` (`kunjungan:updated`) dan mendukung buka detail otomatis dari klik notifikasi (`openKunjunganId`).

### 7. Halaman Master Data (Khusus `admin`)
- **Kelola Jenis Layanan (`/jenis-layanan`):**
  - Auto-seimbangkan `bobotWaktu` dan `bobotLokasi` agar total **selalu `1.00`** + validasi sebelum submit.
  - Editor **Template Checklist** dinamis (tambah/hapus item per jenis layanan).
- **Kelola Klien (`/klien`):**
  - Input `latitude` & `longitude` (validasi pasangan) + tombol **Ambil Lokasi GPS** + link koordinat ke Google Maps.
  - Editor **Data Tambahan Lintas Sektor** (key–value dinamis).
- **Kelola Petugas (`/petugas`):**
  - Tambah petugas **atomik 1 request** (`createPetugasProfil` dengan `nama`, `email`, `password`, `noTelepon`, `areaKerja`, `latitude`, `longitude`, `kualifikasiIds`).
  - Edit nama, telepon, area kerja, koordinat GPS, dan multi-checkbox kualifikasi.
- **Kelola Kualifikasi (`/kualifikasi`):**
  - CRUD nama spesialisasi lintas sektor.

---

## 5. Catatan Perbaikan UI/UX yang Sebaiknya Langsung Diterapkan di Desain Baru

Berdasarkan audit UI/UX sebelumnya, hindari kesalahan lama dan masukkan perbaikan ini ke tampilan baru:
1. **Isolasi Styling:** Hindari aturan CSS global yang bocor antar halaman (seperti kasus `.sambang-brand-name { color: #ffffff; }` di `Login.css` yang membuat logo Navbar putih-di-atas-putih). Gunakan satu sistem styling konsisten (mis. Tailwind CSS v4 penuh atau CSS Modules) dan hapus inline styles berulang.
2. **Identitas Multi-Sektor:** Sesuaikan logo & tagline agar merepresentasikan platform **Penjadwalan Kunjungan Lapangan Multi-Sektor** (kesehatan, teknik/utilitas, survei, servis) secara netral dan profesional.
3. **Navigasi Mobile Lengkap untuk Admin:** Sediakan menu drawer/hamburger di mobile (`<= 768px`) agar Admin tetap dapat membuka Master Data (`Jenis Layanan`, `Kualifikasi`, `Petugas`).
4. **Aksesibilitas (WCAG 2.1 AA):**
   - Ukuran font input minimal `16px` (mencegah auto-zoom iOS), teks body minimal `14px`, kontras teks sekunder minimal `4.5:1`.
   - Semua dropdown mendukung *click-outside*, semua modal/drawer mendukung tombol `Esc` + `role="dialog"` + `:focus-visible`, dan seluruh `<label>` terhubung ke input via `htmlFor`/`id`.
   - Target sentuh tombol aksi di tabel/mobile minimal `40–44px`.
5. **Ergonomi Petugas Lapangan & Feedback Modern:**
   - Ubah tabel panjang menjadi **Card List** pada layar mobile (`<= 768px`).
   - Tambahkan tombol **aksi cepat 1-tap** untuk progres status berurutan (`Mulai OTW` → `Tiba di Lokasi` → `Selesaikan`) dan tombol langsung **Buka Rute di Google Maps** bila koordinat klien tersedia.
   - Ganti `window.alert()` / `window.confirm()` dengan **Toast Notification** dan **Modal Konfirmasi Kustom**, serta pakai **Skeleton Loader** saat data dimuat.
   - Pindahkan form panjang di halaman Master Data ke dalam **Modal / Collapsible Panel** + tambahkan fitur **Pencarian** agar tabel langsung terlihat.

---

## 6. Checklist Verifikasi Wajib Setelah Redesign Selesai

Sebelum menganggap tampilan baru selesai, pastikan seluruh uji berikut lulus:
- [ ] `npm run lint` di `frontend/` menghasilkan **0 error, 0 warning**.
- [ ] `npm run build` di `frontend/` lulus tanpa error.
- [ ] Uji login ke-3 akun di `akun-testing.md` (`admin`, `petugas` Perawat, `petugas` Teknisi):
  - Petugas tidak bisa mengakses `/klien`, `/jenis-layanan`, `/kualifikasi`, `/petugas`, `/kunjungan/baru`.
  - Token tidak valid/kadaluarsa otomatis logout ke `/login?expired=1`.
- [ ] Uji **Prioritas Model B**: buat/edit kunjungan → pratinjau skor, skor tersimpan `0–100`, filter `Tinggi/Sedang/Rendah`, dan rincian sub-skor di detail cocok semua; ubah bobot di `Jenis Layanan` tetap terkunci total `1.00`.
- [ ] Uji **Kualifikasi & Bentrok Jadwal**: memilih layanan PLN hanya menampilkan petugas berkualifikasi PLN; menjadwalkan petugas di jam bertumpuk memunculkan peringatan & ditolak (`409`).
- [ ] Uji **Status Gagal & Checklist**: ubah status ke `gagal` mewajibkan `alasanGagal` dan tampil merah di `/cek-status`; centang & simpan checklist tersimpan permanen.
- [ ] Uji **Koordinat & Data Tambahan**: simpan klien dengan GPS + `dataTambahan` → muncul di tabel & detail kunjungan; tombol update GPS petugas berjalan.
- [ ] Uji **Real-Time Socket.io (2 tab)**: ubah status di tab Petugas → tab `/cek-status` (indikator `Live`), Dashboard Admin, dan badge Lonceng Notifikasi langsung terbarui tanpa refresh.
- [ ] Uji **Export CSV** mengunduh file `.csv` sesuai filter aktif dan terbaca rapi di Excel.
- [ ] Uji responsif mobile (`375px–768px`): seluruh menu admin/petugas bisa diakses, tidak ada elemen terpotong atau teks putih-di-atas-putih.
