// Helper terpadu untuk label status, rentang waktu durasi, dan alasan kegagalan kunjungan

export const STATUS_LABEL_MAP = {
  menunggu: 'Menunggu',
  dijadwalkan: 'Dijadwalkan',
  dalam_perjalanan: 'Dalam Perjalanan',
  tiba: 'Tiba di Lokasi',
  selesai: 'Selesai',
  gagal: 'Gagal',
}

export const ALASAN_GAGAL_OPSI = [
  'Klien tidak berada di lokasi',
  'Alamat tidak ditemukan / sulit dijangkau',
  'Dibatalkan atau ditunda oleh klien',
  'Kendala teknis / peralatan tidak memadai',
  'Kendala cuaca / akses jalan',
  'Lainnya',
]

export const formatStatusLabel = (status) => STATUS_LABEL_MAP[status] || String(status || '-').replace(/_/g, ' ')

export const isTanggalHariIni = (dateInput) => {
  if (!dateInput) return false
  const d = new Date(dateInput)
  if (Number.isNaN(d.getTime())) return false
  const now = new Date()
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  )
}

export const isDalamMingguIni = (dateInput) => {
  if (!dateInput) return false
  const d = new Date(dateInput)
  if (Number.isNaN(d.getTime())) return false
  const now = new Date()
  const awalMinggu = new Date(now)
  const hari = now.getDay() // 0 = Minggu, 1 = Senin
  const selisihSenin = hari === 0 ? 6 : hari - 1
  awalMinggu.setDate(now.getDate() - selisihSenin)
  awalMinggu.setHours(0, 0, 0, 0)

  const akhirMinggu = new Date(awalMinggu)
  akhirMinggu.setDate(awalMinggu.getDate() + 6)
  akhirMinggu.setHours(23, 59, 59, 999)

  return d >= awalMinggu && d <= akhirMinggu
}

export const formatRentangJam = (jadwalMulai, estimasiDurasiMenit = 60) => {
  if (!jadwalMulai) return '-'
  const mulai = new Date(jadwalMulai)
  if (Number.isNaN(mulai.getTime())) return '-'
  const durasi = Number(estimasiDurasiMenit) > 0 ? Number(estimasiDurasiMenit) : 60
  const selesai = new Date(mulai.getTime() + durasi * 60 * 1000)

  const fmt = (dt) =>
    dt.toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
    })

  return `${fmt(mulai)} - ${fmt(selesai)}`
}

export const formatTanggalSingkat = (dateInput) => {
  if (!dateInput) return '-'
  const d = new Date(dateInput)
  if (Number.isNaN(d.getTime())) return '-'
  return d.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

export const formatTanggalJam = (dateInput) => {
  if (!dateInput) return '-'
  const d = new Date(dateInput)
  if (Number.isNaN(d.getTime())) return '-'
  return `${formatTanggalSingkat(d)} · ${d.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
  })}`
}

// Konversi ISO datetime ke input date (YYYY-MM-DD) dan time (HH:mm) lokal
export const toLocalDateAndTime = (dateInput) => {
  if (!dateInput) return { tanggal: '', waktu: '' }
  const d = new Date(dateInput)
  if (Number.isNaN(d.getTime())) return { tanggal: '', waktu: '' }
  const pad = (n) => String(n).padStart(2, '0')
  return {
    tanggal: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    waktu: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  }
}

// Saring daftar petugas sesuai kualifikasi yang dibutuhkan jenis layanan
export const filterPetugasSesuaiLayanan = (petugasList = [], jenisLayanan = null) => {
  if (!jenisLayanan || !jenisLayanan.kualifikasiId) return petugasList
  return petugasList.filter((p) =>
    Array.isArray(p.kualifikasiList) &&
    p.kualifikasiList.some((kl) => kl.kualifikasiId === jenisLayanan.kualifikasiId)
  )
}

const STATUS_AKTIF_LOKAL = ['menunggu', 'dijadwalkan', 'dalam_perjalanan', 'tiba']

// Deteksi bentrok jadwal aktif petugas secara lokal untuk peringatan langsung di form
export const deteksiBentrokLokal = ({
  kunjunganList = [],
  petugasId,
  tanggal,
  waktu,
  estimasiDurasiMenit = 60,
  kecualikanId = null,
}) => {
  if (!petugasId || !tanggal || !waktu) return null
  const mulaiBaru = new Date(`${tanggal}T${waktu}`)
  if (Number.isNaN(mulaiBaru.getTime())) return null

  const durasiBaru = Number(estimasiDurasiMenit) > 0 ? Number(estimasiDurasiMenit) : 60
  const selesaiBaru = new Date(mulaiBaru.getTime() + durasiBaru * 60 * 1000)

  for (const item of kunjunganList) {
    if (!item || item.id === kecualikanId) continue
    if (String(item.petugasId) !== String(petugasId)) continue
    if (!STATUS_AKTIF_LOKAL.includes(item.status)) continue

    const mulaiLain = new Date(item.jadwalMulai)
    const durasiLain =
      Number(item.jenisLayanan?.estimasiDurasi) > 0 ? Number(item.jenisLayanan.estimasiDurasi) : 60
    const selesaiLain = new Date(mulaiLain.getTime() + durasiLain * 60 * 1000)

    if (mulaiBaru < selesaiLain && selesaiBaru > mulaiLain) {
      return item
    }
  }

  return null
}

// Warna & label badge untuk jenis notifikasi / riwayat aktivitas
export const getNotifikasiStyle = (jenisNotifikasi) => {
  switch (jenisNotifikasi) {
    case 'kunjungan_gagal':
      return { dotCls: 'red', label: 'Kunjungan Gagal' }
    case 'kunjungan_selesai':
      return { dotCls: 'teal', label: 'Selesai' }
    case 'petugas_otw':
      return { dotCls: 'orange', label: 'Dalam Perjalanan' }
    case 'petugas_tiba':
      return { dotCls: 'purple', label: 'Tiba di Lokasi' }
    case 'assignment_baru':
      return { dotCls: 'blue', label: 'Penugasan' }
    case 'reschedule_jadwal':
      return { dotCls: 'purple', label: 'Reschedule' }
    case 'kunjungan_dibuat':
      return { dotCls: 'teal', label: 'Kunjungan Baru' }
    default:
      return { dotCls: 'blue', label: 'Pembaruan' }
  }
}
