const prisma = require('../config/prisma')
const { validasiKoordinat } = require('../utils/prioritasUtils')

const createKlien = async (req, res) => {
  try {
    const { nama, noTelepon, alamat, latitude, longitude, dataTambahan } = req.body

    if (!nama || !noTelepon) {
      return res.status(400).json({ pesan: 'Nama dan nomor telepon klien wajib diisi.' })
    }

    const cekKoord = validasiKoordinat(latitude, longitude, false)
    if (!cekKoord.valid) {
      return res.status(400).json({ pesan: cekKoord.pesan })
    }

    const klien = await prisma.klien.create({
      data: {
        nama: String(nama).trim(),
        noTelepon: String(noTelepon).trim(),
        alamat: alamat ? String(alamat).trim() : null,
        latitude: cekKoord.latitude,
        longitude: cekKoord.longitude,
        dataTambahan
      }
    })

    res.status(201).json(klien)
  } catch (error) {
    res.status(500).json({ pesan: 'Gagal menambah klien', error: error.message })
  }
}

const getAllKlien = async (req, res) => {
  try {
    const data = await prisma.klien.findMany({ orderBy: { id: 'asc' } })
    res.json(data)
  } catch (error) {
    res.status(500).json({ pesan: 'Gagal mengambil data', error: error.message })
  }
}

const getKlienById = async (req, res) => {
  try {
    const idInt = parseInt(req.params.id)
    if (Number.isNaN(idInt)) {
      return res.status(400).json({ pesan: 'ID klien tidak valid.' })
    }

    const data = await prisma.klien.findUnique({
      where: { id: idInt }
    })

    if (!data) {
      return res.status(404).json({ pesan: 'Klien tidak ditemukan' })
    }

    res.json(data)
  } catch (error) {
    res.status(500).json({ pesan: 'Gagal mengambil data', error: error.message })
  }
}

const updateKlien = async (req, res) => {
  try {
    const idInt = parseInt(req.params.id)
    if (Number.isNaN(idInt)) {
      return res.status(400).json({ pesan: 'ID klien tidak valid.' })
    }

    const { nama, noTelepon, alamat, latitude, longitude, dataTambahan } = req.body

    let dataKoord = {}
    if (latitude !== undefined || longitude !== undefined) {
      const cekKoord = validasiKoordinat(latitude, longitude, false)
      if (!cekKoord.valid) {
        return res.status(400).json({ pesan: cekKoord.pesan })
      }
      dataKoord = {
        latitude: cekKoord.latitude,
        longitude: cekKoord.longitude
      }
    }

    const data = await prisma.klien.update({
      where: { id: idInt },
      data: {
        ...(nama !== undefined ? { nama: String(nama).trim() } : {}),
        ...(noTelepon !== undefined ? { noTelepon: String(noTelepon).trim() } : {}),
        ...(alamat !== undefined ? { alamat: alamat ? String(alamat).trim() : null } : {}),
        ...dataKoord,
        ...(dataTambahan !== undefined ? { dataTambahan } : {})
      }
    })

    res.json(data)
  } catch (error) {
    if (error.code === 'P2025') {
      return res.status(404).json({ pesan: 'Klien tidak ditemukan' })
    }
    res.status(500).json({ pesan: 'Gagal mengubah data', error: error.message })
  }
}

const deleteKlien = async (req, res) => {
  try {
    const idInt = parseInt(req.params.id)
    if (Number.isNaN(idInt)) {
      return res.status(400).json({ pesan: 'ID klien tidak valid.' })
    }

    await prisma.klien.delete({ where: { id: idInt } })
    res.json({ pesan: 'Klien berhasil dihapus' })
  } catch (error) {
    if (error.code === 'P2025') {
      return res.status(404).json({ pesan: 'Klien tidak ditemukan' })
    }
    if (error.code === 'P2003') {
      return res.status(400).json({ pesan: 'Klien tidak dapat dihapus karena masih memiliki riwayat kunjungan.' })
    }
    res.status(500).json({ pesan: 'Gagal menghapus data', error: error.message })
  }
}

module.exports = {
  createKlien,
  getAllKlien,
  getKlienById,
  updateKlien,
  deleteKlien
}
