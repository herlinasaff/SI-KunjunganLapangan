import { useEffect, useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import Navbar from '../components/Navbar'
import { createKunjungan, getAllKunjungan } from '../services/kunjunganService'
import { getAllKlien, getAllPetugas, getAllJenisLayanan } from '../services/masterDataService'
import { hitungPratinjauPrioritas } from '../utils/prioritasHelper'
import {
  filterPetugasSesuaiLayanan,
  deteksiBentrokLokal,
  formatRentangJam,
} from '../utils/kunjunganHelper'
import '../styles/Sambang.css'

function BuatKunjungan() {
  const navigate = useNavigate()

  const [klienList, setKlienList] = useState([])
  const [petugasList, setPetugasList] = useState([])
  const [jenisLayananList, setJenisLayananList] = useState([])
  const [kunjunganList, setKunjunganList] = useState([])

  const [klienId, setKlienId] = useState('')
  const [petugasId, setPetugasId] = useState('')
  const [jenisLayananId, setJenisLayananId] = useState('')
  const [tanggal, setTanggal] = useState('')
  const [waktu, setWaktu] = useState('09:00')
  const [tingkatUrgensi, setTingkatUrgensi] = useState('sedang')
  const [catatan, setCatatan] = useState('')

  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    let aktif = true
    const ambilMasterData = async () => {
      try {
        const [klien, petugas, jenisLayanan, kunjungan] = await Promise.all([
          getAllKlien(),
          getAllPetugas(),
          getAllJenisLayanan(),
          getAllKunjungan(),
        ])
        if (!aktif) return
        setKlienList(klien || [])
        setPetugasList(petugas || [])
        setJenisLayananList(jenisLayanan || [])
        setKunjunganList(kunjungan || [])
      } catch {
        if (aktif) setError('Gagal mengambil data master')
      }
    }

    ambilMasterData()
    return () => {
      aktif = false
    }
  }, [])

  const layananTerpilih = jenisLayananList.find((j) => String(j.id) === String(jenisLayananId)) || null
  const petugasCocok = filterPetugasSesuaiLayanan(petugasList, layananTerpilih)
  const bentrok = deteksiBentrokLokal({
    kunjunganList,
    petugasId,
    tanggal,
    waktu,
    estimasiDurasiMenit: layananTerpilih?.estimasiDurasi,
  })

  const handleLayananChange = (newId) => {
    setJenisLayananId(newId)
    setError('')
    if (petugasId) {
      const layananBaru = jenisLayananList.find((j) => String(j.id) === String(newId))
      const cocok = filterPetugasSesuaiLayanan(petugasList, layananBaru)
      if (!cocok.some((p) => String(p.id) === String(petugasId))) {
        setPetugasId('')
      }
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')

    if (!klienId || !jenisLayananId || !tanggal || !waktu) {
      setError('Mohon lengkapi semua bidang yang bertanda bintang (*).')
      return
    }

    setLoading(true)
    try {
      const combinedDateTime = new Date(`${tanggal}T${waktu}`).toISOString()
      await createKunjungan({
        klienId: parseInt(klienId),
        petugasId: petugasId ? parseInt(petugasId) : null,
        jenisLayananId: parseInt(jenisLayananId),
        jadwalMulai: combinedDateTime,
        tingkatUrgensi,
        catatan: catatan.trim() || null,
      })

      navigate('/kunjungan')
    } catch (err) {
      setError(err.response?.data?.pesan || 'Gagal membuat kunjungan')
    } finally {
      setLoading(false)
    }
  }

  const pratinjauPrioritas = hitungPratinjauPrioritas({
    tanggal,
    waktu,
    jenisLayanan: layananTerpilih,
    klien: klienList.find((k) => String(k.id) === String(klienId)),
    petugas: petugasList.find((p) => String(p.id) === String(petugasId)),
    tingkatUrgensi,
  })

  return (
    <div style={{ minHeight: '100vh', background: '#f8fafc', paddingBottom: '60px' }}>
      <Navbar />

      <main style={{ maxWidth: '620px', margin: '32px auto', padding: '0 20px' }}>
        <div style={{ marginBottom: '16px' }}>
          <Link
            to="/kunjungan"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              color: 'var(--sambang-blue)',
              fontSize: '13px',
              fontWeight: 650,
              textDecoration: 'none',
            }}
          >
            ← Kembali ke Daftar Kunjungan
          </Link>
        </div>

        <div className="sambang-card" style={{ padding: '32px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
            <h1 style={{ margin: 0, fontSize: '22px', fontWeight: 800, color: 'var(--sambang-navy)' }}>
              Buat Kunjungan Baru
            </h1>
            <Link to="/kunjungan" className="sambang-btn-icon">
              ✕
            </Link>
          </div>

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            <div className="sambang-field">
              <label>Pilih Klien *</label>
              <div style={{ display: 'flex', gap: '10px' }}>
                <div className="sambang-field-wrap">
                  <select
                    value={klienId}
                    onChange={(e) => setKlienId(e.target.value)}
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
                <Link to="/klien" className="sambang-btn sambang-btn-secondary sambang-btn-sm" style={{ whiteSpace: 'nowrap' }}>
                  + Klien Baru
                </Link>
              </div>
            </div>

            <div className="sambang-field">
              <label>Jenis Layanan *</label>
              <div className="sambang-field-wrap">
                <select
                  value={jenisLayananId}
                  onChange={(e) => handleLayananChange(e.target.value)}
                  required
                >
                  <option value="">Pilih jenis layanan</option>
                  {jenisLayananList.map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.namaLayanan} ({j.estimasiDurasi} mnt · {j.kualifikasi?.namaKualifikasi || '-'})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
              <div className="sambang-field">
                <label>Tanggal *</label>
                <div className="sambang-field-wrap">
                  <input
                    type="date"
                    value={tanggal}
                    onChange={(e) => setTanggal(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="sambang-field">
                <label>Waktu *</label>
                <div className="sambang-field-wrap">
                  <input
                    type="time"
                    value={waktu}
                    onChange={(e) => setWaktu(e.target.value)}
                    required
                  />
                </div>
              </div>
            </div>

            <div className="sambang-field">
              <label>Petugas</label>
              <div className="sambang-field-wrap">
                <select
                  value={petugasId}
                  onChange={(e) => setPetugasId(e.target.value)}
                >
                  <option value="">Belum ditugaskan (opsional)</option>
                  {petugasCocok.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.user?.nama} {p.areaKerja ? `— ${p.areaKerja}` : ''}
                    </option>
                  ))}
                </select>
              </div>
              {layananTerpilih && (
                <span style={{ fontSize: '11.5px', color: 'var(--sambang-muted)' }}>
                  {petugasCocok.length > 0
                    ? `Menampilkan ${petugasCocok.length} petugas berkualifikasi "${layananTerpilih.kualifikasi?.namaKualifikasi || '-'}".`
                    : `Belum ada petugas berkualifikasi "${layananTerpilih.kualifikasi?.namaKualifikasi || '-'}".`}
                </span>
              )}
            </div>

            {bentrok && (
              <div className="sambang-error">
                <strong>Peringatan Bentrok Jadwal:</strong> Petugas ini sudah memiliki kunjungan{' '}
                <strong>{bentrok.kodeTiket}</strong> ({bentrok.klien?.nama || '-'}) pada{' '}
                {formatRentangJam(bentrok.jadwalMulai, bentrok.jenisLayanan?.estimasiDurasi)}.
              </div>
            )}

            <div className="sambang-field">
              <label>Tingkat Urgensi Kasus *</label>
              <div style={{ display: 'flex', gap: '20px', padding: '6px 0' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '13px', fontWeight: 600 }}>
                  <input
                    type="radio"
                    name="prio"
                    value="rendah"
                    checked={tingkatUrgensi === 'rendah'}
                    onChange={(e) => setTingkatUrgensi(e.target.value)}
                  />
                  <span>Rendah</span>
                </label>

                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '13px', fontWeight: 600 }}>
                  <input
                    type="radio"
                    name="prio"
                    value="sedang"
                    checked={tingkatUrgensi === 'sedang'}
                    onChange={(e) => setTingkatUrgensi(e.target.value)}
                  />
                  <span>Sedang</span>
                </label>

                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '13px', fontWeight: 600 }}>
                  <input
                    type="radio"
                    name="prio"
                    value="tinggi"
                    checked={tingkatUrgensi === 'tinggi'}
                    onChange={(e) => setTingkatUrgensi(e.target.value)}
                  />
                  <span>Tinggi</span>
                </label>
              </div>
              <span style={{ fontSize: '11.5px', color: 'var(--sambang-muted)' }}>
                Berkontribusi 20% terhadap skor prioritas (80% dihitung otomatis dari waktu &amp; lokasi sesuai bobot layanan).
              </span>
            </div>

            {pratinjauPrioritas && (
              <div className="sambang-note" style={{ flexDirection: 'column', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                  <strong style={{ fontSize: '12.5px', color: 'var(--sambang-navy)' }}>
                    Estimasi Skor Prioritas Otomatis
                  </strong>
                  <span className={`sambang-badge ${pratinjauPrioritas.cls}`}>
                    ● {pratinjauPrioritas.label} ({pratinjauPrioritas.skorTeks}/100)
                  </span>
                </div>
                <p style={{ margin: 0, fontSize: '11.5px' }}>
                  Waktu: <strong>{pratinjauPrioritas.skorWaktu}</strong> ({pratinjauPrioritas.wWaktu}%) · Lokasi:{' '}
                  <strong>{pratinjauPrioritas.skorLokasi}</strong> ({pratinjauPrioritas.wLokasi}%
                  {pratinjauPrioritas.lokasiTersedia ? `, ${pratinjauPrioritas.jarakKm} km` : ', netral'}) · Urgensi:{' '}
                  <strong>{pratinjauPrioritas.skorUrgensi}</strong> (20%)
                </p>
              </div>
            )}

            <div className="sambang-field">
              <label>Catatan (opsional)</label>
              <textarea
                className="sambang-textarea"
                value={catatan}
                onChange={(e) => setCatatan(e.target.value)}
                placeholder="Tambahkan catatan khusus..."
                rows={3}
              />
            </div>

            {error && <p className="sambang-error">{error}</p>}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '12px' }}>
              <button
                type="button"
                onClick={() => navigate('/kunjungan')}
                className="sambang-btn sambang-btn-secondary"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={loading || Boolean(bentrok)}
                className="sambang-btn sambang-btn-primary"
              >
                {loading ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </form>
        </div>
      </main>
    </div>
  )
}

export default BuatKunjungan
