import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  getNotifikasi,
  tandaiNotifikasiDibaca,
  tandaiSemuaNotifikasiDibaca,
} from '../services/notifikasiService'
import { createAuthSocket } from '../services/socket'
import { formatTanggalJam, getNotifikasiStyle } from '../utils/kunjunganHelper'
import './AppLayout.css'

function AppLayout({ children, onOpenSearch }) {
  const navigate = useNavigate()
  const location = useLocation()
  const user = JSON.parse(localStorage.getItem('user') || 'null')
  const role = user?.role || 'petugas'
  const nama = user?.nama || 'Pengguna'
  const initials = nama
    .split(' ')
    .map((w) => w[0])
    .join('')
    .substring(0, 2)
    .toUpperCase() || 'RK'

  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [showNotif, setShowNotif] = useState(false)
  const [notifItems, setNotifItems] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [markingAll, setMarkingAll] = useState(false)
  const notifRef = useRef(null)

  const muatNotifikasi = async () => {
    const token = localStorage.getItem('token')
    if (!token) return
    try {
      const res = await getNotifikasi(15)
      setNotifItems(res?.items || [])
      setUnreadCount(res?.unreadCount || 0)
    } catch {
      // Abaikan kegagalan polling latar belakang
    }
  }

  useEffect(() => {
    const token = localStorage.getItem('token')
    if (!token) return undefined

    let aktif = true
    const ambilNotif = async () => {
      try {
        const res = await getNotifikasi(15)
        if (!aktif) return
        setNotifItems(res?.items || [])
        setUnreadCount(res?.unreadCount || 0)
      } catch {
        // Abaikan error polling
      }
    }

    ambilNotif()
    const socket = createAuthSocket()
    socket.on('notifikasi:baru', () => {
      if (aktif) ambilNotif()
    })

    const intervalId = setInterval(ambilNotif, 30000)
    return () => {
      aktif = false
      clearInterval(intervalId)
      socket.disconnect()
    }
  }, [location.pathname])

  useEffect(() => {
    const handlePointerDown = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setShowNotif(false)
      }
    }
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        if (typeof onOpenSearch === 'function') {
          onOpenSearch()
        } else {
          navigate('/kunjungan', { state: { focusSearch: true } })
        }
      }
      if (e.key === 'Escape') {
        setShowNotif(false)
        setSidebarOpen(false)
      }
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [navigate, onOpenSearch])

  const handleLogout = () => {
    localStorage.removeItem('token')
    localStorage.removeItem('user')
    navigate('/login')
  }

  const handleSearchClick = () => {
    if (typeof onOpenSearch === 'function') {
      onOpenSearch()
      return
    }
    navigate('/kunjungan', { state: { focusSearch: true } })
  }

  const handleToggleNotif = () => {
    const next = !showNotif
    setShowNotif(next)
    if (next) muatNotifikasi()
  }

  const handleClickNotifItem = async (item) => {
    setShowNotif(false)
    if (!item.dibaca) {
      try {
        await tandaiNotifikasiDibaca(item.id)
        setNotifItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, dibaca: true } : n)))
        setUnreadCount((prev) => Math.max(0, prev - 1))
      } catch {
        // Tetap lanjutkan navigasi
      }
    }
    if (item.kunjunganId) {
      navigate('/kunjungan', {
        state: { openKunjunganId: item.kunjunganId, notifId: item.id },
      })
    }
  }

  const handleTandaiSemuaDibaca = async () => {
    setMarkingAll(true)
    try {
      await tandaiSemuaNotifikasiDibaca()
      setNotifItems((prev) => prev.map((n) => ({ ...n, dibaca: true })))
      setUnreadCount(0)
    } catch {
      // Abaikan
    } finally {
      setMarkingAll(false)
    }
  }

  return (
    <div className="app-shell">
      {sidebarOpen && (
        <div
          className="app-sidebar-backdrop"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* LEFT SIDEBAR: ROYAL NAVY */}
      <aside className={`app-sidebar ${sidebarOpen ? 'open' : ''}`} aria-label="Sidebar Navigasi">
        <div className="app-sidebar-scroll">
          <div className="app-sidebar-brand-row">
            <Link to="/dashboard" className="app-sidebar-brand" onClick={() => setSidebarOpen(false)}>
              <span className="app-sidebar-brand-top">
                <span className="app-sidebar-brand-name">RuteKu</span>
                <span className="app-sidebar-live-dot" aria-hidden="true" />
              </span>
              <span className="app-sidebar-brand-sub">FIELD DISPATCH</span>
            </Link>
            <button
              type="button"
              className="app-sidebar-close"
              onClick={() => setSidebarOpen(false)}
              aria-label="Tutup menu"
            >
              ×
            </button>
          </div>

          <nav className="app-nav" aria-label="Navigasi Utama">
            <div>
              <p className="app-nav-group-label">Operasional</p>
              <div className="app-nav-list">
                <Link
                  to="/dashboard"
                  onClick={() => setSidebarOpen(false)}
                  className={`app-nav-link ${location.pathname === '/dashboard' ? 'active' : ''}`}
                >
                  <span className="app-nav-link-left">
                    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="3" y="3" width="7" height="9" rx="1.5" />
                      <rect x="14" y="3" width="7" height="5" rx="1.5" />
                      <rect x="14" y="12" width="7" height="9" rx="1.5" />
                      <rect x="3" y="16" width="7" height="5" rx="1.5" />
                    </svg>
                    <span>Dashboard</span>
                  </span>
                </Link>

                <Link
                  to="/kunjungan"
                  onClick={() => setSidebarOpen(false)}
                  className={`app-nav-link ${location.pathname === '/kunjungan' || location.pathname === '/kunjungan/baru' ? 'active' : ''}`}
                >
                  <span className="app-nav-link-left">
                    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
                      <rect x="8" y="2" width="8" height="4" rx="1" />
                      <path d="m9 14 2 2 4-4" />
                    </svg>
                    <span>{role === 'admin' ? 'Daftar Kunjungan' : 'Tugas Saya'}</span>
                  </span>
                </Link>
              </div>
            </div>

            {role === 'admin' && (
              <div>
                <p className="app-nav-group-label">Manajemen &amp; Master Data</p>
                <div className="app-nav-list">
                  <Link
                    to="/klien"
                    onClick={() => setSidebarOpen(false)}
                    className={`app-nav-link ${location.pathname === '/klien' ? 'active' : ''}`}
                  >
                    <span className="app-nav-link-left">
                      <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                        <circle cx="9" cy="7" r="4" />
                        <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                      </svg>
                      <span>Kelola Klien</span>
                    </span>
                  </Link>

                  <Link
                    to="/petugas"
                    onClick={() => setSidebarOpen(false)}
                    className={`app-nav-link ${location.pathname === '/petugas' ? 'active' : ''}`}
                  >
                    <span className="app-nav-link-left">
                      <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                        <circle cx="8.5" cy="7" r="4" />
                        <polyline points="17 11 19 13 23 9" />
                      </svg>
                      <span>Petugas Lapangan</span>
                    </span>
                  </Link>

                  <Link
                    to="/jenis-layanan"
                    onClick={() => setSidebarOpen(false)}
                    className={`app-nav-link ${location.pathname === '/jenis-layanan' ? 'active' : ''}`}
                  >
                    <span className="app-nav-link-left">
                      <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <line x1="4" y1="21" x2="4" y2="14" />
                        <line x1="4" y1="10" x2="4" y2="3" />
                        <line x1="12" y1="21" x2="12" y2="12" />
                        <line x1="12" y1="8" x2="12" y2="3" />
                        <line x1="20" y1="21" x2="20" y2="16" />
                        <line x1="20" y1="12" x2="20" y2="3" />
                        <line x1="1" y1="14" x2="7" y2="14" />
                        <line x1="9" y1="8" x2="15" y2="8" />
                        <line x1="17" y1="16" x2="23" y2="16" />
                      </svg>
                      <span>Jenis Layanan</span>
                    </span>
                  </Link>

                  <Link
                    to="/kualifikasi"
                    onClick={() => setSidebarOpen(false)}
                    className={`app-nav-link ${location.pathname === '/kualifikasi' ? 'active' : ''}`}
                  >
                    <span className="app-nav-link-left">
                      <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="8" r="6" />
                        <path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11" />
                      </svg>
                      <span>Kualifikasi</span>
                    </span>
                  </Link>
                </div>
              </div>
            )}

            <div>
              <p className="app-nav-group-label">Publik</p>
              <div className="app-nav-list">
                <Link to="/cek-status" onClick={() => setSidebarOpen(false)} className="app-nav-link">
                  <span className="app-nav-link-left">
                    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M2 9a3 3 0 0 1 3-3h14a3 3 0 0 1 3 3v0a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3z" />
                      <path d="M2 15a3 3 0 0 1 3-3h14a3 3 0 0 1 3 3v0a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3z" />
                    </svg>
                    <span>Portal Klien</span>
                  </span>
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M7 17 17 7M8 7h9v9" />
                  </svg>
                </Link>
              </div>
            </div>
          </nav>
        </div>

        <div className="app-sidebar-footer">
          <div className="app-sidebar-status-box">
            <div className="app-sidebar-status-head">
              <span>Status Sistem</span>
              <span className="app-sidebar-live-pill">
                <span className="app-sidebar-live-dot" aria-hidden="true" />
                LIVE
              </span>
            </div>
            <p className="app-sidebar-status-text">Socket.io &amp; Model B Aktif</p>
          </div>

          <button type="button" onClick={handleLogout} className="app-sidebar-logout">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
            <span>Keluar</span>
          </button>
        </div>
      </aside>

      {/* RIGHT MAIN COLUMN */}
      <div className="app-main-col">
        <header className="app-topbar">
          <div className="app-topbar-inner">
            <div className="app-topbar-left">
              <button
                type="button"
                className="app-hamburger"
                onClick={() => setSidebarOpen(true)}
                aria-label="Buka menu navigasi"
              >
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <line x1="4" y1="7" x2="20" y2="7" />
                  <line x1="4" y1="12" x2="20" y2="12" />
                  <line x1="4" y1="17" x2="20" y2="17" />
                </svg>
              </button>

              <button type="button" onClick={handleSearchClick} className="app-search-trigger">
                <span className="app-search-trigger-left">
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="11" cy="11" r="8" />
                    <line x1="21" y1="21" x2="16.65" y2="16.65" />
                  </svg>
                  <span>Cari tiket, klien, atau petugas...</span>
                </span>
                <kbd className="app-search-kbd">Ctrl K</kbd>
              </button>
            </div>

            <div className="app-topbar-right">
              <div className="app-bell-wrap" ref={notifRef}>
                <button
                  type="button"
                  onClick={handleToggleNotif}
                  className="app-bell-btn"
                  aria-label="Buka notifikasi"
                  aria-expanded={showNotif}
                >
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                    <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                  </svg>
                  {unreadCount > 0 && (
                    <span className="app-bell-badge">{unreadCount > 9 ? '9+' : unreadCount}</span>
                  )}
                </button>

                {showNotif && (
                  <div className="app-notif-popover">
                    <div className="app-notif-head">
                      <strong>Notifikasi</strong>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={handleTandaiSemuaDibaca}
                          disabled={markingAll}
                          className="app-notif-mark-btn"
                        >
                          {markingAll ? '...' : 'Tandai dibaca'}
                        </button>
                      )}
                    </div>
                    <div className="app-notif-list">
                      {notifItems.length === 0 ? (
                        <p className="nav-notif-empty">Belum ada notifikasi.</p>
                      ) : (
                        notifItems.map((item) => {
                          const style = getNotifikasiStyle(item.jenisNotifikasi)
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => handleClickNotifItem(item)}
                              className={`app-notif-item ${item.dibaca ? '' : 'unread'}`}
                            >
                              <span className={`app-notif-dot ${style.dotCls}`} />
                              <div className="app-notif-copy">
                                <p>{item.pesan}</p>
                                <span>{formatTanggalJam(item.createdAt)}</span>
                              </div>
                            </button>
                          )
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="app-user-chip">
                <span className="app-user-avatar">{initials}</span>
                <div className="app-user-meta">
                  <strong>{nama}</strong>
                  <span>{role === 'admin' ? 'Admin' : 'Petugas'}</span>
                </div>
              </div>
            </div>
          </div>
        </header>

        <main className="app-content-area">{children}</main>
      </div>
    </div>
  )
}

export default AppLayout
