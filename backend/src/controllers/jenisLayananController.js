const prisma = require('../config/prisma')
const {
  STATUS_AKTIF,
  validasiBobotLayanan,
  pilihTitikReferensiLokasi,
  hitungDetailPrioritas
} = require('../utils/prioritasUtils')

// Hitung ulang skor prioritas semua kunjungan aktif yang memakai jenis layanan tertentu
const hitungUlangKunjunganAktifByLayanan = async (jenisLayananId) => {
  const kunjunganAktifLayanan = await prisma.kunjungan.findMany({
    where: {
      jenisLayananId,
      status: { in: STATUS_AKTIF }
    },
    include: {
      klien: true,
      petugas: true,
      jenisLayanan: true
    }
  })

  if (kunjunganAktifLayanan.length === 0) return

  const petugasIds = [...new Set(kunjunganAktifLayanan.map((k) => k.petugasId).filter(Boolean))]
  const semuaAktifPetugas =
    petugasIds.length > 0
      ? await prisma.kunjungan.findMany({
          where: {
            petugasId: { in: petugasIds },
            status: { in: STATUS_AKTIF }
          },
          include: {
            klien: true,
            petugas: true
          }
        })
      : []

  const waktuAcuan = new Date()
  const transaksiUpdate = []

  for (const k of kunjunganAktifLayanan) {
    const refLokasi = pilihTitikReferensiLokasi(k, semuaAktifPetugas)
    const hasil = hitungDetailPrioritas({
      jadwalMulai: k.jadwalMulai,
      bobotWaktu: k.jenisLayanan.bobotWaktu,
      bobotLokasi: k.jenisLayanan.bobotLokasi,
      tingkatUrgensi: k.tingkatUrgensi,
      latKlien: k.klien?.latitude,
      lonKlien: k.klien?.longitude,
      ...refLokasi,
      waktuAcuan
    })

    if (k.skorPrioritas === null || Number(k.skorPrioritas) !== hasil.skorPrioritas) {
      transaksiUpdate.push(
        prisma.kunjungan.update({
          where: { id: k.id },
          data: { skorPrioritas: hasil.skorPrioritas }
        })
      )
    }
  }

  if (transaksiUpdate.length > 0) {
    await prisma.$transaction(transaksiUpdate)
  }
}

const normalisasiTemplateChecklist = (input) => {
  if (input === undefined) return undefined
  if (input === null) return null
  if (!Array.isArray(input)) return null
  const bersih = input
    .map((item) => (typeof item === 'string' ? item.trim() : String(item?.label || '').trim()))
    .filter(Boolean)
  return bersih.length > 0 ? bersih : null
}

// Create - tambah jenis layanan baru
const createJenisLayanan = async (req, res) => {
  try {
    const { namaLayanan, estimasiDurasi, bobotWaktu, bobotLokasi, kualifikasiId, templateChecklist } = req.body

    if (!namaLayanan || !estimasiDurasi || !kualifikasiId) {
      return res.status(400).json({ pesan: 'Nama layanan, estimasi durasi, dan kualifikasi wajib diisi.' })
    }

    const bwInput = bobotWaktu === undefined && bobotLokasi === undefined ? 0.5 : bobotWaktu
    const blInput = bobotWaktu === undefined && bobotLokasi === undefined ? 0.5 : bobotLokasi
    const hasilValidasi = validasiBobotLayanan(bwInput, blInput)

    if (!hasilValidasi.valid) {
      return res.status(400).json({ pesan: hasilValidasi.pesan })
    }

    const checklistBersih = normalisasiTemplateChecklist(templateChecklist)

    const jenisLayanan = await prisma.jenisLayanan.create({
      data: {
        namaLayanan,
        estimasiDurasi: parseInt(estimasiDurasi),
        bobotWaktu: hasilValidasi.bobotWaktu,
        bobotLokasi: hasilValidasi.bobotLokasi,
        kualifikasiId: parseInt(kualifikasiId),
        ...(checklistBersih !== undefined ? { templateChecklist: checklistBersih } : {})
      },
      include: { kualifikasi: true }
    })

    res.status(201).json(jenisLayanan)
  } catch (error) {
    res.status(500).json({ pesan: 'Gagal menambah jenis layanan', error: error.message })
  }
}

// Read - lihat semua jenis layanan
const getAllJenisLayanan = async (req, res) => {
  try {
    const data = await prisma.jenisLayanan.findMany({
      include: { kualifikasi: true }
    })
    res.json(data)
  } catch (error) {
    res.status(500).json({ pesan: 'Gagal mengambil data', error: error.message })
  }
}

// Read - lihat satu jenis layanan berdasarkan id
const getJenisLayananById = async (req, res) => {
  try {
    const { id } = req.params
    const data = await prisma.jenisLayanan.findUnique({
      where: { id: parseInt(id) },
      include: { kualifikasi: true }
    })

    if (!data) {
      return res.status(404).json({ pesan: 'Jenis layanan tidak ditemukan' })
    }

    res.json(data)
  } catch (error) {
    res.status(500).json({ pesan: 'Gagal mengambil data', error: error.message })
  }
}

// Update - ubah jenis layanan (dan hitung ulang kunjungan aktif jika bobot berubah)
const updateJenisLayanan = async (req, res) => {
  try {
    const idInt = parseInt(req.params.id)
    const { namaLayanan, estimasiDurasi, bobotWaktu, bobotLokasi, kualifikasiId, templateChecklist } = req.body

    const existing = await prisma.jenisLayanan.findUnique({ where: { id: idInt } })
    if (!existing) {
      return res.status(404).json({ pesan: 'Jenis layanan tidak ditemukan' })
    }

    const bwFinal = bobotWaktu !== undefined ? bobotWaktu : existing.bobotWaktu
    const blFinal = bobotLokasi !== undefined ? bobotLokasi : existing.bobotLokasi
    const hasilValidasi = validasiBobotLayanan(bwFinal, blFinal)

    if (!hasilValidasi.valid) {
      return res.status(400).json({ pesan: hasilValidasi.pesan })
    }

    const bobotBerubah =
      Number(existing.bobotWaktu) !== hasilValidasi.bobotWaktu ||
      Number(existing.bobotLokasi) !== hasilValidasi.bobotLokasi

    const checklistBersih = normalisasiTemplateChecklist(templateChecklist)

    const data = await prisma.jenisLayanan.update({
      where: { id: idInt },
      data: {
        namaLayanan: namaLayanan !== undefined ? namaLayanan : existing.namaLayanan,
        estimasiDurasi: estimasiDurasi !== undefined ? parseInt(estimasiDurasi) : existing.estimasiDurasi,
        bobotWaktu: hasilValidasi.bobotWaktu,
        bobotLokasi: hasilValidasi.bobotLokasi,
        kualifikasiId: kualifikasiId !== undefined ? parseInt(kualifikasiId) : existing.kualifikasiId,
        ...(checklistBersih !== undefined ? { templateChecklist: checklistBersih } : {})
      },
      include: { kualifikasi: true }
    })

    if (bobotBerubah) {
      await hitungUlangKunjunganAktifByLayanan(idInt)
    }

    res.json(data)
  } catch (error) {
    res.status(500).json({ pesan: 'Gagal mengubah data', error: error.message })
  }
}

// Delete - hapus jenis layanan
const deleteJenisLayanan = async (req, res) => {
  try {
    const idInt = parseInt(req.params.id)
    if (Number.isNaN(idInt)) {
      return res.status(400).json({ pesan: 'ID jenis layanan tidak valid.' })
    }

    await prisma.jenisLayanan.delete({ where: { id: idInt } })
    res.json({ pesan: 'Jenis layanan berhasil dihapus' })
  } catch (error) {
    if (error.code === 'P2025') {
      return res.status(404).json({ pesan: 'Jenis layanan tidak ditemukan' })
    }
    if (error.code === 'P2003') {
      return res.status(400).json({ pesan: 'Jenis layanan tidak dapat dihapus karena masih digunakan pada kunjungan.' })
    }
    res.status(500).json({ pesan: 'Gagal menghapus data', error: error.message })
  }
}

module.exports = {
  createJenisLayanan,
  getAllJenisLayanan,
  getJenisLayananById,
  updateJenisLayanan,
  deleteJenisLayanan
}
