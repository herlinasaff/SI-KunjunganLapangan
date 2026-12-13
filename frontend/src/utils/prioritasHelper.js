// Utilitas prioritas frontend — 100% sinkron dengan backend/src/utils/prioritasUtils.js (Model B)

export const KONSTANTA_WAKTU_JAM = 6
export const KONSTANTA_JARAK_KM = 5
export const SKOR_LOKASI_NETRAL = 50
export const BOBOT_OTOMATIS = 0.8
export const BOBOT_URGENSI = 0.2

export const SKOR_URGENSI_MAP = {
  rendah: 25,
  sedang: 60,
  tinggi: 100,
}

export const BATAS_KATEGORI = {
  TINGGI: 70,
  SEDANG: 40,
}

export const STATUS_AKTIF = ['menunggu', 'dijadwalkan', 'dalam_perjalanan', 'tiba']

export const isStatusAktif = (status) => STATUS_AKTIF.includes(status)

const isValidKoordinat = (nilai) => {
  if (nilai === null || nilai === undefined || nilai === '') return false
  return Number.isFinite(Number(nilai))
}

const hitungJarakKm = (lat1, lon1, lat2, lon2) => {
  const toRad = (deg) => (deg * Math.PI) / 180
  const R = 6371
  const nLat1 = Number(lat1)
  const nLon1 = Number(lon1)
  const nLat2 = Number(lat2)
  const nLon2 = Number(lon2)
  const dLat = toRad(nLat2 - nLat1)
  const dLon = toRad(nLon2 - nLon1)
  const aMentah =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(nLat1)) * Math.cos(toRad(nLat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2)
  const a = Math.min(1, Math.max(0, aMentah))
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

export const getUrgensiInfo = (tingkatUrgensi) => {
  const key = String(tingkatUrgensi || 'sedang').toLowerCase()
  if (key === 'tinggi') {
    return { value: 'tinggi', label: 'Tinggi', skor: 100, cls: 'badge-prioritas-tinggi' }
  }
  if (key === 'rendah') {
    return { value: 'rendah', label: 'Rendah', skor: 25, cls: 'badge-prioritas-rendah' }
  }
  return { value: 'sedang', label: 'Sedang', skor: 60, cls: 'badge-prioritas-sedang' }
}

export const getPrioritasInfo = (kunjunganAtauSkor) => {
  const isObj = kunjunganAtauSkor !== null && typeof kunjunganAtauSkor === 'object'
  const rawSkor = isObj ? kunjunganAtauSkor.skorPrioritas : kunjunganAtauSkor
  const kategoriBackend = isObj ? kunjunganAtauSkor.kategoriPrioritas : null

  const punyaSkor = rawSkor !== null && rawSkor !== undefined && rawSkor !== '' && Number.isFinite(Number(rawSkor))
  if (!punyaSkor) {
    return {
      skor: null,
      skorTeks: '-',
      kategori: null,
      label: 'Belum Dihitung',
      cls: 'badge-menunggu',
    }
  }

  const skor = Number(rawSkor)
  const kategori =
    kategoriBackend ||
    (skor >= BATAS_KATEGORI.TINGGI ? 'Tinggi' : skor >= BATAS_KATEGORI.SEDANG ? 'Sedang' : 'Rendah')

  const cls =
    kategori === 'Tinggi'
      ? 'badge-prioritas-tinggi'
      : kategori === 'Sedang'
        ? 'badge-prioritas-sedang'
        : 'badge-prioritas-rendah'

  return {
    skor,
    skorTeks: skor.toFixed(1),
    kategori,
    label: kategori,
    cls,
  }
}

export const formatSelisihWaktu = (selisihJam) => {
  if (selisihJam === null || selisihJam === undefined || !Number.isFinite(Number(selisihJam))) {
    return '-'
  }
  const jam = Number(selisihJam)
  if (jam < 0) {
    const lewat = Math.abs(jam)
    if (lewat >= 24) return `Terlambat ${(lewat / 24).toFixed(1)} hari`
    if (lewat >= 1) return `Terlambat ${lewat.toFixed(1)} jam`
    return `Terlambat ${Math.max(1, Math.round(lewat * 60))} menit`
  }
  if (jam >= 24) return `${(jam / 24).toFixed(1)} hari lagi`
  if (jam >= 1) return `${jam.toFixed(1)} jam lagi`
  return `${Math.max(0, Math.round(jam * 60))} menit lagi`
}

// Pratinjau estimasi skor prioritas secara lokal di form Buat Kunjungan
export const hitungPratinjauPrioritas = ({
  tanggal,
  waktu,
  jenisLayanan,
  klien,
  petugas,
  tingkatUrgensi = 'sedang',
}) => {
  if (!tanggal || !waktu || !jenisLayanan) return null

  const jadwalMulai = new Date(`${tanggal}T${waktu}`)
  if (Number.isNaN(jadwalMulai.getTime())) return null

  const bw = Number(jenisLayanan.bobotWaktu ?? 0.5)
  const bl = Number(jenisLayanan.bobotLokasi ?? 0.5)
  const totalBobot = bw + bl
  const wWaktu = totalBobot > 0 ? bw / totalBobot : 0.5
  const wLokasi = totalBobot > 0 ? bl / totalBobot : 0.5

  const selisihJam = (jadwalMulai - new Date()) / (1000 * 60 * 60)
  const skorWaktu = 100 / (1 + Math.max(selisihJam, 0) / KONSTANTA_WAKTU_JAM)

  let lokasiTersedia = false
  let jarakKm = null
  let skorLokasi = SKOR_LOKASI_NETRAL

  if (
    klien &&
    petugas &&
    isValidKoordinat(klien.latitude) &&
    isValidKoordinat(klien.longitude) &&
    isValidKoordinat(petugas.latitude) &&
    isValidKoordinat(petugas.longitude)
  ) {
    jarakKm = hitungJarakKm(klien.latitude, klien.longitude, petugas.latitude, petugas.longitude)
    skorLokasi = 100 / (1 + jarakKm / KONSTANTA_JARAK_KM)
    lokasiTersedia = true
  }

  const skorOtomatis = wWaktu * skorWaktu + wLokasi * skorLokasi
  const urgensi = getUrgensiInfo(tingkatUrgensi)
  const skorPrioritas = Number(
    Math.min(100, Math.max(0, BOBOT_OTOMATIS * skorOtomatis + BOBOT_URGENSI * urgensi.skor)).toFixed(2)
  )
  const info = getPrioritasInfo(skorPrioritas)

  return {
    ...info,
    skorWaktu: Number(skorWaktu.toFixed(1)),
    skorLokasi: Number(skorLokasi.toFixed(1)),
    skorUrgensi: urgensi.skor,
    jarakKm: jarakKm !== null ? Number(jarakKm.toFixed(2)) : null,
    lokasiTersedia,
    selisihJam,
    wWaktu: Math.round(wWaktu * 100),
    wLokasi: Math.round(wLokasi * 100),
  }
}
