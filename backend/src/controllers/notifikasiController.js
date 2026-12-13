const prisma = require('../config/prisma')
const { deduplikasiRiwayat } = require('../utils/notifikasiUtils')

// GET /api/notifikasi - Ambil notifikasi milik user yang sedang login + jumlah belum dibaca
const getNotifikasiSaya = async (req, res) => {
  try {
    const userId = req.user.id
    const limitParam = parseInt(req.query.limit)
    const limit = Number.isFinite(limitParam) && limitParam > 0 ? Math.min(limitParam, 50) : 20

    const [items, unreadCount] = await Promise.all([
      prisma.notifikasi.findMany({
        where: { userId },
        include: {
          kunjungan: {
            select: {
              id: true,
              kodeTiket: true,
              status: true,
              klien: { select: { nama: true } }
            }
          }
        },
        orderBy: { createdAt: 'desc' },
        take: limit
      }),
      prisma.notifikasi.count({
        where: { userId, dibaca: false }
      })
    ])

    res.json({ unreadCount, items })
  } catch (error) {
    res.status(500).json({ pesan: 'Gagal mengambil notifikasi', error: error.message })
  }
}

// PATCH /api/notifikasi/:id/baca - Tandai satu notifikasi milik user sebagai sudah dibaca
const tandaiDibaca = async (req, res) => {
  try {
    const idInt = parseInt(req.params.id)
    if (Number.isNaN(idInt)) {
      return res.status(400).json({ pesan: 'ID notifikasi tidak valid.' })
    }

    const existing = await prisma.notifikasi.findUnique({ where: { id: idInt } })
    if (!existing) {
      return res.status(404).json({ pesan: 'Notifikasi tidak ditemukan.' })
    }

    if (existing.userId !== req.user.id) {
      return res.status(403).json({ pesan: 'Akses ditolak. Notifikasi ini bukan milik Anda.' })
    }

    const updated = await prisma.notifikasi.update({
      where: { id: idInt },
      data: { dibaca: true }
    })

    res.json(updated)
  } catch (error) {
    res.status(500).json({ pesan: 'Gagal memperbarui status baca notifikasi', error: error.message })
  }
}

// PATCH /api/notifikasi/baca-semua - Tandai semua notifikasi milik user sebagai sudah dibaca
const tandaiSemuaDibaca = async (req, res) => {
  try {
    const result = await prisma.notifikasi.updateMany({
      where: { userId: req.user.id, dibaca: false },
      data: { dibaca: true }
    })

    res.json({
      pesan: 'Semua notifikasi ditandai sudah dibaca.',
      updatedCount: result.count
    })
  } catch (error) {
    res.status(500).json({ pesan: 'Gagal memperbarui notifikasi', error: error.message })
  }
}

// GET /api/kunjungan/:id/riwayat - Ambil riwayat kronologis aktual satu kunjungan
const getRiwayatKunjungan = async (req, res) => {
  try {
    const idInt = parseInt(req.params.id)
    if (Number.isNaN(idInt)) {
      return res.status(400).json({ pesan: 'ID kunjungan tidak valid.' })
    }

    const kunjungan = await prisma.kunjungan.findUnique({
      where: { id: idInt },
      include: {
        petugas: { select: { userId: true } }
      }
    })

    if (!kunjungan) {
      return res.status(404).json({ pesan: 'Kunjungan tidak ditemukan.' })
    }

    if (req.user.role === 'petugas' && kunjungan.petugas?.userId !== req.user.id) {
      return res.status(403).json({
        pesan: 'Akses ditolak. Anda hanya dapat melihat riwayat kunjungan yang ditugaskan kepada Anda.'
      })
    }

    const rows = await prisma.notifikasi.findMany({
      where: { kunjunganId: idInt },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        jenisNotifikasi: true,
        pesan: true,
        createdAt: true
      }
    })

    res.json(deduplikasiRiwayat(rows))
  } catch (error) {
    res.status(500).json({ pesan: 'Gagal mengambil riwayat kunjungan', error: error.message })
  }
}

module.exports = {
  getNotifikasiSaya,
  tandaiDibaca,
  tandaiSemuaDibaca,
  getRiwayatKunjungan
}
