const prisma = require('../config/prisma')

const createKualifikasi = async (req, res) => {
  try {
    const { namaKualifikasi } = req.body

    if (!namaKualifikasi || !String(namaKualifikasi).trim()) {
      return res.status(400).json({ pesan: 'Nama kualifikasi wajib diisi.' })
    }

    const kualifikasi = await prisma.kualifikasi.create({
      data: { namaKualifikasi: String(namaKualifikasi).trim() }
    })

    res.status(201).json(kualifikasi)
  } catch (error) {
    res.status(500).json({ pesan: 'Gagal menambah kualifikasi', error: error.message })
  }
}

const getAllKualifikasi = async (req, res) => {
  try {
    const data = await prisma.kualifikasi.findMany({ orderBy: { id: 'asc' } })
    res.json(data)
  } catch (error) {
    res.status(500).json({ pesan: 'Gagal mengambil data', error: error.message })
  }
}

const getKualifikasiById = async (req, res) => {
  try {
    const idInt = parseInt(req.params.id)
    if (Number.isNaN(idInt)) {
      return res.status(400).json({ pesan: 'ID kualifikasi tidak valid.' })
    }

    const data = await prisma.kualifikasi.findUnique({
      where: { id: idInt }
    })

    if (!data) {
      return res.status(404).json({ pesan: 'Kualifikasi tidak ditemukan' })
    }

    res.json(data)
  } catch (error) {
    res.status(500).json({ pesan: 'Gagal mengambil data', error: error.message })
  }
}

const updateKualifikasi = async (req, res) => {
  try {
    const idInt = parseInt(req.params.id)
    if (Number.isNaN(idInt)) {
      return res.status(400).json({ pesan: 'ID kualifikasi tidak valid.' })
    }

    const { namaKualifikasi } = req.body
    if (!namaKualifikasi || !String(namaKualifikasi).trim()) {
      return res.status(400).json({ pesan: 'Nama kualifikasi wajib diisi.' })
    }

    const data = await prisma.kualifikasi.update({
      where: { id: idInt },
      data: { namaKualifikasi: String(namaKualifikasi).trim() }
    })

    res.json(data)
  } catch (error) {
    if (error.code === 'P2025') {
      return res.status(404).json({ pesan: 'Kualifikasi tidak ditemukan' })
    }
    res.status(500).json({ pesan: 'Gagal mengubah data', error: error.message })
  }
}

const deleteKualifikasi = async (req, res) => {
  try {
    const idInt = parseInt(req.params.id)
    if (Number.isNaN(idInt)) {
      return res.status(400).json({ pesan: 'ID kualifikasi tidak valid.' })
    }

    await prisma.kualifikasi.delete({ where: { id: idInt } })
    res.json({ pesan: 'Kualifikasi berhasil dihapus' })
  } catch (error) {
    if (error.code === 'P2025') {
      return res.status(404).json({ pesan: 'Kualifikasi tidak ditemukan' })
    }
    if (error.code === 'P2003') {
      return res.status(400).json({ pesan: 'Kualifikasi tidak dapat dihapus karena masih digunakan oleh layanan atau petugas.' })
    }
    res.status(500).json({ pesan: 'Gagal menghapus data', error: error.message })
  }
}

module.exports = {
  createKualifikasi,
  getAllKualifikasi,
  getKualifikasiById,
  updateKualifikasi,
  deleteKualifikasi
}
