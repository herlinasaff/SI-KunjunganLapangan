import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import Navbar from '../components/Navbar'
import {
  getAllKunjungan,
  createKunjungan,
  updateKunjungan,
  deleteKunjungan,
  updateStatusKunjungan,
  updateChecklistKunjungan,
} from '../services/kunjunganService'
import { getAllKlien, getAllPetugas, getAllJenisLayanan } from '../services/masterDataService'
import { getRiwayatKunjungan } from '../services/notifikasiService'
import { createAuthSocket } from '../services/socket'
import {
  getPrioritasInfo,
  getUrgensiInfo,
  hitungPratinjauPrioritas,
  formatSelisihWaktu,
} from '../utils/prioritasHelper'
import {
  ALASAN_GAGAL_OPSI,
  formatStatusLabel,
  formatRentangJam,
  formatTanggalJam,
  toLocalDateAndTime,
  filterPetugasSesuaiLayanan,
  deteksiBentrokLokal,
  getNotifikasiStyle,
} from '../utils/kunjunganHelper'
import '../styles/Sambang.css'
import './DaftarKunjungan.css'

function DaftarKunjungan() {
  const location = useLocation()
  const searchInputRef = useRef(null)

  const user = JSON.parse(localStorage.getItem('user') || 'null')
  const isAdmin = user?.role === 'admin'

  const [kunjunganList, setKunjunganList] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  // Master data for filters & modals
  const [klienList, setKlienList] = useState([])
  const [petugasList, setPetugasList] = useState([])
  const [layananList, setLayananList] = useState([])

  // Filters state
  const [searchQuery, setSearchQuery] = useState('')
  const [filterStatus, setFilterStatus] = useState('')
  const [filterPetugas, setFilterPetugas] = useState('')
  const [filterPrioritas, setFilterPrioritas] = useState('')
  const [filterLayanan, setFilterLayanan] = useState('')

  // Side Panel / Drawer State
  const [selectedDetail, setSelectedDetail] = useState(null)
  const [dismissedNotifKey, setDismissedNotifKey] = useState(null)
  const [riwayatList, setRiwayatList] = useState([])
  const [loadingRiwayat, setLoadingRiwayat] = useState(false)
  const [riwayatRefreshKey, setRiwayatRefreshKey] = useState(0)
  const [checklistOverride, setChecklistOverride] = useState({ visitId: null, items: [] })
  const [savingChecklist, setSavingChecklist] = useState(false)
  const [checklistNotice, setChecklistNotice] = useState('')

  // Modal Buat Kunjungan State
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [formKlienId, setFormKlienId] = useState('')
  const [formLayananId, setFormLayananId] = useState('')
  const [formPetugasId, setFormPetugasId] = useState('')
  const [formTanggal, setFormTanggal] = useState('')
  const [formWaktu, setFormWaktu] = useState('')
  const [formUrgensi, setFormUrgensi] = useState('sedang')
  const [formCatatan, setFormCatatan] = useState('')
  const [createError, setCreateError] = useState('')
  const [submittingCreate, setSubmittingCreate] = useState(false)

  // Modal Edit / Reschedule Kunjungan State
  const [showEditModal, setShowEditModal] = useState(false)
  const [editLayananId, setEditLayananId] = useState('')
  const [editPetugasId, setEditPetugasId] = useState('')
  const [editTanggal, setEditTanggal] = useState('')
  const [editWaktu, setEditWaktu] = useState('')
  const [editUrgensi, setEditUrgensi] = useState('sedang')
  const [editCatatan, setEditCatatan] = useState('')
  const [editError, setEditError] = useState('')
  const [submittingEdit, setSubmittingEdit] = useState(false)
  const [deletingVisit, setDeletingVisit] = useState(false)

  // Modal Status Update State
  const [showStatusModal, setShowStatusModal] = useState(false)
  const [statusToUpdate, setStatusToUpdate] = useState('')
  const [alasanPreset, setAlasanPreset] = useState('')
  const [alasanDetail, setAlasanDetail] = useState('')
  const [statusError, setStatusError] = useState('')
  const [updatingStatus, setUpdatingStatus] = useState(false)

  const muatUlangData = async () => {
    try {
      setError('')
      const [kunjungan, klien, petugas, layanan] = await Promise.all([
        getAllKunjungan(),
        getAllKlien(),
        getAllPetugas(),
        getAllJenisLayanan(),
      ])
      setKunjunganList(kunjungan || [])
      setKlienList(klien || [])
      setPetugasList(petugas || [])
      setLayananList(layanan || [])
    } catch {
      setError('Gagal memuat data kunjungan.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let aktif = true
    const muatAwal = async () => {
      try {
        const [kunjungan, klien, petugas, layanan] = await Promise.all([
          getAllKunjungan(),
          getAllKlien(),
          getAllPetugas(),
          getAllJenisLayanan(),
        ])
        if (!aktif) return
        setKunjunganList(kunjungan || [])
        setKlienList(klien || [])
        setPetugasList(petugas || [])
        setLayananList(layanan || [])
      } catch {
        if (aktif) setError('Gagal memuat data kunjungan.')
      } finally {
        if (aktif) setLoading(false)
      }
    }
    muatAwal()

    const socket = createAuthSocket()
    socket.on('kunjungan:updated', () => {
      if (!aktif) return
      muatAwal()
      setRiwayatRefreshKey((k) => k + 1)
    })

    return () => {
      aktif = false
      socket.disconnect()
    }
  }, [])

  useEffect(() => {
    if (location.state?.focusSearch && searchInputRef.current) {
      searchInputRef.current.focus()
    }
  }, [location.state])

  // Sinkronkan objek selectedDetail dengan data terbaru dari kunjunganList (termasuk saat update real-time)
  const selectedFresh = selectedDetail
    ? kunjunganList.find((k) => k.id === selectedDetail.id) || selectedDetail
    : null

  const notifOpenKey = location.state?.openKunjunganId
    ? `${location.state.openKunjunganId}-${location.state.notifId || ''}`
    : null
  const activeDetail =
    selectedFresh ||
    (notifOpenKey && dismissedNotifKey !== notifOpenKey
      ? kunjunganList.find((k) => k.id === location.state.openKunjunganId) || null
      : null)

  const tutupDrawer = () => {
    setSelectedDetail(null)
    setChecklistNotice('')
    if (notifOpenKey) {
      setDismissedNotifKey(notifOpenKey)
    }
  }

  // Derivasi daftar checklist untuk kunjungan aktif di drawer (hasil tersimpan atau template layanan)
  const baseChecklistItems = activeDetail
    ? Array.isArray(activeDetail.hasilChecklist) && activeDetail.hasilChecklist.length > 0
      ? activeDetail.hasilChecklist
      : Array.isArray(activeDetail.jenisLayanan?.templateChecklist)
        ? activeDetail.jenisLayanan.templateChecklist.map((label) => ({
            label: typeof label === 'string' ? label : String(label?.label || ''),
            selesai: false,
          }))
        : []
    : []

  const activeChecklistItems =
    activeDetail && checklistOverride.visitId === activeDetail.id
      ? checklistOverride.items
      : baseChecklistItems

  const handleToggleChecklistItem = (index) => {
    if (!activeDetail) return
    setChecklistNotice('')
    const updatedItems = activeChecklistItems.map((item, idx) =>
      idx === index ? { ...item, selesai: !item.selesai } : item
    )
    setChecklistOverride({ visitId: activeDetail.id, items: updatedItems })
  }

  const handleSimpanChecklist = async () => {
    if (!activeDetail) return
    setSavingChecklist(true)
    setChecklistNotice('')
    try {
      const updated = await updateChecklistKunjungan(activeDetail.id, activeChecklistItems)
      setSelectedDetail(updated)
      setChecklistOverride({ visitId: updated.id, items: updated.hasilChecklist || [] })
      setChecklistNotice('Progres checklist berhasil disimpan.')
      await muatUlangData()
    } catch (err) {
      alert(err.response?.data?.pesan || 'Gagal menyimpan checklist.')
    } finally {
      setSavingChecklist(false)
    }
  }

  const handleExportCsv = () => {
    const escapeCsv = (val) => {
      const str = String(val ?? '')
      if (/[",\n\r]/.test(str)) {
        return `"${str.replace(/"/g, '""')}"`
      }
      return str
    }

    const headers = [
      'Kode Tiket',
      'Nama Klien',
      'No Telepon',
      'Alamat',
      'Jenis Layanan',
      'Petugas',
      'Jadwal Mulai',
      'Status',
      'Kategori Prioritas',
      'Skor Prioritas',
      'Tingkat Urgensi',
      'Progres Checklist',
      'Catatan',
      'Alasan Gagal',
    ]

    const rows = filteredList.map((k) => {
      const prio = getPrioritasInfo(k)
      const urg = getUrgensiInfo(k.tingkatUrgensi)
      const cl = Array.isArray(k.hasilChecklist) ? k.hasilChecklist : []
      const clText =
        cl.length > 0 ? `${cl.filter((c) => c.selesai).length}/${cl.length}` : '-'

      return [
        k.kodeTiket,
        k.klien?.nama || '-',
        k.klien?.noTelepon || '-',
        k.klien?.alamat || '-',
        k.jenisLayanan?.namaLayanan || '-',
        k.petugas?.user?.nama || 'Belum Ditugaskan',
        formatTanggalJam(k.jadwalMulai),
        formatStatusLabel(k.status),
        prio.label,
        prio.skorTeks,
        urg.label,
        clText,
        k.catatan || '',
        k.alasanGagal || '',
      ]
    })

    const csvContent =
      '\uFEFF' + [headers, ...rows].map((row) => row.map(escapeCsv).join(',')).join('\r\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    const tgl = new Date().toISOString().slice(0, 10)
    link.href = url
    link.setAttribute('download', `laporan-kunjungan-${tgl}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  // Muat kronologi riwayat nyata dari tabel notifikasi saat Drawer dibuka/diperbarui
  const activeDetailId = activeDetail?.id || null
  useEffect(() => {
    if (!activeDetailId) return undefined
    let aktif = true
    const ambilRiwayat = async () => {
      try {
        const data = await getRiwayatKunjungan(activeDetailId)
        if (aktif) setRiwayatList(data || [])
      } catch {
        if (aktif) setRiwayatList([])
      } finally {
        if (aktif) setLoadingRiwayat(false)
      }
    }
    ambilRiwayat()
    return () => {
      aktif = false
    }
  }, [activeDetailId, riwayatRefreshKey])

  const focusSearchBox = () => {
    searchInputRef.current?.focus()
    searchInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  const activeFilterCount = [filterStatus, filterPetugas, filterPrioritas, filterLayanan].filter(Boolean).length

  const handleResetFilters = () => {
    setSearchQuery('')
    setFilterStatus('')
    setFilterPetugas('')
    setFilterPrioritas('')
    setFilterLayanan('')
  }

  const filteredList = kunjunganList.filter((k) => {
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase()
      const matchTiket = k.kodeTiket?.toLowerCase().includes(q)
      const matchKlien = k.klien?.nama?.toLowerCase().includes(q)
      const matchPetugas = k.petugas?.user?.nama?.toLowerCase().includes(q)
      if (!matchTiket && !matchKlien && !matchPetugas) return false
    }

    if (filterStatus && k.status !== filterStatus) return false
    if (filterPetugas && String(k.petugasId) !== filterPetugas) return false
    if (filterLayanan && String(k.jenisLayananId) !== filterLayanan) return false

    if (filterPrioritas) {
      const { kategori } = getPrioritasInfo(k)
      if (kategori !== filterPrioritas) return false
    }

    return true
  })

  // Layanan & Petugas tersaring kualifikasi untuk Modal Buat
  const layananTerpilihBuat = layananList.find((l) => String(l.id) === String(formLayananId)) || null
  const petugasCocokBuat = filterPetugasSesuaiLayanan(petugasList, layananTerpilihBuat)
  const bentrokBuat = deteksiBentrokLokal({
    kunjunganList,
    petugasId: formPetugasId,
    tanggal: formTanggal,
    waktu: formWaktu,
    estimasiDurasiMenit: layananTerpilihBuat?.estimasiDurasi,
  })

  const handleFormLayananChange = (newId) => {
    setFormLayananId(newId)
    setCreateError('')
    if (formPetugasId) {
      const layananBaru = layananList.find((l) => String(l.id) === String(newId))
      const cocok = filterPetugasSesuaiLayanan(petugasList, layananBaru)
      if (!cocok.some((p) => String(p.id) === String(formPetugasId))) {
        setFormPetugasId('')
      }
    }
  }

  // Layanan & Petugas tersaring kualifikasi untuk Modal Edit
  const layananTerpilihEdit = layananList.find((l) => String(l.id) === String(editLayananId)) || null
  const petugasCocokEdit = filterPetugasSesuaiLayanan(petugasList, layananTerpilihEdit)
  const bentrokEdit = deteksiBentrokLokal({
    kunjunganList,
    petugasId: editPetugasId,
    tanggal: editTanggal,
    waktu: editWaktu,
    estimasiDurasiMenit: layananTerpilihEdit?.estimasiDurasi,
    kecualikanId: activeDetail?.id || null,
  })

  const handleEditLayananChange = (newId) => {
    setEditLayananId(newId)
    setEditError('')
    if (editPetugasId) {
      const layananBaru = layananList.find((l) => String(l.id) === String(newId))
      const cocok = filterPetugasSesuaiLayanan(petugasList, layananBaru)
      if (!cocok.some((p) => String(p.id) === String(editPetugasId))) {
        setEditPetugasId('')
      }
    }
  }

  const handleCreateSubmit = async (e) => {
    e.preventDefault()
    setCreateError('')
    if (!formKlienId || !formLayananId || !formTanggal || !formWaktu) {
      setCreateError('Mohon lengkapi semua bidang yang wajib diisi (*).')
      return
    }

    setSubmittingCreate(true)
    try {
      const combinedDateTime = new Date(`${formTanggal}T${formWaktu}`).toISOString()
      await createKunjungan({
        klienId: parseInt(formKlienId),
        jenisLayananId: parseInt(formLayananId),
        petugasId: formPetugasId ? parseInt(formPetugasId) : null,
        jadwalMulai: combinedDateTime,
        tingkatUrgensi: formUrgensi,
        catatan: formCatatan.trim() || null,
      })

      setShowCreateModal(false)
      setFormKlienId('')
      setFormLayananId('')
      setFormPetugasId('')
      setFormTanggal('')
      setFormWaktu('')
      setFormUrgensi('sedang')
      setFormCatatan('')
      setCreateError('')
      await muatUlangData()
    } catch (err) {
      setCreateError(err.response?.data?.pesan || 'Gagal membuat kunjungan baru.')
    } finally {
      setSubmittingCreate(false)
    }
  }

  const bukaModalEdit = (kunjungan) => {
    const { tanggal, waktu } = toLocalDateAndTime(kunjungan.jadwalMulai)
    setEditLayananId(String(kunjungan.jenisLayananId || ''))
    setEditPetugasId(kunjungan.petugasId ? String(kunjungan.petugasId) : '')
    setEditTanggal(tanggal)
    setEditWaktu(waktu)
    setEditUrgensi(kunjungan.tingkatUrgensi || 'sedang')
    setEditCatatan(kunjungan.catatan || '')
    setEditError('')
    setShowEditModal(true)
  }

  const handleEditSubmit = async (e) => {
    e.preventDefault()
    if (!activeDetail) return
    setEditError('')

    if (!editLayananId || !editTanggal || !editWaktu) {
      setEditError('Jenis layanan, tanggal, dan waktu wajib diisi.')
      return
    }

    setSubmittingEdit(true)
    try {
      const combinedDateTime = new Date(`${editTanggal}T${editWaktu}`).toISOString()
      const updated = await updateKunjungan(activeDetail.id, {
        jenisLayananId: parseInt(editLayananId),
        petugasId: editPetugasId ? parseInt(editPetugasId) : null,
        jadwalMulai: combinedDateTime,
        tingkatUrgensi: editUrgensi,
        catatan: editCatatan.trim() || null,
      })

      setShowEditModal(false)
      setSelectedDetail(updated)
      setRiwayatRefreshKey((k) => k + 1)
      await muatUlangData()
    } catch (err) {
      setEditError(err.response?.data?.pesan || 'Gagal menyimpan perubahan jadwal kunjungan.')
    } finally {
      setSubmittingEdit(false)
    }
  }

  const handleDeleteVisit = async () => {
    if (!activeDetail) return
    if (!confirm(`Yakin ingin menghapus kunjungan ${activeDetail.kodeTiket} (${activeDetail.klien?.nama || '-'})?`)) {
      return
    }

    setDeletingVisit(true)
    try {
      await deleteKunjungan(activeDetail.id)
      tutupDrawer()
      await muatUlangData()
    } catch (err) {
      alert(err.response?.data?.pesan || 'Gagal menghapus kunjungan.')
    } finally {
      setDeletingVisit(false)
    }
  }

  const bukaModalStatus = (kunjungan) => {
    setStatusToUpdate(kunjungan.status)
    setStatusError('')
    if (kunjungan.status === 'gagal' && kunjungan.alasanGagal) {
      if (ALASAN_GAGAL_OPSI.includes(kunjungan.alasanGagal)) {
        setAlasanPreset(kunjungan.alasanGagal)
        setAlasanDetail('')
      } else {
        setAlasanPreset('Lainnya')
        setAlasanDetail(kunjungan.alasanGagal)
      }
    } else {
      setAlasanPreset('')
      setAlasanDetail('')
    }
    setShowStatusModal(true)
  }

  const handleUpdateStatusSubmit = async (e) => {
    e.preventDefault()
    if (!activeDetail || !statusToUpdate) return

    let alasanFinal = null
    if (statusToUpdate === 'gagal') {
      alasanFinal =
        alasanPreset === 'Lainnya'
          ? alasanDetail.trim()
          : [alasanPreset, alasanDetail.trim()].filter(Boolean).join(' — ')
      if (!alasanFinal) {
        setStatusError('Mohon pilih atau tuliskan alasan kegagalan kunjungan.')
        return
      }
    }

    setStatusError('')
    setUpdatingStatus(true)
    try {
      const updated = await updateStatusKunjungan(activeDetail.id, statusToUpdate, alasanFinal)
      setShowStatusModal(false)
      setSelectedDetail(updated || { ...activeDetail, status: statusToUpdate, alasanGagal: alasanFinal })
      setRiwayatRefreshKey((k) => k + 1)
      await muatUlangData()
    } catch (err) {
      setStatusError(err.response?.data?.pesan || 'Gagal mengupdate status.')
    } finally {
      setUpdatingStatus(false)
    }
  }

  const pratinjauPrioritasBuat = hitungPratinjauPrioritas({
    tanggal: formTanggal,
    waktu: formWaktu,
    jenisLayanan: layananTerpilihBuat,
    klien: klienList.find((k) => String(k.id) === String(formKlienId)),
    petugas: petugasList.find((p) => String(p.id) === String(formPetugasId)),
    tingkatUrgensi: formUrgensi,
  })

  const pratinjauPrioritasEdit = activeDetail
    ? hitungPratinjauPrioritas({
        tanggal: editTanggal,
        waktu: editWaktu,
        jenisLayanan: layananTerpilihEdit,
        klien: activeDetail.klien,
        petugas: petugasList.find((p) => String(p.id) === String(editPetugasId)),
        tingkatUrgensi: editUrgensi,
      })
    : null

  const selectedPrio = activeDetail ? getPrioritasInfo(activeDetail) : null
  const selectedUrgensi = activeDetail ? getUrgensiInfo(activeDetail.tingkatUrgensi) : null
  const selectedDetailSkor = activeDetail?.detailPrioritas || null

  return (
    <div className="daftar-kunjungan-page">
      <Navbar onOpenSearch={focusSearchBox} />

      <main className="daftar-content-container">
        {/* Back Link */}
        <div className="daftar-back-row">
          <Link to="/dashboard" className="daftar-back-link">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M19 12H5m7 7-7-7 7-7" />
            </svg>
            <span>Kembali ke Dashboard</span>
          </Link>
        </div>

        {/* Page Header */}
        <div className="daftar-header-row">
          <div className="daftar-titles">
            <h1 className="daftar-title">Daftar Kunjungan</h1>
            <p className="daftar-subtitle">Kelola seluruh jadwal kunjungan lapangan berdasarkan urutan prioritas.</p>
          </div>

          {isAdmin && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={filteredList.length === 0}
                className="sambang-btn sambang-btn-secondary"
              >
                <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="7 10 12 15 17 10" />
                  <line x1="12" y1="15" x2="12" y2="3" />
                </svg>
                <span>Export CSV</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setCreateError('')
                  setShowCreateModal(true)
                }}
                className="sambang-btn sambang-btn-primary"
              >
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                  <line x1="12" y1="5" x2="12" y2="19" />
                  <line x1="5" y1="12" x2="19" y2="12" />
                </svg>
                <span>Buat Kunjungan</span>
              </button>
            </div>
          )}
        </div>

        {error && <p className="sambang-error">{error}</p>}

        {/* Filter Bar */}
        <section className="daftar-filter-card sambang-card">
          <div className="filter-search-box sambang-field-wrap">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari kode tiket, nama klien, atau nama petugas..."
            />
          </div>

          <div className="filter-dropdowns-row">
            <div className="filter-select-wrap">
              <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
                <option value="">Status</option>
                <option value="menunggu">Menunggu</option>
                <option value="dijadwalkan">Dijadwalkan</option>
                <option value="dalam_perjalanan">Dalam Perjalanan</option>
                <option value="tiba">Tiba di Lokasi</option>
                <option value="selesai">Selesai</option>
                <option value="gagal">Gagal</option>
              </select>
            </div>

            {isAdmin && (
              <div className="filter-select-wrap">
                <select value={filterPetugas} onChange={(e) => setFilterPetugas(e.target.value)}>
                  <option value="">Petugas</option>
                  {petugasList.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.user?.nama}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="filter-select-wrap">
              <select value={filterPrioritas} onChange={(e) => setFilterPrioritas(e.target.value)}>
                <option value="">Prioritas</option>
                <option value="Tinggi">Tinggi</option>
                <option value="Sedang">Sedang</option>
                <option value="Rendah">Rendah</option>
              </select>
            </div>

            <div className="filter-select-wrap">
              <select value={filterLayanan} onChange={(e) => setFilterLayanan(e.target.value)}>
                <option value="">Jenis Layanan</option>
                {layananList.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.namaLayanan}
                  </option>
                ))}
              </select>
            </div>

            {activeFilterCount > 0 && (
              <span className="active-filter-badge">{activeFilterCount} filter aktif</span>
            )}

            {(activeFilterCount > 0 || searchQuery) && (
              <button type="button" onClick={handleResetFilters} className="filter-reset-btn">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2">
                  <polyline points="1 4 1 10 7 10" />
                  <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10" />
                </svg>
                <span>Reset</span>
              </button>
            )}
          </div>
        </section>

        {/* Table */}
        <section className="sambang-table-wrap">
          <table className="sambang-table">
            <thead>
              <tr>
                <th>No</th>
                <th>Kode Tiket</th>
                <th>Nama Klien</th>
                <th>Jenis Layanan</th>
                <th>Petugas</th>
                <th>Tanggal &amp; Waktu</th>
                <th>Status</th>
                <th>Prioritas</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="9" style={{ textAlign: 'center', padding: '32px' }}>
                    Memuat data kunjungan...
                  </td>
                </tr>
              ) : (
                filteredList.map((k, idx) => {
                  const prio = getPrioritasInfo(k)
                  return (
                    <tr
                      key={k.id}
                      onClick={() => {
                        setLoadingRiwayat(true)
                        setSelectedDetail(k)
                      }}
                      className="clickable-table-row"
                    >
                      <td>{idx + 1}</td>
                      <td>
                        <span className="table-ticket-code">{k.kodeTiket}</span>
                      </td>
                      <td>
                        <strong>{k.klien?.nama || '-'}</strong>
                      </td>
                      <td>{k.jenisLayanan?.namaLayanan || '-'}</td>
                      <td>{k.petugas?.user?.nama || 'Belum Ditugaskan'}</td>
                      <td>
                        {new Date(k.jadwalMulai).toLocaleDateString('id-ID', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                        <br />
                        <span className="table-time-muted">
                          {new Date(k.jadwalMulai).toLocaleTimeString('id-ID', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </td>
                      <td>
                        <span className={`sambang-badge badge-${k.status}`}>
                          {formatStatusLabel(k.status)}
                        </span>
                      </td>
                      <td>
                        <span className={`sambang-badge ${prio.cls}`} title={`Skor prioritas: ${prio.skorTeks} / 100`}>
                          {prio.label} · {prio.skorTeks}
                        </span>
                      </td>
                      <td>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            setLoadingRiwayat(true)
                            setSelectedDetail(k)
                          }}
                          className="table-action-dots"
                          title="Detail Kunjungan"
                          aria-label="Aksi"
                        >
                          ⋮
                        </button>
                      </td>
                    </tr>
                  )
                })
              )}
              {!loading && filteredList.length === 0 && (
                <tr>
                  <td colSpan="9" style={{ textAlign: 'center', padding: '36px' }}>
                    <p style={{ margin: 0, color: 'var(--sambang-muted)', fontSize: '13.5px' }}>
                      Tidak ada data kunjungan yang sesuai kriteria pencarian.
                    </p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </section>

        {/* ========================================================
           DETAIL KUNJUNGAN — PANEL SAMPING (Drawer)
           ======================================================== */}
        {activeDetail && (
          <div className="sambang-drawer-backdrop" onClick={tutupDrawer}>
            <div className="sambang-drawer-panel" onClick={(e) => e.stopPropagation()}>
              <div className="drawer-header">
                <div className="drawer-header-left">
                  <button
                    type="button"
                    onClick={tutupDrawer}
                    className="drawer-back-btn"
                  >
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2">
                      <path d="M19 12H5m7 7-7-7 7-7" />
                    </svg>
                    <span>Daftar Kunjungan</span>
                  </button>
                  <h2 className="drawer-title">Detail Kunjungan</h2>
                </div>
                <button
                  type="button"
                  onClick={tutupDrawer}
                  className="sambang-btn-icon"
                  aria-label="Tutup"
                >
                  ✕
                </button>
              </div>

              <div className="drawer-body">
                <div className="drawer-badges-row">
                  <span className="drawer-ticket-code">{activeDetail.kodeTiket}</span>
                  <span className={`sambang-badge badge-${activeDetail.status}`}>
                    ● {formatStatusLabel(activeDetail.status)}
                  </span>
                  {selectedPrio && (
                    <span className={`sambang-badge ${selectedPrio.cls}`}>
                      ● Prioritas {selectedPrio.label} ({selectedPrio.skorTeks})
                    </span>
                  )}
                </div>

                {activeDetail.status === 'gagal' && (
                  <div className="sambang-error">
                    <strong>Alasan Kegagalan:</strong>{' '}
                    {activeDetail.alasanGagal || 'Tidak ada keterangan alasan gagal.'}
                  </div>
                )}

                <div className="drawer-client-card">
                  <div className="drawer-avatar">
                    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8">
                      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                      <circle cx="12" cy="7" r="4" />
                    </svg>
                  </div>
                  <div className="drawer-client-info">
                    <strong className="drawer-client-name">
                      {activeDetail.klien?.nama || '-'}
                    </strong>
                    <span className="drawer-client-phone">
                      {activeDetail.klien?.noTelepon || 'Nomor telepon belum tersedia'}
                    </span>
                    <span className="drawer-client-addr">
                      {activeDetail.klien?.alamat || 'Alamat belum tersedia'}
                    </span>
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="drawer-actions-row">
                  {activeDetail.klien?.noTelepon ? (
                    <a
                      href={`tel:${activeDetail.klien.noTelepon}`}
                      className="sambang-btn sambang-btn-secondary sambang-btn-sm"
                    >
                      Hubungi Klien
                    </a>
                  ) : (
                    <button
                      type="button"
                      disabled
                      className="sambang-btn sambang-btn-secondary sambang-btn-sm"
                      style={{ opacity: 0.55, cursor: 'not-allowed' }}
                    >
                      Kontak Kosong
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => bukaModalStatus(activeDetail)}
                    className="sambang-btn sambang-btn-primary sambang-btn-sm"
                  >
                    Update Status
                  </button>
                </div>

                {/* Admin-only Actions: Edit / Reschedule & Hapus */}
                {isAdmin && (
                  <div className="drawer-admin-actions">
                    <button
                      type="button"
                      onClick={() => bukaModalEdit(activeDetail)}
                      className="sambang-btn sambang-btn-secondary sambang-btn-sm"
                    >
                      Edit / Reschedule
                    </button>
                    <button
                      type="button"
                      onClick={handleDeleteVisit}
                      disabled={deletingVisit}
                      className="sambang-btn sambang-btn-danger sambang-btn-sm"
                    >
                      {deletingVisit ? 'Menghapus...' : 'Hapus Kunjungan'}
                    </button>
                  </div>
                )}

                {/* Section: Informasi Kunjungan */}
                <div className="drawer-section">
                  <h3 className="drawer-section-title">Informasi Kunjungan</h3>
                  <div className="drawer-info-list">
                    <div className="drawer-info-item">
                      <span className="info-icon">
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2">
                          <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                          <line x1="16" y1="2" x2="16" y2="6" />
                          <line x1="8" y1="2" x2="8" y2="6" />
                          <line x1="3" y1="10" x2="21" y2="10" />
                        </svg>
                      </span>
                      <div className="info-text">
                        <strong>
                          {new Date(activeDetail.jadwalMulai).toLocaleDateString('id-ID', {
                            day: 'numeric',
                            month: 'long',
                            year: 'numeric',
                          })}
                        </strong>
                      </div>
                    </div>

                    <div className="drawer-info-item">
                      <span className="info-icon">
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2">
                          <circle cx="12" cy="12" r="10" />
                          <polyline points="12 6 12 12 16 14" />
                        </svg>
                      </span>
                      <div className="info-text">
                        <strong>
                          {formatRentangJam(
                            activeDetail.jadwalMulai,
                            activeDetail.jenisLayanan?.estimasiDurasi
                          )}
                        </strong>
                        <span>Estimasi durasi: {activeDetail.jenisLayanan?.estimasiDurasi || 60} menit</span>
                      </div>
                    </div>

                    <div className="drawer-info-item">
                      <span className="info-icon">
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                          <circle cx="12" cy="7" r="4" />
                        </svg>
                      </span>
                      <div className="info-text">
                        <strong>{activeDetail.petugas?.user?.nama || 'Belum Ditugaskan'}</strong>
                        <span>Petugas</span>
                      </div>
                    </div>

                    <div className="drawer-info-item">
                      <span className="info-icon">
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2">
                          <polygon points="12 2 2 7 12 12 22 7 12 2" />
                          <polyline points="2 17 12 22 22 17" />
                        </svg>
                      </span>
                      <div className="info-text">
                        <strong>{activeDetail.jenisLayanan?.namaLayanan || '-'}</strong>
                        <span>
                          Jenis Layanan
                          {activeDetail.jenisLayanan?.kualifikasi?.namaKualifikasi
                            ? ` · Kualifikasi: ${activeDetail.jenisLayanan.kualifikasi.namaKualifikasi}`
                            : ''}
                        </span>
                      </div>
                    </div>

                    <div className="drawer-info-item">
                      <span className="info-icon">
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                          <polyline points="14 2 14 8 20 8" />
                          <line x1="16" y1="13" x2="8" y2="13" />
                          <line x1="16" y1="17" x2="8" y2="17" />
                        </svg>
                      </span>
                      <div className="info-text">
                        <span className="info-catatan-label">Catatan</span>
                        <p className="info-catatan-body">
                          {activeDetail.catatan || 'Tidak ada catatan khusus.'}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Section: Data Tambahan Klien Lintas Sektor */}
                {activeDetail.klien?.dataTambahan &&
                  typeof activeDetail.klien.dataTambahan === 'object' &&
                  Object.keys(activeDetail.klien.dataTambahan).length > 0 && (
                    <div className="drawer-section">
                      <h3 className="drawer-section-title">Data Tambahan Klien</h3>
                      <div className="drawer-metadata-grid">
                        {Object.entries(activeDetail.klien.dataTambahan).map(([key, val]) => (
                          <div key={key} className="drawer-metadata-item">
                            <span>{key}</span>
                            <strong>{String(val)}</strong>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                {/* Section: Checklist Layanan Dinamis */}
                {activeChecklistItems.length > 0 && (
                  <div className="drawer-section">
                    <div className="priority-breakdown-header">
                      <h3 className="drawer-section-title">Checklist Layanan</h3>
                      <span className="priority-mode-tag">
                        {activeChecklistItems.filter((c) => c.selesai).length} / {activeChecklistItems.length} selesai
                      </span>
                    </div>

                    <div className="drawer-checklist-card">
                      {activeChecklistItems.map((item, idx) => (
                        <label
                          key={`${item.label}-${idx}`}
                          className={`drawer-checklist-item ${item.selesai ? 'done' : ''}`}
                        >
                          <input
                            type="checkbox"
                            checked={Boolean(item.selesai)}
                            onChange={() => handleToggleChecklistItem(idx)}
                          />
                          <span>{item.label}</span>
                        </label>
                      ))}

                      <div className="drawer-checklist-footer">
                        <button
                          type="button"
                          onClick={handleSimpanChecklist}
                          disabled={savingChecklist}
                          className="sambang-btn sambang-btn-primary sambang-btn-sm"
                        >
                          {savingChecklist ? 'Menyimpan...' : 'Simpan Checklist'}
                        </button>
                        {checklistNotice && (
                          <span className="drawer-checklist-saved">{checklistNotice}</span>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Section: Rincian Skor Prioritas */}
                {selectedPrio && (
                  <div className="drawer-section">
                    <div className="priority-breakdown-header">
                      <h3 className="drawer-section-title">Rincian Skor Prioritas</h3>
                      <span className="priority-mode-tag">
                        {selectedDetailSkor?.historis ? 'Skor Historis' : 'Hitung Otomatis'}
                      </span>
                    </div>

                    <div className="priority-breakdown-card">
                      <div className="priority-score-headline">
                        <div>
                          <span className="priority-score-caption">Skor Akhir (Skala 0–100)</span>
                          <div className="priority-score-big">
                            <strong>{selectedPrio.skorTeks}</strong>
                            <span>/ 100</span>
                          </div>
                        </div>
                        <span className={`sambang-badge ${selectedPrio.cls}`}>
                          ● {selectedPrio.label}
                        </span>
                      </div>

                      {selectedDetailSkor && (
                        <div className="priority-factor-list">
                          <div className="priority-factor-row">
                            <div className="priority-factor-meta">
                              <strong>
                                Faktor Waktu ({Math.round((selectedDetailSkor.bobotWaktuEfektif || 0.5) * 80)}%)
                              </strong>
                              <span>
                                {formatSelisihWaktu(selectedDetailSkor.selisihJam)}
                                {selectedDetailSkor.terlambat ? ' · Lewat jadwal' : ''}
                              </span>
                            </div>
                            <span className="priority-factor-val">{selectedDetailSkor.skorWaktu}</span>
                          </div>

                          <div className="priority-factor-row">
                            <div className="priority-factor-meta">
                              <strong>
                                Faktor Lokasi ({Math.round((selectedDetailSkor.bobotLokasiEfektif || 0.5) * 80)}%)
                              </strong>
                              <span>
                                {selectedDetailSkor.lokasiTersedia
                                  ? `${selectedDetailSkor.jarakKm} km (${
                                      selectedDetailSkor.sumberLokasi === 'kunjungan_sebelumnya'
                                        ? `dari tiket ${selectedDetailSkor.kunjunganReferensiKode || 'sebelumnya'}`
                                        : 'dari posisi petugas'
                                    })`
                                  : 'Koordinat belum lengkap (netral 50)'}
                              </span>
                            </div>
                            <span className="priority-factor-val">{selectedDetailSkor.skorLokasi}</span>
                          </div>

                          <div className="priority-factor-row">
                            <div className="priority-factor-meta">
                              <strong>Tingkat Urgensi Kasus (20%)</strong>
                              <span>Kategori: {selectedUrgensi?.label || 'Sedang'}</span>
                            </div>
                            <span className="priority-factor-val">{selectedDetailSkor.skorUrgensi}</span>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Section: Riwayat Aktivitas Kunjungan (kronologis dari database) */}
                <div className="drawer-section">
                  <h3 className="drawer-section-title">Riwayat Aktivitas</h3>
                  {loadingRiwayat ? (
                    <p style={{ margin: 0, fontSize: '12.5px', color: 'var(--sambang-muted)' }}>
                      Memuat riwayat aktivitas...
                    </p>
                  ) : riwayatList.length > 0 ? (
                    <div className="drawer-timeline">
                      {riwayatList.map((ev, idx) => {
                        const style = getNotifikasiStyle(ev.jenisNotifikasi)
                        return (
                          <div key={ev.id}>
                            <div className="drawer-timeline-step">
                              <div className={`dt-circle ${style.dotCls}`} />
                              <div className="dt-content">
                                <strong>{ev.pesan}</strong>
                                <span>
                                  {style.label} · {formatTanggalJam(ev.createdAt)}
                                </span>
                              </div>
                            </div>
                            {idx < riwayatList.length - 1 && <div className="drawer-timeline-line" />}
                          </div>
                        )
                      })}
                    </div>
                  ) : (
                    <div className="drawer-timeline">
                      <div className="drawer-timeline-step">
                        <div className="dt-circle teal" />
                        <div className="dt-content">
                          <strong>Tiket kunjungan dibuat ({activeDetail.kodeTiket})</strong>
                          <span>{formatTanggalJam(activeDetail.createdAt)}</span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================
           MODAL BUAT KUNJUNGAN BARU (Admin Only)
           ======================================================== */}
        {showCreateModal && isAdmin && (
          <div className="sambang-modal-backdrop" onClick={() => setShowCreateModal(false)}>
            <div className="sambang-modal-card" onClick={(e) => e.stopPropagation()}>
              <div className="sambang-modal-header">
                <h2>Buat Kunjungan Baru</h2>
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="sambang-btn-icon"
                  aria-label="Tutup"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleCreateSubmit}>
                <div className="sambang-modal-body">
                  <div className="sambang-field">
                    <label>Pilih Klien *</label>
                    <div className="klien-select-with-btn">
                      <div className="sambang-field-wrap">
                        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2">
                          <circle cx="11" cy="11" r="8" />
                          <line x1="21" y1="21" x2="16.65" y2="16.65" />
                        </svg>
                        <select
                          value={formKlienId}
                          onChange={(e) => setFormKlienId(e.target.value)}
                          required
                        >
                          <option value="">Cari atau pilih klien...</option>
                          {klienList.map((k) => (
                            <option key={k.id} value={k.id}>
                              {k.nama} — {k.noTelepon}
                            </option>
                          ))}
                        </select>
                      </div>

                      <Link
                        to="/klien"
                        className="sambang-btn sambang-btn-secondary sambang-btn-sm"
                        style={{ whiteSpace: 'nowrap' }}
                      >
                        + Klien Baru
                      </Link>
                    </div>
                  </div>

                  <div className="sambang-field">
                    <label>Jenis Layanan *</label>
                    <div className="sambang-field-wrap">
                      <select
                        value={formLayananId}
                        onChange={(e) => handleFormLayananChange(e.target.value)}
                        required
                      >
                        <option value="">Pilih jenis layanan</option>
                        {layananList.map((l) => (
                          <option key={l.id} value={l.id}>
                            {l.namaLayanan} ({l.estimasiDurasi} mnt · {l.kualifikasi?.namaKualifikasi || '-'})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="form-two-cols">
                    <div className="sambang-field">
                      <label>Tanggal *</label>
                      <div className="sambang-field-wrap">
                        <input
                          type="date"
                          value={formTanggal}
                          onChange={(e) => setFormTanggal(e.target.value)}
                          required
                        />
                      </div>
                    </div>

                    <div className="sambang-field">
                      <label>Waktu *</label>
                      <div className="sambang-field-wrap">
                        <input
                          type="time"
                          value={formWaktu}
                          onChange={(e) => setFormWaktu(e.target.value)}
                          required
                        />
                      </div>
                    </div>
                  </div>

                  <div className="sambang-field">
                    <label>Petugas</label>
                    <div className="sambang-field-wrap">
                      <select
                        value={formPetugasId}
                        onChange={(e) => {
                          setFormPetugasId(e.target.value)
                          setCreateError('')
                        }}
                      >
                        <option value="">Belum ditugaskan (opsional)</option>
                        {petugasCocokBuat.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.user?.nama} {p.areaKerja ? `— ${p.areaKerja}` : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                    {layananTerpilihBuat && (
                      <span className="priority-field-hint">
                        {petugasCocokBuat.length > 0
                          ? `Menampilkan ${petugasCocokBuat.length} petugas berkualifikasi "${layananTerpilihBuat.kualifikasi?.namaKualifikasi || '-'}".`
                          : `Belum ada petugas dengan kualifikasi "${layananTerpilihBuat.kualifikasi?.namaKualifikasi || '-'}". Kunjungan tetap dapat dibuat tanpa petugas terlebih dahulu.`}
                      </span>
                    )}
                  </div>

                  {bentrokBuat && (
                    <div className="sambang-error">
                      <strong>Peringatan Bentrok Jadwal:</strong> Petugas ini sudah memiliki kunjungan{' '}
                      <strong>{bentrokBuat.kodeTiket}</strong> ({bentrokBuat.klien?.nama || '-'}) pada{' '}
                      {formatRentangJam(bentrokBuat.jadwalMulai, bentrokBuat.jenisLayanan?.estimasiDurasi)}.
                    </div>
                  )}

                  <div className="sambang-field">
                    <label>Tingkat Urgensi Kasus *</label>
                    <div className="prioritas-radios-group">
                      <label className="prioritas-radio-label">
                        <input
                          type="radio"
                          name="prioritas"
                          value="rendah"
                          checked={formUrgensi === 'rendah'}
                          onChange={(e) => setFormUrgensi(e.target.value)}
                        />
                        <span>Rendah</span>
                      </label>

                      <label className="prioritas-radio-label">
                        <input
                          type="radio"
                          name="prioritas"
                          value="sedang"
                          checked={formUrgensi === 'sedang'}
                          onChange={(e) => setFormUrgensi(e.target.value)}
                        />
                        <span>Sedang</span>
                      </label>

                      <label className="prioritas-radio-label high">
                        <input
                          type="radio"
                          name="prioritas"
                          value="tinggi"
                          checked={formUrgensi === 'tinggi'}
                          onChange={(e) => setFormUrgensi(e.target.value)}
                        />
                        <span>Tinggi</span>
                      </label>
                    </div>
                    <span className="priority-field-hint">
                      Berkontribusi 20% ke skor prioritas; 80% dihitung otomatis dari kedekatan jadwal &amp; lokasi sesuai bobot layanan.
                    </span>
                  </div>

                  {pratinjauPrioritasBuat && (
                    <div className="sambang-note priority-preview-box">
                      <div className="priority-preview-top">
                        <strong>Estimasi Skor Prioritas</strong>
                        <span className={`sambang-badge ${pratinjauPrioritasBuat.cls}`}>
                          ● {pratinjauPrioritasBuat.label} ({pratinjauPrioritasBuat.skorTeks}/100)
                        </span>
                      </div>
                      <p>
                        Waktu: <strong>{pratinjauPrioritasBuat.skorWaktu}</strong> ({pratinjauPrioritasBuat.wWaktu}%) · Lokasi:{' '}
                        <strong>{pratinjauPrioritasBuat.skorLokasi}</strong> ({pratinjauPrioritasBuat.wLokasi}%
                        {pratinjauPrioritasBuat.lokasiTersedia ? `, ${pratinjauPrioritasBuat.jarakKm} km` : ', netral'}) · Urgensi:{' '}
                        <strong>{pratinjauPrioritasBuat.skorUrgensi}</strong> (20%)
                      </p>
                    </div>
                  )}

                  <div className="sambang-field">
                    <label>Catatan (opsional)</label>
                    <textarea
                      className="sambang-textarea"
                      value={formCatatan}
                      onChange={(e) => setFormCatatan(e.target.value)}
                      placeholder="Tambahkan catatan khusus..."
                      rows={3}
                    />
                  </div>

                  {createError && <p className="sambang-error">{createError}</p>}
                </div>

                <div className="sambang-modal-footer">
                  <button
                    type="button"
                    onClick={() => setShowCreateModal(false)}
                    className="sambang-btn sambang-btn-secondary sambang-btn-sm"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={submittingCreate || Boolean(bentrokBuat)}
                    className="sambang-btn sambang-btn-primary sambang-btn-sm"
                  >
                    {submittingCreate ? 'Menyimpan...' : 'Simpan'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ========================================================
           MODAL EDIT / RESCHEDULE KUNJUNGAN (Admin Only)
           ======================================================== */}
        {showEditModal && activeDetail && isAdmin && (
          <div className="sambang-modal-backdrop" onClick={() => setShowEditModal(false)}>
            <div className="sambang-modal-card" onClick={(e) => e.stopPropagation()}>
              <div className="sambang-modal-header">
                <h2>Edit / Reschedule Kunjungan</h2>
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="sambang-btn-icon"
                  aria-label="Tutup"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleEditSubmit}>
                <div className="sambang-modal-body">
                  <div className="sambang-field">
                    <label>Tiket &amp; Klien</label>
                    <div style={{ padding: '10px 14px', background: '#f8fafc', borderRadius: '10px', border: '1px solid var(--sambang-border)', fontSize: '13px' }}>
                      <strong style={{ fontFamily: 'monospace', color: 'var(--sambang-blue)' }}>{activeDetail.kodeTiket}</strong>
                      <span> · {activeDetail.klien?.nama || '-'}</span>
                    </div>
                  </div>

                  <div className="sambang-field">
                    <label>Jenis Layanan *</label>
                    <div className="sambang-field-wrap">
                      <select
                        value={editLayananId}
                        onChange={(e) => handleEditLayananChange(e.target.value)}
                        required
                      >
                        <option value="">Pilih jenis layanan</option>
                        {layananList.map((l) => (
                          <option key={l.id} value={l.id}>
                            {l.namaLayanan} ({l.estimasiDurasi} mnt · {l.kualifikasi?.namaKualifikasi || '-'})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="form-two-cols">
                    <div className="sambang-field">
                      <label>Tanggal *</label>
                      <div className="sambang-field-wrap">
                        <input
                          type="date"
                          value={editTanggal}
                          onChange={(e) => setEditTanggal(e.target.value)}
                          required
                        />
                      </div>
                    </div>

                    <div className="sambang-field">
                      <label>Waktu *</label>
                      <div className="sambang-field-wrap">
                        <input
                          type="time"
                          value={editWaktu}
                          onChange={(e) => setEditWaktu(e.target.value)}
                          required
                        />
                      </div>
                    </div>
                  </div>

                  <div className="sambang-field">
                    <label>Petugas</label>
                    <div className="sambang-field-wrap">
                      <select
                        value={editPetugasId}
                        onChange={(e) => {
                          setEditPetugasId(e.target.value)
                          setEditError('')
                        }}
                      >
                        <option value="">Belum ditugaskan (kosongkan)</option>
                        {petugasCocokEdit.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.user?.nama} {p.areaKerja ? `— ${p.areaKerja}` : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                    {layananTerpilihEdit && (
                      <span className="priority-field-hint">
                        {petugasCocokEdit.length > 0
                          ? `Menampilkan ${petugasCocokEdit.length} petugas berkualifikasi "${layananTerpilihEdit.kualifikasi?.namaKualifikasi || '-'}".`
                          : `Belum ada petugas berkualifikasi "${layananTerpilihEdit.kualifikasi?.namaKualifikasi || '-'}".`}
                      </span>
                    )}
                  </div>

                  {bentrokEdit && (
                    <div className="sambang-error">
                      <strong>Peringatan Bentrok Jadwal:</strong> Petugas ini sudah memiliki kunjungan{' '}
                      <strong>{bentrokEdit.kodeTiket}</strong> ({bentrokEdit.klien?.nama || '-'}) pada{' '}
                      {formatRentangJam(bentrokEdit.jadwalMulai, bentrokEdit.jenisLayanan?.estimasiDurasi)}.
                    </div>
                  )}

                  <div className="sambang-field">
                    <label>Tingkat Urgensi Kasus *</label>
                    <div className="prioritas-radios-group">
                      <label className="prioritas-radio-label">
                        <input
                          type="radio"
                          name="editUrgensi"
                          value="rendah"
                          checked={editUrgensi === 'rendah'}
                          onChange={(e) => setEditUrgensi(e.target.value)}
                        />
                        <span>Rendah</span>
                      </label>

                      <label className="prioritas-radio-label">
                        <input
                          type="radio"
                          name="editUrgensi"
                          value="sedang"
                          checked={editUrgensi === 'sedang'}
                          onChange={(e) => setEditUrgensi(e.target.value)}
                        />
                        <span>Sedang</span>
                      </label>

                      <label className="prioritas-radio-label high">
                        <input
                          type="radio"
                          name="editUrgensi"
                          value="tinggi"
                          checked={editUrgensi === 'tinggi'}
                          onChange={(e) => setEditUrgensi(e.target.value)}
                        />
                        <span>Tinggi</span>
                      </label>
                    </div>
                  </div>

                  {pratinjauPrioritasEdit && (
                    <div className="sambang-note priority-preview-box">
                      <div className="priority-preview-top">
                        <strong>Estimasi Skor Setelah Perubahan</strong>
                        <span className={`sambang-badge ${pratinjauPrioritasEdit.cls}`}>
                          ● {pratinjauPrioritasEdit.label} ({pratinjauPrioritasEdit.skorTeks}/100)
                        </span>
                      </div>
                      <p>
                        Waktu: <strong>{pratinjauPrioritasEdit.skorWaktu}</strong> ({pratinjauPrioritasEdit.wWaktu}%) · Lokasi:{' '}
                        <strong>{pratinjauPrioritasEdit.skorLokasi}</strong> ({pratinjauPrioritasEdit.wLokasi}%
                        {pratinjauPrioritasEdit.lokasiTersedia ? `, ${pratinjauPrioritasEdit.jarakKm} km` : ', netral'}) · Urgensi:{' '}
                        <strong>{pratinjauPrioritasEdit.skorUrgensi}</strong> (20%)
                      </p>
                    </div>
                  )}

                  <div className="sambang-field">
                    <label>Catatan (opsional)</label>
                    <textarea
                      className="sambang-textarea"
                      value={editCatatan}
                      onChange={(e) => setEditCatatan(e.target.value)}
                      placeholder="Tambahkan catatan khusus..."
                      rows={3}
                    />
                  </div>

                  {editError && <p className="sambang-error">{editError}</p>}
                </div>

                <div className="sambang-modal-footer">
                  <button
                    type="button"
                    onClick={() => setShowEditModal(false)}
                    className="sambang-btn sambang-btn-secondary sambang-btn-sm"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={submittingEdit || Boolean(bentrokEdit)}
                    className="sambang-btn sambang-btn-primary sambang-btn-sm"
                  >
                    {submittingEdit ? 'Menyimpan...' : 'Simpan Perubahan'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Modal Update Status */}
        {showStatusModal && activeDetail && (
          <div className="sambang-modal-backdrop" onClick={() => setShowStatusModal(false)}>
            <div className="sambang-modal-card" onClick={(e) => e.stopPropagation()}>
              <div className="sambang-modal-header">
                <h2>Update Status Kunjungan</h2>
                <button
                  type="button"
                  onClick={() => setShowStatusModal(false)}
                  className="sambang-btn-icon"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleUpdateStatusSubmit}>
                <div className="sambang-modal-body">
                  <div className="sambang-field">
                    <label>Pilih Status Baru</label>
                    <div className="sambang-field-wrap">
                      <select
                        value={statusToUpdate}
                        onChange={(e) => {
                          setStatusToUpdate(e.target.value)
                          setStatusError('')
                        }}
                        required
                      >
                        <option value="menunggu">Menunggu</option>
                        <option value="dijadwalkan">Dijadwalkan</option>
                        <option value="dalam_perjalanan">Dalam Perjalanan</option>
                        <option value="tiba">Tiba di Lokasi</option>
                        <option value="selesai">Selesai</option>
                        <option value="gagal">Gagal / Batal</option>
                      </select>
                    </div>
                  </div>

                  {statusToUpdate === 'gagal' && (
                    <>
                      <div className="sambang-field">
                        <label>Alasan Kegagalan *</label>
                        <div className="sambang-field-wrap">
                          <select
                            value={alasanPreset}
                            onChange={(e) => setAlasanPreset(e.target.value)}
                            required
                          >
                            <option value="">-- Pilih alasan kegagalan --</option>
                            {ALASAN_GAGAL_OPSI.map((opsi) => (
                              <option key={opsi} value={opsi}>
                                {opsi}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="sambang-field">
                        <label>
                          Detail Tambahan {alasanPreset === 'Lainnya' ? '*' : '(opsional)'}
                        </label>
                        <textarea
                          className="sambang-textarea"
                          value={alasanDetail}
                          onChange={(e) => setAlasanDetail(e.target.value)}
                          placeholder="Tuliskan keterangan singkat penyebab kunjungan gagal..."
                          rows={3}
                          required={alasanPreset === 'Lainnya'}
                        />
                      </div>
                    </>
                  )}

                  {statusError && <p className="sambang-error">{statusError}</p>}
                </div>

                <div className="sambang-modal-footer">
                  <button
                    type="button"
                    onClick={() => setShowStatusModal(false)}
                    className="sambang-btn sambang-btn-secondary sambang-btn-sm"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={updatingStatus}
                    className="sambang-btn sambang-btn-primary sambang-btn-sm"
                  >
                    {updatingStatus ? 'Menyimpan...' : 'Simpan'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </main>
    </div>
  )
}

export default DaftarKunjungan
