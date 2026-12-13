import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Navbar from '../components/Navbar'
import { getAllKlien, createKlien, updateKlien, deleteKlien } from '../services/masterDataService'
import '../styles/Sambang.css'

function KelolaKlien() {
  const [klienList, setKlienList] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [nama, setNama] = useState('')
  const [noTelepon, setNoTelepon] = useState('')
  const [alamat, setAlamat] = useState('')
  const [latitude, setLatitude] = useState('')
  const [longitude, setLongitude] = useState('')
  const [dataTambahanRows, setDataTambahanRows] = useState([])
  const [loadingGps, setLoadingGps] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const [editId, setEditId] = useState(null)

  const ambilData = async () => {
    try {
      const data = await getAllKlien()
      setKlienList(data || [])
    } catch {
      setError('Gagal mengambil data klien')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let aktif = true
    const muatAwal = async () => {
      try {
        const data = await getAllKlien()
        if (aktif) setKlienList(data || [])
      } catch {
        if (aktif) setError('Gagal mengambil data klien')
      } finally {
        if (aktif) setLoading(false)
      }
    }
    muatAwal()
    return () => {
      aktif = false
    }
  }, [])

  const resetForm = () => {
    setEditId(null)
    setNama('')
    setNoTelepon('')
    setAlamat('')
    setLatitude('')
    setLongitude('')
    setDataTambahanRows([])
  }

  const handleEditClick = (klien) => {
    setEditId(klien.id)
    setNama(klien.nama)
    setNoTelepon(klien.noTelepon)
    setAlamat(klien.alamat || '')
    setLatitude(klien.latitude !== null && klien.latitude !== undefined ? String(klien.latitude) : '')
    setLongitude(klien.longitude !== null && klien.longitude !== undefined ? String(klien.longitude) : '')
    const entries =
      klien.dataTambahan && typeof klien.dataTambahan === 'object' && !Array.isArray(klien.dataTambahan)
        ? Object.entries(klien.dataTambahan).map(([kunci, nilai]) => ({
            kunci: String(kunci),
            nilai: String(nilai ?? ''),
          }))
        : []
    setDataTambahanRows(entries)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const handleTambahAtribut = () => {
    setDataTambahanRows((prev) => [...prev, { kunci: '', nilai: '' }])
  }

  const handleUbahAtribut = (idx, field, value) => {
    setDataTambahanRows((prev) => prev.map((row, i) => (i === idx ? { ...row, [field]: value } : row)))
  }

  const handleHapusAtribut = (idx) => {
    setDataTambahanRows((prev) => prev.filter((_, i) => i !== idx))
  }

  const handleAmbilGps = () => {
    if (!navigator.geolocation) {
      setError('Browser Anda tidak mendukung pengambilan lokasi GPS.')
      return
    }
    setError('')
    setLoadingGps(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitude(pos.coords.latitude.toFixed(6))
        setLongitude(pos.coords.longitude.toFixed(6))
        setLoadingGps(false)
      },
      () => {
        setError('Gagal mengambil lokasi GPS. Pastikan izin lokasi diaktifkan atau isi koordinat secara manual.')
        setLoadingGps(false)
      },
      { enableHighAccuracy: true, timeout: 10000 }
    )
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')

    const latTerisi = String(latitude).trim() !== ''
    const lonTerisi = String(longitude).trim() !== ''
    if (latTerisi !== lonTerisi) {
      setError('Latitude dan longitude harus diisi bersamaan (atau kosongkan keduanya).')
      return
    }

    const dataTambahanObj = {}
    for (const row of dataTambahanRows) {
      const k = row.kunci.trim()
      const v = row.nilai.trim()
      if (k && v) {
        dataTambahanObj[k] = v
      }
    }

    const payload = {
      nama,
      noTelepon,
      alamat,
      latitude: latTerisi ? Number(latitude) : null,
      longitude: lonTerisi ? Number(longitude) : null,
      dataTambahan: Object.keys(dataTambahanObj).length > 0 ? dataTambahanObj : null,
    }

    setSubmitting(true)
    try {
      if (editId) {
        await updateKlien(editId, payload)
      } else {
        await createKlien(payload)
      }
      resetForm()
      await ambilData()
    } catch (err) {
      setError(err.response?.data?.pesan || 'Gagal menyimpan data klien')
    } finally {
      setSubmitting(false)
    }
  }

  const handleDelete = async (id) => {
    if (!confirm('Yakin ingin menghapus klien ini?')) return

    try {
      await deleteKlien(id)
      await ambilData()
    } catch (err) {
      alert(err.response?.data?.pesan || 'Gagal menghapus klien (kemungkinan masih memiliki riwayat kunjungan)')
    }
  }

  return (
    <div style={{ minHeight: '100vh', background: '#f8fafc', paddingBottom: '80px' }}>
      <Navbar />

      <main style={{ maxWidth: '1120px', margin: '0 auto', padding: '28px 24px', display: 'flex', flexDirection: 'column', gap: '24px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h1 style={{ margin: 0, fontSize: '26px', fontWeight: 800, color: 'var(--sambang-navy)' }}>
              Kelola Klien
            </h1>
            <p style={{ margin: '4px 0 0', fontSize: '13.5px', color: 'var(--sambang-muted)' }}>
              Kelola direktori klien, kontak, dan koordinat lokasi untuk perhitungan prioritas jarak.
            </p>
          </div>
          <Link to="/kunjungan" className="sambang-btn sambang-btn-secondary sambang-btn-sm">
            Lihat Kunjungan
          </Link>
        </div>

        {/* Form Card */}
        <form onSubmit={handleSubmit} className="sambang-card" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 750, color: 'var(--sambang-navy)' }}>
            {editId ? 'Edit Data Klien' : 'Tambah Klien Baru'}
          </h2>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px' }}>
            <div className="sambang-field">
              <label>Nama Klien *</label>
              <div className="sambang-field-wrap">
                <input
                  type="text"
                  placeholder="Contoh: Budi Santoso"
                  value={nama}
                  onChange={(e) => setNama(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="sambang-field">
              <label>Nomor Telepon / WhatsApp *</label>
              <div className="sambang-field-wrap">
                <input
                  type="text"
                  placeholder="Contoh: 081234567890"
                  value={noTelepon}
                  onChange={(e) => setNoTelepon(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="sambang-field">
              <label>Alamat Lengkap</label>
              <div className="sambang-field-wrap">
                <input
                  type="text"
                  placeholder="Contoh: Jl. Melati No. 12, Purwokerto"
                  value={alamat}
                  onChange={(e) => setAlamat(e.target.value)}
                />
              </div>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '14px', alignItems: 'end' }}>
            <div className="sambang-field">
              <label>Latitude (opsional)</label>
              <div className="sambang-field-wrap">
                <input
                  type="number"
                  step="any"
                  min="-90"
                  max="90"
                  placeholder="Contoh: -7.4197"
                  value={latitude}
                  onChange={(e) => setLatitude(e.target.value)}
                />
              </div>
            </div>

            <div className="sambang-field">
              <label>Longitude (opsional)</label>
              <div className="sambang-field-wrap">
                <input
                  type="number"
                  step="any"
                  min="-180"
                  max="180"
                  placeholder="Contoh: 109.2379"
                  value={longitude}
                  onChange={(e) => setLongitude(e.target.value)}
                />
              </div>
            </div>

            <div>
              <button
                type="button"
                onClick={handleAmbilGps}
                disabled={loadingGps}
                className="sambang-btn sambang-btn-secondary"
                style={{ width: '100%', minHeight: '49px' }}
              >
                {loadingGps ? 'Mengambil GPS...' : 'Ambil Lokasi GPS'}
              </button>
            </div>
          </div>

          {/* Data Tambahan Lintas Sektor (JSON fleksibel) */}
          <div className="sambang-field">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
              <label style={{ margin: 0 }}>Data Tambahan Lintas Sektor (opsional)</label>
              <button
                type="button"
                onClick={handleTambahAtribut}
                className="sambang-btn sambang-btn-secondary sambang-btn-sm"
              >
                + Tambah Atribut
              </button>
            </div>
            <span style={{ fontSize: '11.5px', color: 'var(--sambang-muted)' }}>
              Contoh: Golongan Darah, Riwayat Alergi (kesehatan), atau ID Pelanggan PLN / Tipe AC (teknik).
            </span>

            {dataTambahanRows.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '4px' }}>
                {dataTambahanRows.map((row, idx) => (
                  <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: '8px', alignItems: 'center' }}>
                    <div className="sambang-field-wrap" style={{ height: '42px' }}>
                      <input
                        type="text"
                        placeholder="Nama field (mis. Golongan Darah)"
                        value={row.kunci}
                        onChange={(e) => handleUbahAtribut(idx, 'kunci', e.target.value)}
                      />
                    </div>
                    <div className="sambang-field-wrap" style={{ height: '42px' }}>
                      <input
                        type="text"
                        placeholder="Isi nilai (mis. O+)"
                        value={row.nilai}
                        onChange={(e) => handleUbahAtribut(idx, 'nilai', e.target.value)}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => handleHapusAtribut(idx)}
                      className="sambang-btn-icon"
                      aria-label="Hapus atribut"
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {error && <p className="sambang-error">{error}</p>}

          <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-start' }}>
            <button
              type="submit"
              disabled={submitting}
              className="sambang-btn sambang-btn-primary sambang-btn-sm"
            >
              {submitting ? 'Menyimpan...' : editId ? 'Perbarui Klien' : 'Tambah Klien'}
            </button>

            {editId && (
              <button
                type="button"
                onClick={resetForm}
                className="sambang-btn sambang-btn-secondary sambang-btn-sm"
              >
                Batal
              </button>
            )}
          </div>
        </form>

        {/* Table */}
        <div className="sambang-table-wrap">
          <table className="sambang-table">
            <thead>
              <tr>
                <th>No</th>
                <th>Nama Klien</th>
                <th>No. Telepon</th>
                <th>Alamat</th>
                <th>Koordinat Lokasi</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="6" style={{ textAlign: 'center', padding: '24px' }}>Memuat data klien...</td>
                </tr>
              ) : (
                klienList.map((k, idx) => (
                  <tr key={k.id}>
                    <td>{idx + 1}</td>
                    <td>
                      <strong>{k.nama}</strong>
                      {k.dataTambahan && typeof k.dataTambahan === 'object' && Object.keys(k.dataTambahan).length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '4px' }}>
                          {Object.entries(k.dataTambahan).map(([key, val]) => (
                            <span
                              key={key}
                              style={{
                                fontSize: '10.5px',
                                background: '#f1f5f9',
                                color: '#475569',
                                padding: '2px 7px',
                                borderRadius: '6px',
                              }}
                            >
                              {key}: <strong>{String(val)}</strong>
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td>{k.noTelepon}</td>
                    <td>{k.alamat || '-'}</td>
                    <td>
                      {k.latitude !== null && k.latitude !== undefined && k.longitude !== null && k.longitude !== undefined ? (
                        <a
                          href={`https://www.google.com/maps?q=${k.latitude},${k.longitude}`}
                          target="_blank"
                          rel="noreferrer"
                          className="sambang-badge badge-selesai"
                          style={{ textDecoration: 'none', fontFamily: 'monospace' }}
                          title="Buka di Google Maps"
                        >
                          {Number(k.latitude).toFixed(4)}, {Number(k.longitude).toFixed(4)}
                        </a>
                      ) : (
                        <span style={{ fontSize: '12px', color: 'var(--sambang-muted)' }}>Belum diisi</span>
                      )}
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '12px' }}>
                        <button
                          type="button"
                          onClick={() => handleEditClick(k)}
                          style={{ border: 0, background: 'transparent', color: 'var(--sambang-blue)', fontWeight: 650, cursor: 'pointer', fontSize: '12.5px' }}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(k.id)}
                          style={{ border: 0, background: 'transparent', color: '#ef4444', fontWeight: 650, cursor: 'pointer', fontSize: '12.5px' }}
                        >
                          Hapus
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
              {!loading && klienList.length === 0 && (
                <tr>
                  <td colSpan="6" style={{ textAlign: 'center', padding: '24px', color: 'var(--sambang-muted)' }}>
                    Belum ada data klien.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  )
}

export default KelolaKlien
