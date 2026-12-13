const prisma = require('../config/prisma')
const { emitNotifikasiBaru } = require('../config/socket')

const formatJadwalRingkas = (dateInput) => {
  if (!dateInput) return '-'
  const d = new Date(dateInput)
  if (Number.isNaN(d.getTime())) return '-'
  return d.toLocaleString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })
}

const mapStatusKeJenisNotifikasi = (status) => {
  switch (status) {
    case 'dalam_perjalanan':
      return 'petugas_otw'
    case 'tiba':
      return 'petugas_tiba'
    case 'selesai':
      return 'kunjungan_selesai'
    case 'gagal':
      return 'kunjungan_gagal'
    default:
      return 'status_diubah'
  }
}

const formatLabelStatus = (status) => {
  const map = {
    menunggu: 'Menunggu',
    dijadwalkan: 'Dijadwalkan',
    dalam_perjalanan: 'Dalam Perjalanan',
    tiba: 'Tiba di Lokasi',
    selesai: 'Selesai',
    gagal: 'Gagal'
  }
  return map[status] || String(status || '-')
}

// Catat notifikasi ke satu user tertentu (resilient: tidak menggagalkan transaksi utama jika gagal log)
const catatNotifikasiUser = async ({
  userId,
  kunjunganId,
  jenisNotifikasi,
  pesan,
  dibaca = false
}) => {
  try {
    const created = await prisma.notifikasi.create({
      data: {
        userId: userId || null,
        kunjunganId,
        jenisNotifikasi,
        pesan,
        dibaca,
        statusKirim: 'terkirim'
      }
    })
    if (userId) {
      emitNotifikasiBaru({ userId, notifikasi: created })
    }
    return created
  } catch (error) {
    console.error('Gagal mencatat notifikasi:', error.message)
    return null
  }
}

// Catat notifikasi untuk semua akun admin.
// Admin yang menjadi pelaku aksi ditandai dibaca=true agar tidak memicu badge belum dibaca untuk aksinya sendiri,
// namun tetap muncul sebagai jejak aktivitas di Dashboard & Riwayat Kunjungan.
const catatNotifikasiSemuaAdmin = async ({
  kunjunganId,
  jenisNotifikasi,
  pesan,
  pelakuUserId = null
}) => {
  try {
    const admins = await prisma.user.findMany({
      where: { role: 'admin' },
      select: { id: true }
    })

    if (admins.length === 0) {
      return await catatNotifikasiUser({
        userId: pelakuUserId,
        kunjunganId,
        jenisNotifikasi,
        pesan,
        dibaca: true
      })
    }

    const createdList = await Promise.all(
      admins.map((admin) =>
        prisma.notifikasi.create({
          data: {
            userId: admin.id,
            kunjunganId,
            jenisNotifikasi,
            pesan,
            dibaca: pelakuUserId !== null && admin.id === pelakuUserId,
            statusKirim: 'terkirim'
          }
        })
      )
    )

    for (const notif of createdList) {
      if (notif.userId) {
        emitNotifikasiBaru({ userId: notif.userId, notifikasi: notif })
      }
    }
  } catch (error) {
    console.error('Gagal mencatat notifikasi admin:', error.message)
  }
}

// Deduplikasi jejak riwayat per kunjungan (jika sebuah event disiarkan ke beberapa admin sekaligus)
const deduplikasiRiwayat = (rows = []) => {
  const hasil = []
  for (const row of rows) {
    const terakhir = hasil[hasil.length - 1]
    const selisihMs = terakhir ? Math.abs(new Date(row.createdAt) - new Date(terakhir.createdAt)) : Infinity
    if (
      terakhir &&
      terakhir.jenisNotifikasi === row.jenisNotifikasi &&
      terakhir.pesan === row.pesan &&
      selisihMs <= 3000
    ) {
      continue
    }
    hasil.push(row)
  }
  return hasil
}

module.exports = {
  formatJadwalRingkas,
  mapStatusKeJenisNotifikasi,
  formatLabelStatus,
  catatNotifikasiUser,
  catatNotifikasiSemuaAdmin,
  deduplikasiRiwayat
}
