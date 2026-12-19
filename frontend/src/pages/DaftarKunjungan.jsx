import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import AppLayout from '../components/AppLayout'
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
  const [filterPrioritas, setFilterPrioritas] = useState(
    () => location.state?.filterPrioritas || ''
  )
  const [filterLayanan, setFilterLayanan] = useState('')

  // Side Panel / Inspector State
  const [selectedDetail, setSelectedDetail] = useState(null)
  const [dismissedNotifKey, setDismissedNotifKey] = useState(null)
  const [riwayatList, setRiwayatList] = useState([])
  const [loadingRiwayat, setLoadingRiwayat] = useState(false)
  const [riwayatRefreshKey, setRiwayatRefreshKey] = useState(0)
  const [checklistOverride, setChecklistOverride] = useState({ visitId: null, items: [] })
  const [savingChecklist, setSavingChecklist] = useState(false)
  const [checklistNotice, setChecklistNotice] = useState('')

  // Modal Buat Kunjungan State
  const [showCreateModal, setShowCreateModal] = useState(
    () => Boolean(location.state?.openCreateModal && isAdmin)
  )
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
      : null) ||
    filteredList[0] ||
    null

  const handleQuickStepStatus = async (kunjungan, targetStatus) => {
    if (!kunjungan || kunjungan.status === targetStatus) return
    if (targetStatus === 'gagal') {
      setSelectedDetail(kunjungan)
      bukaModalStatus({ ...kunjungan, status: 'gagal' })
      return
    }
    setUpdatingStatus(true)
    try {
      const updated = await updateStatusKunjungan(kunjungan.id, targetStatus, null)
      setSelectedDetail(updated || { ...kunjungan, status: targetStatus })
      setRiwayatRefreshKey((k) => k + 1)
      await muatUlangData()
    } catch (err) {
      setError(err.response?.data?.pesan || 'Gagal memperbarui status.')
    } finally {
      setUpdatingStatus(false)
    }
  }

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

  const normalFlow = ['menunggu', 'dijadwalkan', 'dalam_perjalanan', 'tiba', 'selesai']
  const nextFlowMap = {
    menunggu: { next: 'dijadwalkan', label: 'Konfirmasi Jadwal →' },
    dijadwalkan: { next: 'dalam_perjalanan', label: 'Mulai Perjalanan (OTW) →' },
    dalam_perjalanan: { next: 'tiba', label: 'Konfirmasi Tiba di Lokasi →' },
    tiba: { next: 'selesai', label: 'Selesaikan Kunjungan ✓' },
  }
  const activeNextStep = activeDetail ? nextFlowMap[activeDetail.status] : null
  const activeStepIdx = activeDetail ? normalFlow.indexOf(activeDetail.status) : -1

  const countWaiting = kunjunganList.filter((k) => ['menunggu', 'dijadwalkan'].includes(k.status)).length
  const countOtwTiba = kunjunganList.filter((k) => ['dalam_perjalanan', 'tiba'].includes(k.status)).length
  const countDone = kunjunganList.filter((k) => k.status === 'selesai').length
  const countHigh = kunjunganList.filter(
    (k) => !['selesai', 'gagal'].includes(k.status) && getPrioritasInfo(k).skor >= 70
  ).length

  return (
    <AppLayout onOpenSearch={focusSearchBox}>
      <div className="daftar-content-container">
        {/* Page Header */}
        <div className="daftar-header-row">
          <div className="daftar-titles">
            <span className="daftar-live-eyebrow">
              <span className="daftar-live-dot" aria-hidden="true" />
              {isAdmin ? 'LIVE TACTICAL DISPATCH • MODEL B' : 'RUANG TUGAS LAPANGAN'}
            </span>
            <h1 className="daftar-title">{isAdmin ? 'Periksa & Kelola Kunjungan' : 'Tugas Kunjungan Saya'}</h1>
          </div>

          {isAdmin && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={filteredList.length === 0}
                className="sambang-btn sambang-btn-secondary sambang-btn-sm"
              >
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="7 10 12 15 17 10" />
                  <line x1="12" y1="15" x2="12" y2="3" />
                </svg>
                <span>Export CSV ({filteredList.length})</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setCreateError('')
                  setShowCreateModal(true)
                }}
                className="sambang-btn sambang-btn-primary sambang-btn-sm"
              >
                + Jadwalkan Kunjungan
              </button>
            </div>
          )}
        </div>

        {error && <p className="sambang-error">{error}</p>}

        {/* 4 Interactive KPI Filter Cards */}
        <section className="daftar-kpi-grid" aria-label="Ringkasan status">
          <button
            type="button"
            onClick={() => setFilterStatus((s) => (s === 'menunggu' ? '' : 'menunggu'))}
            className={`daftar-kpi-card ${filterStatus === 'menunggu' ? 'active-amber' : ''}`}
          >
            <span className="daftar-kpi-label">Menunggu / Jadwal</span>
            <strong className="daftar-kpi-val tabular-nums">{countWaiting}</strong>
          </button>

          <button
            type="button"
            onClick={() => setFilterStatus((s) => (s === 'dalam_perjalanan' ? '' : 'dalam_perjalanan'))}
            className={`daftar-kpi-card ${filterStatus === 'dalam_perjalanan' ? 'active-blue' : ''}`}
          >
            <span className="daftar-kpi-label">OTW / Tiba</span>
            <strong className="daftar-kpi-val tabular-nums" style={{ color: 'var(--sambang-blue)' }}>{countOtwTiba}</strong>
          </button>

          <button
            type="button"
            onClick={() => setFilterStatus((s) => (s === 'selesai' ? '' : 'selesai'))}
            className={`daftar-kpi-card ${filterStatus === 'selesai' ? 'active-green' : ''}`}
          >
            <span className="daftar-kpi-label">Selesai</span>
            <strong className="daftar-kpi-val tabular-nums" style={{ color: 'var(--sambang-green)' }}>{countDone}</strong>
          </button>

          <button
            type="button"
            onClick={() => setFilterPrioritas((p) => (p === 'Tinggi' ? '' : 'Tinggi'))}
            className={`daftar-kpi-card crimson ${filterPrioritas === 'Tinggi' ? 'active-crimson' : ''}`}
          >
            <span className="daftar-kpi-label">Prioritas Tinggi (≥ 70)</span>
            <strong className="daftar-kpi-val tabular-nums">{countHigh}</strong>
          </button>
        </section>

        {/* 2-COLUMN SPLIT WORKSPACE */}
        <div className="split-workspace-grid">
          {/* LEFT: ANTREAN PRIORITAS */}
          <aside className="split-queue-panel sambang-card">
            <div className="split-queue-head">
              <div className="split-queue-title-row">
                <h2>Antrean Prioritas</h2>
                <span className="split-queue-count tabular-nums">{filteredList.length}</span>
              </div>

              <div className="filter-search-box sambang-field-wrap" style={{ height: '42px' }}>
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter kode tiket, klien, petugas..."
                />
              </div>

              <div className="split-queue-selects">
                <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
                  <option value="">Semua Status</option>
                  <option value="menunggu">Menunggu</option>
                  <option value="dijadwalkan">Dijadwalkan</option>
                  <option value="dalam_perjalanan">Dalam Perjalanan</option>
                  <option value="tiba">Tiba di Lokasi</option>
                  <option value="selesai">Selesai</option>
                  <option value="gagal">Gagal</option>
                </select>

                <select value={filterPrioritas} onChange={(e) => setFilterPrioritas(e.target.value)}>
                  <option value="">Semua Prioritas</option>
                  <option value="Tinggi">Tinggi (≥ 70)</option>
                  <option value="Sedang">Sedang (40–69)</option>
                  <option value="Rendah">Rendah (&lt; 40)</option>
                </select>

                <select value={filterLayanan} onChange={(e) => setFilterLayanan(e.target.value)}>
                  <option value="">Semua Layanan</option>
                  {layananList.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.namaLayanan}
                    </option>
                  ))}
                </select>

                {isAdmin && (
                  <select value={filterPetugas} onChange={(e) => setFilterPetugas(e.target.value)}>
                    <option value="">Semua Petugas</option>
                    {petugasList.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.user?.nama}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {(activeFilterCount > 0 || searchQuery) && (
                <button type="button" onClick={handleResetFilters} className="filter-reset-btn">
                  Reset Filter ({activeFilterCount + (searchQuery ? 1 : 0)})
                </button>
              )}
            </div>

            <div className="split-queue-list">
              {loading ? (
                <p className="split-empty-msg">Memuat data kunjungan...</p>
              ) : filteredList.length === 0 ? (
                <p className="split-empty-msg">Tidak ada kunjungan yang sesuai filter.</p>
              ) : (
                filteredList.map((k, idx) => {
                  const prio = getPrioritasInfo(k)
                  const isSel = activeDetail?.id === k.id
                  const isHigh = prio.skor >= 70 && !['selesai', 'gagal'].includes(k.status)
                  return (
                    <button
                      key={k.id}
                      type="button"
                      onClick={() => {
                        setLoadingRiwayat(true)
                        setChecklistNotice('')
                        setSelectedDetail(k)
                      }}
                      className={`queue-ticket-card ${isSel ? 'selected' : ''} ${isHigh ? 'high' : ''}`}
                    >
                      <div className="queue-card-top">
                        <span className={`queue-rank-num font-mono ${isHigh ? 'high' : ''}`}>
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <div className="queue-card-main">
                          <div className="queue-card-meta">
                            <span className="table-ticket-code">{k.kodeTiket}</span>
                            <span className={`sambang-badge ${prio.cls}`}>
                              {prio.label} · {prio.skorTeks}
                            </span>
                          </div>
                          <strong className="queue-client-name">{k.klien?.nama || '-'}</strong>
                          <span className="queue-service-line">
                            {k.jenisLayanan?.namaLayanan || '-'} ·{' '}
                            {new Date(k.jadwalMulai).toLocaleTimeString('id-ID', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                      </div>
                      <div className="queue-card-bottom">
                        <span className={`sambang-badge badge-${k.status}`}>
                          {formatStatusLabel(k.status)}
                        </span>
                        <span className="queue-officer-name">
                          {k.petugas?.user?.nama || 'Belum ditugaskan'}
                        </span>
                      </div>
                    </button>
                  )
                })
              )}
            </div>
          </aside>

          {/* RIGHT: INSPECTOR PANEL */}
          <section className="split-inspector-panel">
            {!activeDetail ? (
              <div className="sambang-card" style={{ padding: '48px 24px', textAlign: 'center' }}>
                <p style={{ margin: 0, color: 'var(--sambang-muted)' }}>
                  Pilih salah satu tiket kunjungan di sebelah kiri untuk melihat detail lengkap.
                </p>
              </div>
            ) : (
              <>
                {/* 1. ROYAL NAVY HERO BANNER + MODEL B BREAKDOWN */}
                <div className="inspector-navy-hero">
                  <div className="inspector-hero-top">
                    <div className="inspector-hero-identity">
                      <div className="inspector-hero-badges">
                        <span className="inspector-ticket-pill font-mono">{activeDetail.kodeTiket}</span>
                        <span className="inspector-meta-pill">
                          {activeDetail.jenisLayanan?.namaLayanan || '-'}
                        </span>
                        <span className="inspector-meta-pill font-mono">
                          {formatRentangJam(
                            activeDetail.jadwalMulai,
                            activeDetail.jenisLayanan?.estimasiDurasi
                          )}
                        </span>
                      </div>
                      <h2 className="inspector-client-title">{activeDetail.klien?.nama || '-'}</h2>
                      <p className="inspector-client-addr">{activeDetail.klien?.alamat || 'Alamat belum tersedia'}</p>
                    </div>

                    {selectedPrio && (
                      <div className={`inspector-score-box ${selectedPrio.skor >= 70 && !selectedDetailSkor?.historis ? 'crimson' : ''}`}>
                        <div className="inspector-score-head">
                          <div>
                            <span className="inspector-score-label">Skor Model B</span>
                            <span className="inspector-score-mode">
                              {selectedDetailSkor?.historis ? 'Skor Historis' : 'Hitung Otomatis'}
                            </span>
                          </div>
                          <strong className="inspector-score-val font-mono tabular-nums">{selectedPrio.skorTeks}</strong>
                        </div>
                        {selectedDetailSkor && (
                          <div className="inspector-score-rows font-mono">
                            <div>
                              <span>Waktu ({Math.round((selectedDetailSkor.bobotWaktuEfektif || 0.5) * 80)}%)</span>
                              <strong>{selectedDetailSkor.skorWaktu}</strong>
                            </div>
                            <div>
                              <span>Lokasi ({Math.round((selectedDetailSkor.bobotLokasiEfektif || 0.5) * 80)}%)</span>
                              <strong>
                                {selectedDetailSkor.skorLokasi}
                                {selectedDetailSkor.lokasiTersedia ? ` (${selectedDetailSkor.jarakKm} km)` : ''}
                              </strong>
                            </div>
                            <div>
                              <span>Urgensi (20%)</span>
                              <strong>{selectedUrgensi?.label || 'Sedang'} · {selectedDetailSkor.skorUrgensi}</strong>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* 5-Step Interactive Status Stepper */}
                  <div className="inspector-stepper-wrap">
                    <div className="inspector-stepper-head">
                      <span>Progres Status</span>
                      <span className={`sambang-badge badge-${activeDetail.status}`}>
                        {formatStatusLabel(activeDetail.status)}
                      </span>
                    </div>

                    <div className="inspector-stepper-grid">
                      {normalFlow.map((st, idx) => {
                        const isCur = activeDetail.status === st
                        const isPassed = activeDetail.status !== 'gagal' && idx < activeStepIdx
                        return (
                          <button
                            key={st}
                            type="button"
                            disabled={updatingStatus}
                            onClick={() => handleQuickStepStatus(activeDetail, st)}
                            className={`inspector-step-btn ${isCur ? 'current' : ''} ${isPassed ? 'passed' : ''}`}
                          >
                            <span className="font-mono">0{idx + 1}</span>
                            <strong>{formatStatusLabel(st)}</strong>
                          </button>
                        )
                      })}
                    </div>

                    <div className="inspector-hero-actions">
                      <div className="inspector-hero-actions-left">
                        {activeNextStep ? (
                          <button
                            type="button"
                            disabled={updatingStatus}
                            onClick={() => handleQuickStepStatus(activeDetail, activeNextStep.next)}
                            className="sambang-btn sambang-btn-sm inspector-btn-white"
                          >
                            {activeNextStep.label}
                          </button>
                        ) : (
                          <span className="inspector-final-pill">
                            Status Final ({formatStatusLabel(activeDetail.status)})
                          </span>
                        )}

                        {!['selesai', 'gagal'].includes(activeDetail.status) && (
                          <button
                            type="button"
                            onClick={() => handleQuickStepStatus(activeDetail, 'gagal')}
                            className="sambang-btn sambang-btn-sm inspector-btn-danger"
                          >
                            Laporkan Gagal
                          </button>
                        )}
                      </div>

                      {isAdmin && (
                        <div className="inspector-hero-actions-right">
                          <button
                            type="button"
                            onClick={() => bukaModalEdit(activeDetail)}
                            className="sambang-btn sambang-btn-sm inspector-btn-ghost"
                          >
                            Edit / Reschedule
                          </button>
                          <button
                            type="button"
                            onClick={handleDeleteVisit}
                            disabled={deletingVisit}
                            className="sambang-btn sambang-btn-sm inspector-btn-ghost"
                          >
                            {deletingVisit ? 'Menghapus...' : 'Hapus'}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* 2. ROUTE TELEMETRY & NAVIGATION CARD */}
                <div className="sambang-card inspector-route-card">
                  <div className="inspector-route-head">
                    <h3>Telemetri Rute &amp; Navigasi</h3>
                    <span className="inspector-route-pill font-mono">
                      {selectedDetailSkor?.lokasiTersedia
                        ? `${selectedDetailSkor.jarakKm} km · ${
                            selectedDetailSkor.sumberLokasi === 'kunjungan_sebelumnya'
                              ? `dari tiket ${selectedDetailSkor.kunjunganReferensiKode || 'sebelumnya'}`
                              : 'dari posisi petugas'
                          }`
                        : 'Koordinat belum lengkap'}
                    </span>
                  </div>

                  <div className="inspector-svg-map">
                    <svg viewBox="0 0 560 116" fill="none" role="img" aria-label="Visualisasi rute petugas menuju lokasi klien">
                      <path d="M0 29 H560 M0 58 H560 M0 87 H560" stroke="#E2E8F0" />
                      <path d="M 55 78 Q 180 20, 295 60 T 500 40" stroke="#CBD5E1" strokeWidth="3" />
                      <path
                        d="M 55 78 Q 180 20, 295 60 T 500 40"
                        stroke={activeDetail.status === 'gagal' ? '#EF4444' : '#102B57'}
                        strokeWidth="2.5"
                        strokeDasharray="6 6"
                      />
                      <circle cx="55" cy="78" r="6" fill="#102B57" stroke="#FFFFFF" strokeWidth="2" />
                      <text x="28" y="102" fill="#475569" fontFamily="JetBrains Mono" fontSize="10" fontWeight="600">
                        GPS PETUGAS
                      </text>
                      <circle
                        cx={
                          activeDetail.status === 'tiba' || activeDetail.status === 'selesai'
                            ? 482
                            : activeDetail.status === 'dalam_perjalanan'
                              ? 295
                              : 135
                        }
                        cy={
                          activeDetail.status === 'tiba' || activeDetail.status === 'selesai'
                            ? 44
                            : activeDetail.status === 'dalam_perjalanan'
                              ? 60
                              : 56
                        }
                        r="11"
                        fill="#102B57"
                        fillOpacity="0.18"
                      />
                      <circle
                        cx={
                          activeDetail.status === 'tiba' || activeDetail.status === 'selesai'
                            ? 482
                            : activeDetail.status === 'dalam_perjalanan'
                              ? 295
                              : 135
                        }
                        cy={
                          activeDetail.status === 'tiba' || activeDetail.status === 'selesai'
                            ? 44
                            : activeDetail.status === 'dalam_perjalanan'
                              ? 60
                              : 56
                        }
                        r="5.5"
                        fill="#102B57"
                        stroke="#FFFFFF"
                        strokeWidth="2"
                      />
                      <text x="225" y="90" fill="#102B57" fontFamily="JetBrains Mono" fontSize="10" fontWeight="700">
                        {(activeDetail.petugas?.user?.nama || 'BELUM DITUGASKAN').toUpperCase()}
                      </text>
                      <circle cx="500" cy="40" r="11" fill="#EF4444" fillOpacity="0.18" />
                      <circle cx="500" cy="40" r="6" fill="#EF4444" stroke="#FFFFFF" strokeWidth="2" />
                      <text x="415" y="68" fill="#DC2626" fontFamily="JetBrains Mono" fontSize="10" fontWeight="600">
                        {activeDetail.klien?.latitude != null
                          ? `${activeDetail.klien.latitude}, ${activeDetail.klien.longitude}`
                          : 'LOKASI KLIEN'}
                      </text>
                    </svg>
                  </div>

                  <div className="inspector-route-footer">
                    <div className="inspector-officer-info">
                      <span>Petugas Ditugaskan</span>
                      <strong>{activeDetail.petugas?.user?.nama || 'Belum Ditugaskan'}</strong>
                    </div>
                    <div className="inspector-route-btns">
                      {activeDetail.klien?.latitude != null && activeDetail.klien?.longitude != null && (
                        <a
                          href={`https://www.google.com/maps/dir/?api=1&destination=${activeDetail.klien.latitude},${activeDetail.klien.longitude}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="sambang-btn sambang-btn-primary sambang-btn-sm"
                        >
                          Buka Rute Maps
                        </a>
                      )}
                      {activeDetail.klien?.noTelepon ? (
                        <a
                          href={`tel:${activeDetail.klien.noTelepon}`}
                          className="sambang-btn sambang-btn-secondary sambang-btn-sm"
                        >
                          Hubungi Klien
                        </a>
                      ) : (
                        <button type="button" disabled className="sambang-btn sambang-btn-secondary sambang-btn-sm" style={{ opacity: 0.55 }}>
                          Kontak Kosong
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* 3. FIELD DETAILS, DATA TAMBAHAN, CHECKLIST & RIWAYAT */}
                <div className="sambang-card inspector-details-card">
                  {activeDetail.status === 'gagal' && (
                    <div className="sambang-error">
                      <strong>Alasan Kegagalan:</strong>{' '}
                      {activeDetail.alasanGagal || 'Tidak ada keterangan alasan gagal.'}
                    </div>
                  )}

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

                  <div className="drawer-section">
                    <h3 className="drawer-section-title">Catatan Lapangan</h3>
                    <p className="info-catatan-body" style={{ margin: 0 }}>
                      {activeDetail.catatan || 'Tidak ada catatan khusus.'}
                    </p>
                  </div>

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
              </>
            )}
          </section>
        </div>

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
      </div>
    </AppLayout>
  )
}

export default DaftarKunjungan
