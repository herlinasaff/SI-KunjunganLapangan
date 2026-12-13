const bcrypt = require('bcrypt')
const prisma = require('../config/prisma')
const { STATUS_AKTIF, validasiKoordinat } = require('../utils/prioritasUtils')

// Field user yang aman ditampilkan (tanpa password)
const userSelectAman = {
  id: true,
  nama: true,
  email: true,
  role: true,
  noTelepon: true
}

const includePetugas = {
  user: { select: userSelectAman },
  kualifikasiList: { include: { kualifikasi: true } }
}

// Create - buat profil petugas secara atomik:
// 1) Jika mengirim { nama, email, password, ... } -> buat akun User + PetugasProfil + kualifikasi dalam 1 transaksi
// 2) Jika mengirim { userId, ... } -> buat PetugasProfil untuk user yang sudah ada
const createPetugasProfil = async (req, res) => {
  try {
    const { userId, nama, email, password, noTelepon, areaKerja, latitude, longitude, kualifikasiIds } = req.body
    const cekKoord = validasiKoordinat(latitude, longitude, false)
    if (!cekKoord.valid) {
      return res.status(400).json({ pesan: cekKoord.pesan })
    }

    const daftarKualifikasi = Array.isArray(kualifikasiIds)
      ? [...new Set(kualifikasiIds.map((kId) => parseInt(kId)).filter((kId) => !Number.isNaN(kId)))]
      : []

    if (userId) {
      const userIdInt = parseInt(userId)
      if (Number.isNaN(userIdInt)) {
        return res.status(400).json({ pesan: 'userId tidak valid.' })
      }

      const petugas = await prisma.petugasProfil.create({
        data: {
          userId: userIdInt,
          areaKerja: areaKerja ? String(areaKerja).trim() : null,
          latitude: cekKoord.latitude,
          longitude: cekKoord.longitude,
          kualifikasiList: {
            create: daftarKualifikasi.map((kualifikasiId) => ({ kualifikasiId }))
          }
        },
        include: includePetugas
      })

      return res.status(201).json(petugas)
    }

    // Mode atomik: buat User + PetugasProfil + Kualifikasi dalam satu transaksi
    if (!nama || !email || !password) {
      return res.status(400).json({ pesan: 'Nama, email, dan kata sandi petugas wajib diisi.' })
    }

    const emailNorm = String(email).trim().toLowerCase()
    const existingUser = await prisma.user.findUnique({ where: { email: emailNorm } })
    if (existingUser) {
      return res.status(409).json({ pesan: 'Email sudah terdaftar. Gunakan email lain.' })
    }

    const hashedPassword = await bcrypt.hash(password, 10)

    const petugas = await prisma.$transaction(async (tx) => {
      const userBaru = await tx.user.create({
        data: {
          nama: String(nama).trim(),
          email: emailNorm,
          password: hashedPassword,
          role: 'petugas',
          noTelepon: noTelepon ? String(noTelepon).trim() : null
        }
      })

      return tx.petugasProfil.create({
        data: {
          userId: userBaru.id,
          areaKerja: areaKerja ? String(areaKerja).trim() : null,
          latitude: cekKoord.latitude,
          longitude: cekKoord.longitude,
          kualifikasiList: {
            create: daftarKualifikasi.map((kualifikasiId) => ({ kualifikasiId }))
          }
        },
        include: includePetugas
      })
    })

    res.status(201).json(petugas)
  } catch (error) {
    if (error.code === 'P2002') {
      return res.status(409).json({ pesan: 'Email atau profil petugas untuk akun ini sudah terdaftar.' })
    }
    res.status(500).json({ pesan: 'Gagal membuat profil petugas', error: error.message })
  }
}

const getAllPetugasProfil = async (req, res) => {
  try {
    const data = await prisma.petugasProfil.findMany({
      include: includePetugas,
      orderBy: { id: 'asc' }
    })
    res.json(data)
  } catch (error) {
    res.status(500).json({ pesan: 'Gagal mengambil data', error: error.message })
  }
}

const getPetugasProfilById = async (req, res) => {
  try {
    const idInt = parseInt(req.params.id)
    if (Number.isNaN(idInt)) {
      return res.status(400).json({ pesan: 'ID petugas tidak valid.' })
    }

    const data = await prisma.petugasProfil.findUnique({
      where: { id: idInt },
      include: includePetugas
    })

    if (!data) {
      return res.status(404).json({ pesan: 'Profil petugas tidak ditemukan' })
    }

    res.json(data)
  } catch (error) {
    res.status(500).json({ pesan: 'Gagal mengambil data', error: error.message })
  }
}

const updatePetugasProfil = async (req, res) => {
  try {
    const idInt = parseInt(req.params.id)
    if (Number.isNaN(idInt)) {
      return res.status(400).json({ pesan: 'ID petugas tidak valid.' })
    }

    const { nama, noTelepon, areaKerja, latitude, longitude, kualifikasiIds } = req.body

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

    const existing = await prisma.petugasProfil.findUnique({ where: { id: idInt } })
    if (!existing) {
      return res.status(404).json({ pesan: 'Profil petugas tidak ditemukan' })
    }

    const data = await prisma.$transaction(async (tx) => {
      if (nama !== undefined || noTelepon !== undefined) {
        await tx.user.update({
          where: { id: existing.userId },
          data: {
            ...(nama !== undefined && String(nama).trim() ? { nama: String(nama).trim() } : {}),
            ...(noTelepon !== undefined ? { noTelepon: String(noTelepon).trim() || null } : {})
          }
        })
      }

      if (Array.isArray(kualifikasiIds)) {
        const daftarUnik = [...new Set(kualifikasiIds.map((kId) => parseInt(kId)).filter((kId) => !Number.isNaN(kId)))]
        await tx.petugasKualifikasi.deleteMany({
          where: { petugasId: idInt }
        })

        if (daftarUnik.length > 0) {
          await tx.petugasKualifikasi.createMany({
            data: daftarUnik.map((kualifikasiId) => ({
              petugasId: idInt,
              kualifikasiId
            }))
          })
        }
      }

      return tx.petugasProfil.update({
        where: { id: idInt },
        data: {
          ...(areaKerja !== undefined ? { areaKerja: String(areaKerja).trim() || null } : {}),
          ...dataKoord
        },
        include: includePetugas
      })
    })

    res.json(data)
  } catch (error) {
    res.status(500).json({ pesan: 'Gagal mengubah data', error: error.message })
  }
}

// Update lokasi GPS terakhir oleh petugas yang sedang login
const updateLokasiSaya = async (req, res) => {
  try {
    const { latitude, longitude } = req.body
    const cekKoord = validasiKoordinat(latitude, longitude, true)
    if (!cekKoord.valid) {
      return res.status(400).json({ pesan: cekKoord.pesan })
    }

    const profil = await prisma.petugasProfil.findUnique({
      where: { userId: req.user.id }
    })

    if (!profil) {
      return res.status(404).json({ pesan: 'Profil petugas untuk akun Anda belum tersedia.' })
    }

    const updated = await prisma.petugasProfil.update({
      where: { id: profil.id },
      data: {
        latitude: cekKoord.latitude,
        longitude: cekKoord.longitude
      },
      include: includePetugas
    })

    res.json({
      pesan: 'Lokasi GPS Anda berhasil diperbarui.',
      petugas: updated
    })
  } catch (error) {
    res.status(500).json({ pesan: 'Gagal memperbarui lokasi GPS', error: error.message })
  }
}

const deletePetugasProfil = async (req, res) => {
  try {
    const idInt = parseInt(req.params.id)
    if (Number.isNaN(idInt)) {
      return res.status(400).json({ pesan: 'ID petugas tidak valid.' })
    }

    const existing = await prisma.petugasProfil.findUnique({ where: { id: idInt } })
    if (!existing) {
      return res.status(404).json({ pesan: 'Profil petugas tidak ditemukan' })
    }

    // Cegah penghapusan jika petugas masih memiliki kunjungan aktif
    const jumlahKunjunganAktif = await prisma.kunjungan.count({
      where: {
        petugasId: idInt,
        status: { in: STATUS_AKTIF }
      }
    })

    if (jumlahKunjunganAktif > 0) {
      return res.status(400).json({
        pesan: `Tidak dapat menghapus petugas karena masih memiliki ${jumlahKunjunganAktif} kunjungan aktif.`
      })
    }

    // Hapus relasi petugas_kualifikasi terlebih dahulu (karena FK ON DELETE RESTRICT)
    await prisma.$transaction(async (tx) => {
      await tx.petugasKualifikasi.deleteMany({
        where: { petugasId: idInt }
      })
      await tx.petugasProfil.delete({
        where: { id: idInt }
      })
    })

    res.json({ pesan: 'Profil petugas berhasil dihapus' })
  } catch (error) {
    res.status(500).json({ pesan: 'Gagal menghapus data', error: error.message })
  }
}

module.exports = {
  createPetugasProfil,
  getAllPetugasProfil,
  getPetugasProfilById,
  updatePetugasProfil,
  updateLokasiSaya,
  deletePetugasProfil
}
