const prisma = require('../config/prisma')
const {
  STATUS_AKTIF,
  STATUS_FINAL,
  isStatusAktif,
  normalisasiTingkatUrgensi,
  tentukanKategoriPrioritas,
  pilihTitikReferensiLokasi,
  hitungDetailPrioritas,
  bandingkanPrioritasKunjungan
} = require('../utils/prioritasUtils')
const {
  formatJadwalRingkas,
  mapStatusKeJenisNotifikasi,
  formatLabelStatus,
  catatNotifikasiUser,
  catatNotifikasiSemuaAdmin
} = require('../utils/notifikasiUtils')
const { emitKunjunganUpdated } = require('../config/socket')

const SEMUA_STATUS = [...STATUS_AKTIF, ...STATUS_FINAL]

// Fungsi kecil untuk generate kode tiket acak, contoh: TKT-7X9K2M
const generateKodeTiket = () => {
  const karakter = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
  let kode = 'TKT-'
  for (let i = 0; i < 6; i++) {
    kode += karakter.charAt(Math.floor(Math.random() * karakter.length))
  }
  return kode
}

const includeRelasi = {
  klien: true,
  petugas: {
    include: {
      user: { select: { id: true, nama: true, noTelepon: true } },
      kualifikasiList: { include: { kualifikasi: true } }
    }
  },
  jenisLayanan: {
    include: { kualifikasi: true }
  }
}

// Validasi apakah petugas memiliki kualifikasi yang disyaratkan oleh jenis layanan
const validasiKualifikasiPetugas = (petugas, jenisLayanan) => {
  if (!petugas || !jenisLayanan) return { valid: true }

  const daftarKualifikasi = Array.isArray(petugas.kualifikasiList) ? petugas.kualifikasiList : []
  const cocok = daftarKualifikasi.some((kl) => kl.kualifikasiId === jenisLayanan.kualifikasiId)

  if (!cocok) {
    const namaPetugas = petugas.user?.nama || `Petugas #${petugas.id}`
    const namaKualifikasi = jenisLayanan.kualifikasi?.namaKualifikasi || `Kualifikasi #${jenisLayanan.kualifikasiId}`
    return {
      valid: false,
      pesan: `Petugas ${namaPetugas} tidak memiliki kualifikasi "${namaKualifikasi}" yang dibutuhkan untuk layanan "${jenisLayanan.namaLayanan}".`
    }
  }

  return { valid: true }
}

// Format jam lokal HH:mm untuk pesan bentrok jadwal
const formatJamLokal = (dateObj) =>
  new Date(dateObj).toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit'
  })

// Deteksi bentrok jadwal aktif untuk petugas yang sama pada rentang [mulai, mulai + estimasiDurasi]
const cekBentrokJadwalPetugas = async ({
  petugasId,
  jadwalMulai,
  estimasiDurasiMenit,
  kecualikanKunjunganId = null
}) => {
  if (!petugasId) return { bentrok: false }

  const mulaiBaru = new Date(jadwalMulai)
  if (Number.isNaN(mulaiBaru.getTime())) return { bentrok: false }

  const durasiBaru = Number(estimasiDurasiMenit) > 0 ? Number(estimasiDurasiMenit) : 60
  const selesaiBaru = new Date(mulaiBaru.getTime() + durasiBaru * 60 * 1000)

  // Ambil kunjungan aktif petugas pada jendela +- 24 jam di sekitar jadwal
  const jendelaMulai = new Date(mulaiBaru.getTime() - 24 * 60 * 60 * 1000)
  const jendelaSelesai = new Date(selesaiBaru.getTime() + 24 * 60 * 60 * 1000)

  const kunjunganLain = await prisma.kunjungan.findMany({
    where: {
      petugasId,
      status: { in: STATUS_AKTIF },
      jadwalMulai: { gte: jendelaMulai, lte: jendelaSelesai },
      ...(kecualikanKunjunganId ? { id: { not: kecualikanKunjunganId } } : {})
    },
    include: {
      klien: { select: { nama: true } },
      jenisLayanan: { select: { namaLayanan: true, estimasiDurasi: true } }
    }
  })

  for (const item of kunjunganLain) {
    const mulaiLain = new Date(item.jadwalMulai)
    const durasiLain = Number(item.jenisLayanan?.estimasiDurasi) > 0 ? Number(item.jenisLayanan.estimasiDurasi) : 60
    const selesaiLain = new Date(mulaiLain.getTime() + durasiLain * 60 * 1000)

    // Overlap jika mulaiBaru < selesaiLain DAN selesaiBaru > mulaiLain (back-to-back tepat diperbolehkan)
    if (mulaiBaru < selesaiLain && selesaiBaru > mulaiLain) {
      return {
        bentrok: true,
        konflik: {
          id: item.id,
          kodeTiket: item.kodeTiket,
          namaKlien: item.klien?.nama || '-',
          jadwalMulai: mulaiLain,
          jadwalSelesai: selesaiLain,
          estimasiDurasi: durasiLain
        },
        pesan: `Jadwal bentrok dengan kunjungan ${item.kodeTiket} (${item.klien?.nama || '-'}) pada pukul ${formatJamLokal(mulaiLain)} - ${formatJamLokal(selesaiLain)} (${durasiLain} menit).`
      }
    }
  }

  return { bentrok: false }
}

// Ambil kunjungan aktif petugas pada hari yang sama untuk menentukan titik referensi lokasi
const ambilKunjunganAktifPetugasHariSama = async (petugasId, jadwalMulai, kecualikanId = null) => {
  if (!petugasId) return []

  const tgl = new Date(jadwalMulai)
  const awalHari = new Date(tgl.getFullYear(), tgl.getMonth(), tgl.getDate(), 0, 0, 0, 0)
  const akhirHari = new Date(tgl.getFullYear(), tgl.getMonth(), tgl.getDate(), 23, 59, 59, 999)

  return prisma.kunjungan.findMany({
    where: {
      petugasId,
      status: { in: STATUS_AKTIF },
      jadwalMulai: { gte: awalHari, lte: akhirHari },
      ...(kecualikanId ? { id: { not: kecualikanId } } : {})
    },
    include: {
      klien: true,
      petugas: true
    }
  })
}

// Hitung detail prioritas dan perkaya objek kunjungan (dinamis untuk status aktif, historis untuk status final)
const perkayaKunjunganDenganPrioritas = (kunjungan, daftarReferensi = [], waktuAcuan = new Date()) => {
  const refLokasi = pilihTitikReferensiLokasi(kunjungan, daftarReferensi)
  const aktif = isStatusAktif(kunjungan.status)

  if (aktif) {
    const hasil = hitungDetailPrioritas({
      jadwalMulai: kunjungan.jadwalMulai,
      bobotWaktu: kunjungan.jenisLayanan?.bobotWaktu,
      bobotLokasi: kunjungan.jenisLayanan?.bobotLokasi,
      tingkatUrgensi: kunjungan.tingkatUrgensi,
      latKlien: kunjungan.klien?.latitude,
      lonKlien: kunjungan.klien?.longitude,
      ...refLokasi,
      waktuAcuan
    })

    const skorBerubah =
      kunjungan.skorPrioritas === null ||
      kunjungan.skorPrioritas === undefined ||
      Number(kunjungan.skorPrioritas) !== hasil.skorPrioritas

    return {
      data: {
        ...kunjungan,
        skorPrioritas: hasil.skorPrioritas,
        kategoriPrioritas: hasil.kategoriPrioritas,
        detailPrioritas: hasil.detailPrioritas
      },
      skorBaru: hasil.skorPrioritas,
      skorBerubah
    }
  }

  // Status final (selesai / gagal): pertahankan skor historis tersimpan
  const waktuHistoris = kunjungan.updatedAt || kunjungan.jadwalMulai
  const hasilHistoris = hitungDetailPrioritas({
    jadwalMulai: kunjungan.jadwalMulai,
    bobotWaktu: kunjungan.jenisLayanan?.bobotWaktu,
    bobotLokasi: kunjungan.jenisLayanan?.bobotLokasi,
    tingkatUrgensi: kunjungan.tingkatUrgensi,
    latKlien: kunjungan.klien?.latitude,
    lonKlien: kunjungan.klien?.longitude,
    ...refLokasi,
    waktuAcuan: waktuHistoris
  })

  const punyaSkorTersimpan = kunjungan.skorPrioritas !== null && kunjungan.skorPrioritas !== undefined
  const skorFinal = punyaSkorTersimpan ? Number(kunjungan.skorPrioritas) : hasilHistoris.skorPrioritas

  return {
    data: {
      ...kunjungan,
      skorPrioritas: skorFinal,
      kategoriPrioritas: tentukanKategoriPrioritas(skorFinal),
      detailPrioritas: {
        ...hasilHistoris.detailPrioritas,
        historis: true
      }
    },
    skorBaru: skorFinal,
    skorBerubah: !punyaSkorTersimpan
  }
}

const createKunjungan = async (req, res) => {
  try {
    const { klienId, petugasId, jenisLayananId, jadwalMulai, tingkatUrgensi, catatan } = req.body

    if (!klienId || !jenisLayananId || !jadwalMulai) {
      return res.status(400).json({ pesan: 'klienId, jenisLayananId, dan jadwalMulai wajib diisi.' })
    }

    const urgensiNorm = normalisasiTingkatUrgensi(tingkatUrgensi)
    if (!urgensiNorm) {
      return res.status(400).json({
        pesan: 'tingkatUrgensi tidak valid. Gunakan salah satu: rendah, sedang, atau tinggi.'
      })
    }

    const klienIdInt = parseInt(klienId)
    const jenisLayananIdInt = parseInt(jenisLayananId)
    const petugasIdInt = petugasId ? parseInt(petugasId) : null

    const [klien, jenisLayanan, petugas] = await Promise.all([
      prisma.klien.findUnique({ where: { id: klienIdInt } }),
      prisma.jenisLayanan.findUnique({
        where: { id: jenisLayananIdInt },
        include: { kualifikasi: true }
      }),
      petugasIdInt
        ? prisma.petugasProfil.findUnique({
            where: { id: petugasIdInt },
            include: {
              user: { select: { id: true, nama: true } },
              kualifikasiList: { include: { kualifikasi: true } }
            }
          })
        : Promise.resolve(null)
    ])

    if (!klien) {
      return res.status(404).json({ pesan: 'Klien tidak ditemukan' })
    }
    if (!jenisLayanan) {
      return res.status(404).json({ pesan: 'Jenis layanan tidak ditemukan' })
    }
    if (petugasIdInt && !petugas) {
      return res.status(404).json({ pesan: 'Profil petugas tidak ditemukan' })
    }

    // Validasi kecocokan kualifikasi petugas terhadap jenis layanan
    const cekKualifikasi = validasiKualifikasiPetugas(petugas, jenisLayanan)
    if (!cekKualifikasi.valid) {
      return res.status(400).json({ pesan: cekKualifikasi.pesan })
    }

    // Deteksi bentrok jadwal aktif petugas
    const cekBentrok = await cekBentrokJadwalPetugas({
      petugasId: petugasIdInt,
      jadwalMulai,
      estimasiDurasiMenit: jenisLayanan.estimasiDurasi
    })
    if (cekBentrok.bentrok) {
      return res.status(409).json({
        pesan: cekBentrok.pesan,
        konflik: cekBentrok.konflik
      })
    }

    const kunjunganHariSama = await ambilKunjunganAktifPetugasHariSama(petugasIdInt, jadwalMulai)
    const kandidat = { id: -1, petugasId: petugasIdInt, jadwalMulai, petugas, klien }
    const refLokasi = pilihTitikReferensiLokasi(kandidat, kunjunganHariSama)

    const hasil = hitungDetailPrioritas({
      jadwalMulai,
      bobotWaktu: jenisLayanan.bobotWaktu,
      bobotLokasi: jenisLayanan.bobotLokasi,
      tingkatUrgensi: urgensiNorm,
      latKlien: klien.latitude,
      lonKlien: klien.longitude,
      ...refLokasi
    })

    const templateItems = Array.isArray(jenisLayanan.templateChecklist)
      ? jenisLayanan.templateChecklist
          .map((item) => (typeof item === 'string' ? item.trim() : String(item?.label || '').trim()))
          .filter(Boolean)
          .map((label) => ({ label, selesai: false }))
      : null

    const kunjungan = await prisma.kunjungan.create({
      data: {
        klienId: klienIdInt,
        petugasId: petugasIdInt,
        jenisLayananId: jenisLayananIdInt,
        jadwalMulai: new Date(jadwalMulai),
        tingkatUrgensi: urgensiNorm,
        catatan: catatan && String(catatan).trim() ? String(catatan).trim() : null,
        ...(templateItems && templateItems.length > 0 ? { hasilChecklist: templateItems } : {}),
        kodeTiket: generateKodeTiket(),
        status: 'menunggu',
        skorPrioritas: hasil.skorPrioritas
      },
      include: includeRelasi
    })

    // Catat notifikasi pembuatan kunjungan & penugasan petugas
    const pelakuId = req.user?.id || null
    await catatNotifikasiSemuaAdmin({
      kunjunganId: kunjungan.id,
      jenisNotifikasi: 'kunjungan_dibuat',
      pesan: `Kunjungan ${kunjungan.kodeTiket} untuk ${klien.nama} (${jenisLayanan.namaLayanan}) dibuat untuk ${formatJadwalRingkas(kunjungan.jadwalMulai)}.`,
      pelakuUserId: pelakuId
    })

    if (petugas?.userId) {
      const pesanTugas = `Kunjungan ${kunjungan.kodeTiket} (${klien.nama} · ${jenisLayanan.namaLayanan}) ditugaskan ke ${petugas.user?.nama || 'Petugas'} pada ${formatJadwalRingkas(kunjungan.jadwalMulai)}.`
      await catatNotifikasiUser({
        userId: petugas.userId,
        kunjunganId: kunjungan.id,
        jenisNotifikasi: 'assignment_baru',
        pesan: pesanTugas,
        dibaca: false
      })
    }

    emitKunjunganUpdated({
      kunjunganId: kunjungan.id,
      kodeTiket: kunjungan.kodeTiket,
      action: 'created',
      petugasUserIds: petugas?.userId ? [petugas.userId] : [],
      status: kunjungan.status
    })

    res.status(201).json({
      ...kunjungan,
      skorPrioritas: hasil.skorPrioritas,
      kategoriPrioritas: hasil.kategoriPrioritas,
      detailPrioritas: hasil.detailPrioritas
    })
  } catch (error) {
    res.status(500).json({ pesan: 'Gagal membuat kunjungan', error: error.message })
  }
}

const getAllKunjungan = async (req, res) => {
  try {
    const { id: userId, role } = req.user

    let filter = {}

    if (role === 'petugas') {
      const petugasProfil = await prisma.petugasProfil.findUnique({
        where: { userId: userId }
      })

      if (!petugasProfil) {
        return res.json([])
      }

      filter = { petugasId: petugasProfil.id }
    }

    const rawData = await prisma.kunjungan.findMany({
      where: filter,
      include: includeRelasi
    })

    const waktuAcuan = new Date()
    const transaksiUpdate = []
    const hasilDiperkaya = rawData.map((item) => {
      const { data, skorBaru, skorBerubah } = perkayaKunjunganDenganPrioritas(item, rawData, waktuAcuan)
      if (skorBerubah) {
        transaksiUpdate.push(
          prisma.kunjungan.update({
            where: { id: item.id },
            data: { skorPrioritas: skorBaru }
          })
        )
      }
      return data
    })

    if (transaksiUpdate.length > 0) {
      await prisma.$transaction(transaksiUpdate)
    }

    hasilDiperkaya.sort(bandingkanPrioritasKunjungan)

    res.json(hasilDiperkaya)
  } catch (error) {
    res.status(500).json({ pesan: 'Gagal mengambil data', error: error.message })
  }
}

const getKunjunganById = async (req, res) => {
  try {
    const idInt = parseInt(req.params.id)
    if (Number.isNaN(idInt)) {
      return res.status(400).json({ pesan: 'ID kunjungan tidak valid.' })
    }

    const data = await prisma.kunjungan.findUnique({
      where: { id: idInt },
      include: includeRelasi
    })

    if (!data) {
      return res.status(404).json({ pesan: 'Kunjungan tidak ditemukan' })
    }

    // Batasi petugas agar hanya bisa melihat kunjungan yang ditugaskan kepadanya
    if (req.user?.role === 'petugas' && data.petugas?.userId !== req.user.id) {
      return res.status(403).json({
        pesan: 'Akses ditolak. Anda hanya dapat mengakses kunjungan yang ditugaskan kepada Anda.'
      })
    }

    const kunjunganHariSama = await ambilKunjunganAktifPetugasHariSama(
      data.petugasId,
      data.jadwalMulai,
      data.id
    )
    const { data: diperkaya, skorBaru, skorBerubah } = perkayaKunjunganDenganPrioritas(data, kunjunganHariSama)

    if (skorBerubah) {
      await prisma.kunjungan.update({
        where: { id: data.id },
        data: { skorPrioritas: skorBaru }
      })
    }

    res.json(diperkaya)
  } catch (error) {
    res.status(500).json({ pesan: 'Gagal mengambil data', error: error.message })
  }
}

// Endpoint khusus: cek status pakai kode tiket (tanpa perlu login/token)
const getKunjunganByTiket = async (req, res) => {
  try {
    const { kodeTiket } = req.params
    const data = await prisma.kunjungan.findUnique({
      where: { kodeTiket },
      include: includeRelasi
    })

    if (!data) {
      return res.status(404).json({ pesan: 'Kode tiket tidak ditemukan' })
    }

    const kunjunganHariSama = await ambilKunjunganAktifPetugasHariSama(
      data.petugasId,
      data.jadwalMulai,
      data.id
    )
    const { data: diperkaya } = perkayaKunjunganDenganPrioritas(data, kunjunganHariSama)

    res.json(diperkaya)
  } catch (error) {
    res.status(500).json({ pesan: 'Gagal mengambil data', error: error.message })
  }
}

// Update status kunjungan (menunggu -> dijadwalkan -> dalam_perjalanan -> tiba -> selesai/gagal)
const updateStatusKunjungan = async (req, res) => {
  try {
    const idInt = parseInt(req.params.id)
    if (Number.isNaN(idInt)) {
      return res.status(400).json({ pesan: 'ID kunjungan tidak valid.' })
    }

    const { status, alasanGagal } = req.body

    if (!status || !SEMUA_STATUS.includes(status)) {
      return res.status(400).json({
        pesan: `Status kunjungan tidak valid. Gunakan salah satu: ${SEMUA_STATUS.join(', ')}.`
      })
    }

    const alasanBersih = alasanGagal !== undefined && alasanGagal !== null ? String(alasanGagal).trim() : ''
    if (status === 'gagal' && !alasanBersih) {
      return res.status(400).json({
        pesan: 'Alasan kegagalan wajib diisi jika status kunjungan diubah menjadi gagal.'
      })
    }

    const existing = await prisma.kunjungan.findUnique({
      where: { id: idInt },
      include: includeRelasi
    })

    if (!existing) {
      return res.status(404).json({ pesan: 'Kunjungan tidak ditemukan' })
    }

    // Batasi petugas agar hanya bisa mengubah status kunjungan miliknya sendiri
    if (req.user?.role === 'petugas' && existing.petugas?.userId !== req.user.id) {
      return res.status(403).json({
        pesan: 'Akses ditolak. Anda hanya dapat memperbarui status kunjungan yang ditugaskan kepada Anda.'
      })
    }

    // Jika kunjungan final diaktifkan kembali, cek apakah bentrok dengan jadwal aktif petugas
    if (!isStatusAktif(existing.status) && isStatusAktif(status) && existing.petugasId) {
      const cekBentrok = await cekBentrokJadwalPetugas({
        petugasId: existing.petugasId,
        jadwalMulai: existing.jadwalMulai,
        estimasiDurasiMenit: existing.jenisLayanan?.estimasiDurasi,
        kecualikanKunjunganId: idInt
      })
      if (cekBentrok.bentrok) {
        return res.status(409).json({
          pesan: cekBentrok.pesan,
          konflik: cekBentrok.konflik
        })
      }
    }

    const kunjunganHariSama = await ambilKunjunganAktifPetugasHariSama(
      existing.petugasId,
      existing.jadwalMulai,
      idInt
    )

    let skorUpdate = existing.skorPrioritas
    if (isStatusAktif(status) || existing.skorPrioritas === null) {
      const refLokasi = pilihTitikReferensiLokasi(existing, kunjunganHariSama)
      const hasil = hitungDetailPrioritas({
        jadwalMulai: existing.jadwalMulai,
        bobotWaktu: existing.jenisLayanan.bobotWaktu,
        bobotLokasi: existing.jenisLayanan.bobotLokasi,
        tingkatUrgensi: existing.tingkatUrgensi,
        latKlien: existing.klien?.latitude,
        lonKlien: existing.klien?.longitude,
        ...refLokasi
      })
      skorUpdate = hasil.skorPrioritas
    }

    const updated = await prisma.kunjungan.update({
      where: { id: idInt },
      data: {
        status,
        alasanGagal: status === 'gagal' ? alasanBersih : null,
        skorPrioritas: skorUpdate
      },
      include: includeRelasi
    })

    // Catat notifikasi perubahan status / kegagalan
    if (status !== existing.status || (status === 'gagal' && alasanBersih !== existing.alasanGagal)) {
      const pelakuId = req.user?.id || null
      const jenisNotif = mapStatusKeJenisNotifikasi(status)
      const namaKlien = existing.klien?.nama || '-'
      const pesanStatus =
        status === 'gagal'
          ? `Kunjungan ${updated.kodeTiket} (${namaKlien}) gagal — Alasan: ${alasanBersih}.`
          : `Status kunjungan ${updated.kodeTiket} (${namaKlien}) diubah menjadi ${formatLabelStatus(status)}.`

      await catatNotifikasiSemuaAdmin({
        kunjunganId: updated.id,
        jenisNotifikasi: jenisNotif,
        pesan: pesanStatus,
        pelakuUserId: pelakuId
      })

      // Jika admin mengubah status pada kunjungan petugas, beri tahu petugas terkait
      if (req.user?.role === 'admin' && existing.petugas?.userId) {
        await catatNotifikasiUser({
          userId: existing.petugas.userId,
          kunjunganId: updated.id,
          jenisNotifikasi: jenisNotif,
          pesan: pesanStatus,
          dibaca: false
        })
      }
    }

    const { data: diperkaya } = perkayaKunjunganDenganPrioritas(updated, kunjunganHariSama)
    emitKunjunganUpdated({
      kunjunganId: updated.id,
      kodeTiket: updated.kodeTiket,
      action: 'status_updated',
      petugasUserIds: updated.petugas?.userId ? [updated.petugas.userId] : [],
      status: updated.status
    })
    res.json(diperkaya)
  } catch (error) {
    res.status(500).json({ pesan: 'Gagal mengubah status', error: error.message })
  }
}

// Update progres checklist hasil kunjungan (dipakai petugas atau admin)
const updateChecklistKunjungan = async (req, res) => {
  try {
    const idInt = parseInt(req.params.id)
    if (Number.isNaN(idInt)) {
      return res.status(400).json({ pesan: 'ID kunjungan tidak valid.' })
    }

    const { hasilChecklist } = req.body
    if (!Array.isArray(hasilChecklist)) {
      return res.status(400).json({ pesan: 'hasilChecklist harus berupa array item checklist.' })
    }

    const existing = await prisma.kunjungan.findUnique({
      where: { id: idInt },
      include: includeRelasi
    })

    if (!existing) {
      return res.status(404).json({ pesan: 'Kunjungan tidak ditemukan' })
    }

    if (req.user?.role === 'petugas' && existing.petugas?.userId !== req.user.id) {
      return res.status(403).json({
        pesan: 'Akses ditolak. Anda hanya dapat mengisi checklist pada kunjungan milik Anda.'
      })
    }

    const checklistBersih = hasilChecklist
      .map((item) => ({
        label: String(item?.label || '').trim(),
        selesai: Boolean(item?.selesai)
      }))
      .filter((item) => item.label.length > 0)

    const updated = await prisma.kunjungan.update({
      where: { id: idInt },
      data: { hasilChecklist: checklistBersih },
      include: includeRelasi
    })

    const kunjunganHariSama = await ambilKunjunganAktifPetugasHariSama(
      updated.petugasId,
      updated.jadwalMulai,
      idInt
    )
    const { data: diperkaya } = perkayaKunjunganDenganPrioritas(updated, kunjunganHariSama)

    emitKunjunganUpdated({
      kunjunganId: updated.id,
      kodeTiket: updated.kodeTiket,
      action: 'checklist_updated',
      petugasUserIds: updated.petugas?.userId ? [updated.petugas.userId] : [],
      status: updated.status
    })

    res.json(diperkaya)
  } catch (error) {
    res.status(500).json({ pesan: 'Gagal menyimpan checklist kunjungan', error: error.message })
  }
}

// Update detail kunjungan (reschedule, ganti petugas, layanan, urgensi, catatan) + validasi kualifikasi & bentrok + hitung ulang skor
const updateKunjungan = async (req, res) => {
  try {
    const idInt = parseInt(req.params.id)
    if (Number.isNaN(idInt)) {
      return res.status(400).json({ pesan: 'ID kunjungan tidak valid.' })
    }

    const { petugasId, jenisLayananId, jadwalMulai, tingkatUrgensi, catatan } = req.body

    const existing = await prisma.kunjungan.findUnique({
      where: { id: idInt },
      include: includeRelasi
    })

    if (!existing) {
      return res.status(404).json({ pesan: 'Kunjungan tidak ditemukan' })
    }

    let urgensiFinal = existing.tingkatUrgensi
    if (tingkatUrgensi !== undefined) {
      const urgensiNorm = normalisasiTingkatUrgensi(tingkatUrgensi)
      if (!urgensiNorm) {
        return res.status(400).json({
          pesan: 'tingkatUrgensi tidak valid. Gunakan salah satu: rendah, sedang, atau tinggi.'
        })
      }
      urgensiFinal = urgensiNorm
    }

    const petugasIdFinal =
      petugasId !== undefined ? (petugasId ? parseInt(petugasId) : null) : existing.petugasId
    const jenisLayananIdFinal =
      jenisLayananId !== undefined ? parseInt(jenisLayananId) : existing.jenisLayananId
    const jadwalFinal = jadwalMulai ? new Date(jadwalMulai) : existing.jadwalMulai
    const catatanFinal =
      catatan !== undefined ? (catatan && String(catatan).trim() ? String(catatan).trim() : null) : existing.catatan

    const [jenisLayananBaru, petugasBaru] = await Promise.all([
      jenisLayananIdFinal !== existing.jenisLayananId
        ? prisma.jenisLayanan.findUnique({
            where: { id: jenisLayananIdFinal },
            include: { kualifikasi: true }
          })
        : Promise.resolve(existing.jenisLayanan),
      petugasIdFinal !== existing.petugasId
        ? petugasIdFinal
          ? prisma.petugasProfil.findUnique({
              where: { id: petugasIdFinal },
              include: {
                user: { select: { id: true, nama: true } },
                kualifikasiList: { include: { kualifikasi: true } }
              }
            })
          : Promise.resolve(null)
        : Promise.resolve(existing.petugas)
    ])

    if (!jenisLayananBaru) {
      return res.status(404).json({ pesan: 'Jenis layanan tidak ditemukan' })
    }
    if (petugasIdFinal && !petugasBaru) {
      return res.status(404).json({ pesan: 'Profil petugas tidak ditemukan' })
    }

    // Validasi kecocokan kualifikasi petugas terhadap jenis layanan
    const cekKualifikasi = validasiKualifikasiPetugas(petugasBaru, jenisLayananBaru)
    if (!cekKualifikasi.valid) {
      return res.status(400).json({ pesan: cekKualifikasi.pesan })
    }

    // Deteksi bentrok jadwal jika kunjungan masih aktif & memiliki petugas
    if (isStatusAktif(existing.status) && petugasIdFinal) {
      const cekBentrok = await cekBentrokJadwalPetugas({
        petugasId: petugasIdFinal,
        jadwalMulai: jadwalFinal,
        estimasiDurasiMenit: jenisLayananBaru.estimasiDurasi,
        kecualikanKunjunganId: idInt
      })
      if (cekBentrok.bentrok) {
        return res.status(409).json({
          pesan: cekBentrok.pesan,
          konflik: cekBentrok.konflik
        })
      }
    }

    const kunjunganHariSama = await ambilKunjunganAktifPetugasHariSama(petugasIdFinal, jadwalFinal, idInt)
    const kandidat = {
      id: idInt,
      petugasId: petugasIdFinal,
      jadwalMulai: jadwalFinal,
      petugas: petugasBaru,
      klien: existing.klien
    }
    const refLokasi = pilihTitikReferensiLokasi(kandidat, kunjunganHariSama)

    const hasil = hitungDetailPrioritas({
      jadwalMulai: jadwalFinal,
      bobotWaktu: jenisLayananBaru.bobotWaktu,
      bobotLokasi: jenisLayananBaru.bobotLokasi,
      tingkatUrgensi: urgensiFinal,
      latKlien: existing.klien?.latitude,
      lonKlien: existing.klien?.longitude,
      ...refLokasi
    })

    const updated = await prisma.kunjungan.update({
      where: { id: idInt },
      data: {
        petugasId: petugasIdFinal,
        jenisLayananId: jenisLayananIdFinal,
        jadwalMulai: jadwalFinal,
        tingkatUrgensi: urgensiFinal,
        catatan: catatanFinal,
        skorPrioritas: hasil.skorPrioritas
      },
      include: includeRelasi
    })

    // Catat notifikasi untuk reassignment petugas, reschedule jadwal, atau pembaruan detail
    const pelakuId = req.user?.id || null
    const namaKlien = existing.klien?.nama || '-'
    const petugasBerubah = petugasIdFinal !== existing.petugasId
    const jadwalBerubah = new Date(jadwalFinal).getTime() !== new Date(existing.jadwalMulai).getTime()

    if (petugasBerubah && petugasBaru?.userId) {
      const pesanAssign = `Kunjungan ${updated.kodeTiket} (${namaKlien}) ditugaskan ke ${petugasBaru.user?.nama || 'Petugas'} untuk ${formatJadwalRingkas(jadwalFinal)}.`
      await catatNotifikasiSemuaAdmin({
        kunjunganId: updated.id,
        jenisNotifikasi: 'assignment_baru',
        pesan: pesanAssign,
        pelakuUserId: pelakuId
      })
      await catatNotifikasiUser({
        userId: petugasBaru.userId,
        kunjunganId: updated.id,
        jenisNotifikasi: 'assignment_baru',
        pesan: pesanAssign,
        dibaca: false
      })
    }

    if (jadwalBerubah) {
      const pesanJadwal = `Jadwal kunjungan ${updated.kodeTiket} (${namaKlien}) diubah ke ${formatJadwalRingkas(jadwalFinal)}.`
      await catatNotifikasiSemuaAdmin({
        kunjunganId: updated.id,
        jenisNotifikasi: 'reschedule_jadwal',
        pesan: pesanJadwal,
        pelakuUserId: pelakuId
      })
      if (petugasBaru?.userId) {
        await catatNotifikasiUser({
          userId: petugasBaru.userId,
          kunjunganId: updated.id,
          jenisNotifikasi: 'reschedule_jadwal',
          pesan: pesanJadwal,
          dibaca: false
        })
      }
    }

    if (!petugasBerubah && !jadwalBerubah) {
      await catatNotifikasiSemuaAdmin({
        kunjunganId: updated.id,
        jenisNotifikasi: 'kunjungan_diperbarui',
        pesan: `Detail kunjungan ${updated.kodeTiket} (${namaKlien}) diperbarui.`,
        pelakuUserId: pelakuId
      })
    }

    const { data: diperkaya } = perkayaKunjunganDenganPrioritas(updated, kunjunganHariSama)
    emitKunjunganUpdated({
      kunjunganId: updated.id,
      kodeTiket: updated.kodeTiket,
      action: 'updated',
      petugasUserIds: [existing.petugas?.userId, updated.petugas?.userId].filter(Boolean),
      status: updated.status
    })
    res.json(diperkaya)
  } catch (error) {
    res.status(500).json({ pesan: 'Gagal mengubah data', error: error.message })
  }
}

const deleteKunjungan = async (req, res) => {
  try {
    const idInt = parseInt(req.params.id)
    if (Number.isNaN(idInt)) {
      return res.status(400).json({ pesan: 'ID kunjungan tidak valid.' })
    }

    const existing = await prisma.kunjungan.findUnique({
      where: { id: idInt },
      include: { petugas: { select: { userId: true } } }
    })
    if (!existing) {
      return res.status(404).json({ pesan: 'Kunjungan tidak ditemukan' })
    }

    await prisma.kunjungan.delete({ where: { id: idInt } })
    emitKunjunganUpdated({
      kunjunganId: idInt,
      kodeTiket: existing.kodeTiket,
      action: 'deleted',
      petugasUserIds: existing.petugas?.userId ? [existing.petugas.userId] : []
    })
    res.json({ pesan: 'Kunjungan berhasil dihapus' })
  } catch (error) {
    if (error.code === 'P2025') {
      return res.status(404).json({ pesan: 'Kunjungan tidak ditemukan' })
    }
    res.status(500).json({ pesan: 'Gagal menghapus data', error: error.message })
  }
}

module.exports = {
  createKunjungan,
  getAllKunjungan,
  getKunjunganById,
  getKunjunganByTiket,
  updateStatusKunjungan,
  updateChecklistKunjungan,
  updateKunjungan,
  deleteKunjungan
}
