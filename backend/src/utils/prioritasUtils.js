// ============================================================================
// Utilitas Penentuan Skor Prioritas Kunjungan Lapangan — Model B (Hybrid SAW)
// Skala baku: 0.00 - 100.00
// Komposisi: 80% Otomatis (Waktu + Lokasi sesuai bobot jenis layanan)
//          + 20% Tingkat Urgensi Kasus (rendah=25, sedang=60, tinggi=100)
// ============================================================================

const KONSTANTA_WAKTU_JAM = 6 // Half-life setengah hari kerja (6 jam -> sub-skor 50)
const KONSTANTA_JARAK_KM = 5 // Radius referensi dalam kota (5 km -> sub-skor 50)
const SKOR_LOKASI_NETRAL = 50 // Fallback netral (setara radius rata-rata 5 km) saat koordinat belum lengkap
const BOBOT_OTOMATIS = 0.8
const BOBOT_URGENSI = 0.2

const SKOR_URGENSI_MAP = {
  rendah: 25,
  sedang: 60,
  tinggi: 100
}

const BATAS_KATEGORI = {
  TINGGI: 70,
  SEDANG: 40
}

const STATUS_AKTIF = ['menunggu', 'dijadwalkan', 'dalam_perjalanan', 'tiba']
const STATUS_FINAL = ['selesai', 'gagal']

const isValidKoordinat = (nilai) => {
  if (nilai === null || nilai === undefined || nilai === '') return false
  const angka = Number(nilai)
  return Number.isFinite(angka)
}

// Validasi pasangan koordinat GPS (boleh kosong keduanya, atau keduanya valid dalam rentang bumi)
const validasiKoordinat = (latitude, longitude, wajib = false) => {
  const latKosong = latitude === null || latitude === undefined || latitude === ''
  const lonKosong = longitude === null || longitude === undefined || longitude === ''

  if (latKosong && lonKosong) {
    if (wajib) {
      return { valid: false, pesan: 'Latitude dan longitude wajib diisi.' }
    }
    return { valid: true, latitude: null, longitude: null }
  }

  if (latKosong !== lonKosong) {
    return {
      valid: false,
      pesan: 'Latitude dan longitude harus diisi bersamaan (atau kosongkan keduanya).'
    }
  }

  const lat = Number(latitude)
  const lon = Number(longitude)
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    return {
      valid: false,
      pesan: 'Koordinat tidak valid. Latitude harus antara -90 s.d. 90 dan longitude antara -180 s.d. 180.'
    }
  }

  return {
    valid: true,
    latitude: Number(lat.toFixed(7)),
    longitude: Number(lon.toFixed(7))
  }
}

const isStatusAktif = (status) => STATUS_AKTIF.includes(status)

// Menghitung jarak antara dua titik koordinat (dalam kilometer) dengan rumus Haversine
const hitungJarakKm = (lat1, lon1, lat2, lon2) => {
  const toRadian = (derajat) => (derajat * Math.PI) / 180
  const R = 6371 // radius bumi dalam km

  const nLat1 = Number(lat1)
  const nLon1 = Number(lon1)
  const nLat2 = Number(lat2)
  const nLon2 = Number(lon2)

  const dLat = toRadian(nLat2 - nLat1)
  const dLon = toRadian(nLon2 - nLon1)

  const aMentah =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadian(nLat1)) *
      Math.cos(toRadian(nLat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2)

  // Pengaman floating-point agar tidak menghasilkan NaN pada titik identik/antipodal
  const a = Math.min(1, Math.max(0, aMentah))
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))

  return R * c
}

// Validasi bobot waktu dan lokasi pada JenisLayanan agar selalu konsisten (total = 1.00)
const validasiBobotLayanan = (bobotWaktu, bobotLokasi) => {
  const bw = Number(bobotWaktu)
  const bl = Number(bobotLokasi)

  if (!Number.isFinite(bw) || !Number.isFinite(bl)) {
    return {
      valid: false,
      pesan: 'Bobot waktu dan bobot lokasi harus berupa angka yang valid.'
    }
  }

  if (bw < 0 || bw > 1 || bl < 0 || bl > 1) {
    return {
      valid: false,
      pesan: 'Bobot waktu dan bobot lokasi masing-masing harus berada di antara 0.00 dan 1.00.'
    }
  }

  if (Math.abs(bw + bl - 1) > 0.001) {
    return {
      valid: false,
      pesan: `Total bobot waktu (${bw.toFixed(2)}) + bobot lokasi (${bl.toFixed(2)}) harus sama dengan 1.00.`
    }
  }

  return {
    valid: true,
    bobotWaktu: Number(bw.toFixed(2)),
    bobotLokasi: Number(bl.toFixed(2))
  }
}

// Normalisasi nilai tingkat urgensi ke enum database ('rendah' | 'sedang' | 'tinggi')
// Mengembalikan null jika nilai yang dikirim tidak dikenali
const normalisasiTingkatUrgensi = (nilai) => {
  if (nilai === undefined || nilai === null || nilai === '') {
    return 'sedang'
  }
  const teks = String(nilai).trim().toLowerCase()
  if (Object.prototype.hasOwnProperty.call(SKOR_URGENSI_MAP, teks)) {
    return teks
  }
  return null
}

// Single source of truth kategori prioritas pada skala 0 - 100
const tentukanKategoriPrioritas = (skor) => {
  if (skor === null || skor === undefined || skor === '') return null
  const nilai = Number(skor)
  if (!Number.isFinite(nilai)) return null

  if (nilai >= BATAS_KATEGORI.TINGGI) return 'Tinggi'
  if (nilai >= BATAS_KATEGORI.SEDANG) return 'Sedang'
  return 'Rendah'
}

// Memilih titik acuan lokasi: kunjungan aktif sebelumnya milik petugas di hari yang sama,
// atau fallback ke lokasi terakhir pada profil petugas.
const pilihTitikReferensiLokasi = (kunjungan, daftarKunjungan = []) => {
  if (!kunjungan || !kunjungan.petugasId) {
    return {
      latReferensi: null,
      lonReferensi: null,
      sumberLokasi: null,
      kunjunganReferensiKode: null
    }
  }

  const targetWaktu = new Date(kunjungan.jadwalMulai)
  const targetHari = `${targetWaktu.getFullYear()}-${targetWaktu.getMonth()}-${targetWaktu.getDate()}`

  let kunjunganSebelumnya = null
  for (const item of daftarKunjungan) {
    if (!item || item.id === kunjungan.id) continue
    if (item.petugasId !== kunjungan.petugasId) continue
    if (!isStatusAktif(item.status)) continue
    if (!item.klien || !isValidKoordinat(item.klien.latitude) || !isValidKoordinat(item.klien.longitude)) {
      continue
    }

    const waktuItem = new Date(item.jadwalMulai)
    const hariItem = `${waktuItem.getFullYear()}-${waktuItem.getMonth()}-${waktuItem.getDate()}`
    if (hariItem !== targetHari) continue
    if (waktuItem >= targetWaktu) continue

    if (!kunjunganSebelumnya || waktuItem > new Date(kunjunganSebelumnya.jadwalMulai)) {
      kunjunganSebelumnya = item
    }
  }

  if (kunjunganSebelumnya) {
    return {
      latReferensi: Number(kunjunganSebelumnya.klien.latitude),
      lonReferensi: Number(kunjunganSebelumnya.klien.longitude),
      sumberLokasi: 'kunjungan_sebelumnya',
      kunjunganReferensiKode: kunjunganSebelumnya.kodeTiket || null
    }
  }

  if (
    kunjungan.petugas &&
    isValidKoordinat(kunjungan.petugas.latitude) &&
    isValidKoordinat(kunjungan.petugas.longitude)
  ) {
    return {
      latReferensi: Number(kunjungan.petugas.latitude),
      lonReferensi: Number(kunjungan.petugas.longitude),
      sumberLokasi: 'petugas',
      kunjunganReferensiKode: null
    }
  }

  return {
    latReferensi: null,
    lonReferensi: null,
    sumberLokasi: null,
    kunjunganReferensiKode: null
  }
}

// Menghitung skor prioritas lengkap beserta rincian sub-skor (skala 0 - 100)
const hitungDetailPrioritas = ({
  jadwalMulai,
  bobotWaktu = 0.5,
  bobotLokasi = 0.5,
  tingkatUrgensi = 'sedang',
  latKlien = null,
  lonKlien = null,
  latReferensi = null,
  lonReferensi = null,
  latPetugas = null,
  lonPetugas = null,
  sumberLokasi = null,
  kunjunganReferensiKode = null,
  waktuAcuan = new Date()
}) => {
  // Normalisasi defensif bobot agar selalu berjumlah 1.00
  const bw = Number(bobotWaktu)
  const bl = Number(bobotLokasi)
  const totalBobot = (Number.isFinite(bw) ? Math.max(bw, 0) : 0) + (Number.isFinite(bl) ? Math.max(bl, 0) : 0)
  const wWaktu = totalBobot > 0 ? Math.max(bw, 0) / totalBobot : 0.5
  const wLokasi = totalBobot > 0 ? Math.max(bl, 0) / totalBobot : 0.5

  // 1. Sub-Skor Waktu (0 - 100) dengan half-life 6 jam
  const acuan = waktuAcuan instanceof Date ? waktuAcuan : new Date(waktuAcuan)
  const selisihJam = (new Date(jadwalMulai) - acuan) / (1000 * 60 * 60)
  const terlambat = selisihJam < 0
  const selisihJamAman = Math.max(selisihJam, 0)
  const skorWaktu = 100 / (1 + selisihJamAman / KONSTANTA_WAKTU_JAM)

  // 2. Sub-Skor Lokasi (0 - 100) dengan radius referensi 5 km
  const refLat = isValidKoordinat(latReferensi) ? latReferensi : latPetugas
  const refLon = isValidKoordinat(lonReferensi) ? lonReferensi : lonPetugas

  let jarakKm = null
  let skorLokasi = null
  let lokasiTersedia = false

  if (isValidKoordinat(latKlien) && isValidKoordinat(lonKlien) && isValidKoordinat(refLat) && isValidKoordinat(refLon)) {
    jarakKm = hitungJarakKm(latKlien, lonKlien, refLat, refLon)
    skorLokasi = 100 / (1 + jarakKm / KONSTANTA_JARAK_KM)
    lokasiTersedia = true
  }

  // 3. Komponen Otomatis:
  // Jika koordinat belum lengkap, pakai SKOR_LOKASI_NETRAL (50, setara radius 5 km) agar:
  // - tidak menghukum kunjungan dengan skor 0, dan
  // - tidak mengalahkan kunjungan yang jelas dekat (< 5 km) saat skor waktu tinggi.
  const skorLokasiEfektif = lokasiTersedia ? skorLokasi : SKOR_LOKASI_NETRAL
  const skorOtomatis = wWaktu * skorWaktu + wLokasi * skorLokasiEfektif

  // 4. Komponen Tingkat Urgensi Kasus (Model B: 20%)
  const urgensiNorm = normalisasiTingkatUrgensi(tingkatUrgensi) || 'sedang'
  const skorUrgensi = SKOR_URGENSI_MAP[urgensiNorm]

  // 5. Skor Akhir Gabungan (0.00 - 100.00)
  const skorMentah = BOBOT_OTOMATIS * skorOtomatis + BOBOT_URGENSI * skorUrgensi
  const skorPrioritas = Number(Math.min(100, Math.max(0, skorMentah)).toFixed(2))
  const kategoriPrioritas = tentukanKategoriPrioritas(skorPrioritas)

  return {
    skorPrioritas,
    kategoriPrioritas,
    tingkatUrgensi: urgensiNorm,
    detailPrioritas: {
      skorWaktu: Number(skorWaktu.toFixed(2)),
      skorLokasi: Number(skorLokasiEfektif.toFixed(2)),
      skorOtomatis: Number(skorOtomatis.toFixed(2)),
      skorUrgensi,
      jarakKm: jarakKm !== null ? Number(jarakKm.toFixed(2)) : null,
      selisihJam: Number(selisihJam.toFixed(2)),
      terlambat,
      lokasiTersedia,
      sumberLokasi: lokasiTersedia ? sumberLokasi || 'petugas' : 'netral',
      kunjunganReferensiKode: lokasiTersedia ? kunjunganReferensiKode : null,
      bobotWaktuEfektif: Number(wWaktu.toFixed(2)),
      bobotLokasiEfektif: Number(wLokasi.toFixed(2)),
      komposisi: {
        otomatis: BOBOT_OTOMATIS,
        urgensi: BOBOT_URGENSI
      },
      historis: false
    }
  }
}

// Wrapper ringkas untuk kompatibilitas langsung mengembalikan angka skor 0-100
const hitungSkorPrioritas = (params) => hitungDetailPrioritas(params).skorPrioritas

// Comparator pengurutan deterministik:
// 1. Status aktif selalu di atas status final (selesai/gagal)
// 2. Skor prioritas tertinggi di atas (DESC)
// 3. Tie-breaker: jadwalMulai paling awal (ASC)
// 4. Tie-breaker akhir: createdAt paling awal (ASC), lalu id (ASC)
const bandingkanPrioritasKunjungan = (a, b) => {
  const aktifA = isStatusAktif(a.status) ? 0 : 1
  const aktifB = isStatusAktif(b.status) ? 0 : 1
  if (aktifA !== aktifB) return aktifA - aktifB

  const skorA = a.skorPrioritas !== null && a.skorPrioritas !== undefined ? Number(a.skorPrioritas) : -1
  const skorB = b.skorPrioritas !== null && b.skorPrioritas !== undefined ? Number(b.skorPrioritas) : -1
  if (skorB !== skorA) return skorB - skorA

  const jadwalA = new Date(a.jadwalMulai).getTime()
  const jadwalB = new Date(b.jadwalMulai).getTime()
  if (jadwalA !== jadwalB) return jadwalA - jadwalB

  const buatA = a.createdAt ? new Date(a.createdAt).getTime() : 0
  const buatB = b.createdAt ? new Date(b.createdAt).getTime() : 0
  if (buatA !== buatB) return buatA - buatB

  return (a.id || 0) - (b.id || 0)
}

module.exports = {
  KONSTANTA_WAKTU_JAM,
  KONSTANTA_JARAK_KM,
  SKOR_LOKASI_NETRAL,
  BOBOT_OTOMATIS,
  BOBOT_URGENSI,
  SKOR_URGENSI_MAP,
  BATAS_KATEGORI,
  STATUS_AKTIF,
  STATUS_FINAL,
  isStatusAktif,
  validasiKoordinat,
  hitungJarakKm,
  validasiBobotLayanan,
  normalisasiTingkatUrgensi,
  tentukanKategoriPrioritas,
  pilihTitikReferensiLokasi,
  hitungDetailPrioritas,
  hitungSkorPrioritas,
  bandingkanPrioritasKunjungan
}
