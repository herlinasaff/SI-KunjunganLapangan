import { useEffect, useRef, useState } from 'react'
import { useNavigate, Link, useLocation } from 'react-router-dom'
import SambangLogo from './SambangLogo'
import {
  getNotifikasi,
  tandaiNotifikasiDibaca,
  tandaiSemuaNotifikasiDibaca,
} from '../services/notifikasiService'
import { createAuthSocket } from '../services/socket'
import { formatTanggalJam, getNotifikasiStyle } from '../utils/kunjunganHelper'
import './Navbar.css'

function Navbar({ onOpenSearch }) {
  const navigate = useNavigate()
  const location = useLocation()
  const user = JSON.parse(localStorage.getItem('user') || 'null')
  const [showMasterDropdown, setShowMasterDropdown] = useState(false)
  const [showUserDropdown, setShowUserDropdown] = useState(false)
  const [showNotifDropdown, setShowNotifDropdown] = useState(false)
  const [showMobileDrawer, setShowMobileDrawer] = useState(false)
  const navbarRef = useRef(null)

  const [notifItems, setNotifItems] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [markingAll, setMarkingAll] = useState(false)

  const muatNotifikasi = async () => {
    const token = localStorage.getItem('token')
    if (!token) return
    try {
      const res = await getNotifikasi(15)
      setNotifItems(res?.items || [])
      setUnreadCount(res?.unreadCount || 0)
    } catch {
      // Abaikan kegagalan polling latar belakang agar tidak mengganggu navigasi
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
      if (navbarRef.current && !navbarRef.current.contains(e.target)) {
        setShowMasterDropdown(false)
        setShowUserDropdown(false)
        setShowNotifDropdown(false)
      }
    }
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setShowMasterDropdown(false)
        setShowUserDropdown(false)
        setShowNotifDropdown(false)
        setShowMobileDrawer(false)
      }
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [])

  const handleLogout = () => {
    localStorage.removeItem('token')
    localStorage.removeItem('user')
    navigate('/')
  }

  const handleSearchClick = () => {
    if (typeof onOpenSearch === 'function') {
      onOpenSearch()
      return
    }
    navigate('/kunjungan', { state: { focusSearch: true } })
  }

  const handleToggleNotif = () => {
    const nextOpen = !showNotifDropdown
    setShowNotifDropdown(nextOpen)
    setShowUserDropdown(false)
    setShowMasterDropdown(false)
    if (nextOpen) {
      muatNotifikasi()
    }
  }

  const handleClickNotifItem = async (item) => {
    setShowNotifDropdown(false)
    if (!item.dibaca) {
      try {
        await tandaiNotifikasiDibaca(item.id)
        setNotifItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, dibaca: true } : n)))
        setUnreadCount((prev) => Math.max(0, prev - 1))
      } catch {
        // Tetap navigasi meski gagal update status baca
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

  const role = user?.role || 'petugas'
  const nama = user?.nama || 'Pengguna'
  const roleLabel = role === 'admin' ? 'Administrator' : role === 'petugas' ? 'Petugas' : 'Klien'

  return (
    <>
      <header ref={navbarRef} className="sambang-top-navbar">
        <div className="navbar-container">
          <div className="navbar-left-cluster">
            <button
              type="button"
              onClick={() => setShowMobileDrawer(true)}
              className="nav-mobile-menu-btn"
              aria-label="Buka menu navigasi"
              aria-expanded={showMobileDrawer}
            >
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <line x1="4" y1="7" x2="20" y2="7" />
                <line x1="4" y1="12" x2="20" y2="12" />
                <line x1="4" y1="17" x2="20" y2="17" />
              </svg>
            </button>

            {/* Brand Logo */}
            <Link to="/dashboard" className="sambang-brand">
              <div className="sambang-logo-box sm on-light">
                <SambangLogo />
              </div>
              <div className="sambang-brand-copy">
                <span className="sambang-brand-name">RuteKu</span>
              </div>
            </Link>
          </div>

          {/* Nav Links (Desktop) */}
          <nav className="navbar-nav-links">
            <Link
              to="/dashboard"
              className={`nav-item ${location.pathname === '/dashboard' ? 'active' : ''}`}
            >
              Dashboard
            </Link>

            <Link
              to="/kunjungan"
              className={`nav-item ${location.pathname === '/kunjungan' ? 'active' : ''}`}
            >
              Daftar Kunjungan
            </Link>

            {role === 'admin' && (
              <Link
                to="/klien"
                className={`nav-item ${location.pathname === '/klien' ? 'active' : ''}`}
              >
                Kelola Klien
              </Link>
            )}

            {role === 'admin' && (
              <div className="nav-dropdown-wrap">
                <button
                  type="button"
                  onClick={() => {
                    setShowMasterDropdown((prev) => !prev)
                    setShowNotifDropdown(false)
                    setShowUserDropdown(false)
                  }}
                  className={`nav-item dropdown-btn ${
                    ['/jenis-layanan', '/kualifikasi', '/petugas'].includes(location.pathname) ? 'active' : ''
                  }`}
                >
                  <span>Master Data</span>
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2">
                    <polyline points="6 9 12 15 18 9" />
                  </svg>
                </button>

                {showMasterDropdown && (
                  <div className="nav-dropdown-menu" onMouseLeave={() => setShowMasterDropdown(false)}>
                    <Link to="/jenis-layanan" onClick={() => setShowMasterDropdown(false)}>
                      Jenis Layanan
                    </Link>
                    <Link to="/kualifikasi" onClick={() => setShowMasterDropdown(false)}>
                      Kualifikasi
                    </Link>
                    <Link to="/petugas" onClick={() => setShowMasterDropdown(false)}>
                      Kelola Petugas
                    </Link>
                  </div>
                )}
              </div>
            )}
          </nav>

          {/* Right Section: Search, Bell & User Profile */}
          <div className="navbar-right-items">
            <button
              type="button"
              onClick={handleSearchClick}
              className="nav-icon-btn"
              title="Cari kunjungan..."
              aria-label="Cari kunjungan"
            >
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
            </button>

            <div className="nav-user-profile-wrap">
              <button
                type="button"
                onClick={handleToggleNotif}
                className="nav-icon-btn"
                title={unreadCount > 0 ? `${unreadCount} notifikasi belum dibaca` : 'Notifikasi'}
                aria-label="Notifikasi"
              >
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                  <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                </svg>
                {unreadCount > 0 && (
                  <span className="nav-notif-count">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              {showNotifDropdown && (
                <div className="nav-user-dropdown nav-notif-dropdown" onMouseLeave={() => setShowNotifDropdown(false)}>
                  <div className="nav-notif-header">
                    <div>
                      <strong>Notifikasi</strong>
                      <span>
                        {unreadCount > 0 ? `${unreadCount} belum dibaca` : 'Semua sudah dibaca'}
                      </span>
                    </div>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={handleTandaiSemuaDibaca}
                        disabled={markingAll}
                        className="nav-notif-mark-all"
                      >
                        {markingAll ? '...' : 'Tandai dibaca'}
                      </button>
                    )}
                  </div>
                  <hr className="dropdown-divider" />

                  <div className="nav-notif-list">
                    {notifItems.length === 0 ? (
                      <p className="nav-notif-empty">Belum ada notifikasi saat ini.</p>
                    ) : (
                      notifItems.map((item) => {
                        const style = getNotifikasiStyle(item.jenisNotifikasi)
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleClickNotifItem(item)}
                            className={`nav-notif-item ${item.dibaca ? '' : 'unread'}`}
                          >
                            <span className={`nav-notif-indicator ${style.dotCls}`} />
                            <div className="nav-notif-body">
                              <div className="nav-notif-meta-row">
                                <span className="nav-notif-tag">{style.label}</span>
                                {!item.dibaca && <span className="nav-notif-unread-pill">Baru</span>}
                              </div>
                              <p className="nav-notif-msg">{item.pesan}</p>
                              <span className="nav-notif-time">{formatTanggalJam(item.createdAt)}</span>
                            </div>
                          </button>
                        )
                      })
                    )}
                  </div>

                  <hr className="dropdown-divider" />
                  <Link
                    to="/kunjungan"
                    onClick={() => setShowNotifDropdown(false)}
                    className="dropdown-item"
                  >
                    Lihat Semua Kunjungan
                  </Link>
                </div>
              )}
            </div>

            {/* User Profile Pill */}
            <div className="nav-user-profile-wrap">
              <button
                type="button"
                className="nav-user-pill"
                onClick={() => {
                  setShowUserDropdown((prev) => !prev)
                  setShowNotifDropdown(false)
                  setShowMasterDropdown(false)
                }}
              >
                <div className="nav-avatar">
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <circle cx="12" cy="8" r="4" />
                    <path d="M6 20v-2a6 6 0 0 1 12 0v2" />
                  </svg>
                </div>
                <div className="nav-user-text">
                  <strong className="nav-user-name">{nama}</strong>
                  <span className="nav-user-role">{roleLabel}</span>
                </div>
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" className="nav-chevron">
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </button>

              {showUserDropdown && (
                <div className="nav-user-dropdown" onMouseLeave={() => setShowUserDropdown(false)}>
                  <div className="dropdown-user-header">
                    <strong>{nama}</strong>
                    <span>{user?.email || '-'}</span>
                  </div>
                  <hr className="dropdown-divider" />
                  <Link to="/cek-status" className="dropdown-item">
                    Portal Klien (Cek Tiket)
                  </Link>
                  <button type="button" onClick={handleLogout} className="dropdown-item logout">
                    Keluar (Logout)
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Mobile Bottom Navigation Bar */}
      <nav className="sambang-bottom-bar">
        <Link
          to="/dashboard"
          className={`bottom-bar-item ${location.pathname === '/dashboard' ? 'active' : ''}`}
        >
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
            <polyline points="9 22 9 12 15 12 15 22" />
          </svg>
          <span>Dashboard</span>
        </Link>

        <Link
          to="/kunjungan"
          className={`bottom-bar-item ${location.pathname === '/kunjungan' ? 'active' : ''}`}
        >
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
            <rect x="8" y="2" width="8" height="4" rx="1" ry="1" />
          </svg>
          <span>{role === 'admin' ? 'Kunjungan' : 'Tugas Saya'}</span>
        </Link>

        <Link
          to={role === 'admin' ? '/klien' : '/cek-status'}
          className={`bottom-bar-item ${
            location.pathname === (role === 'admin' ? '/klien' : '/cek-status') ? 'active' : ''
          }`}
        >
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            {role === 'admin' ? (
              <>
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                <circle cx="9" cy="7" r="4" />
              </>
            ) : (
              <>
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </>
            )}
          </svg>
          <span>{role === 'admin' ? 'Klien' : 'Cek Tiket'}</span>
        </Link>
      </nav>

      {/* Mobile Full Navigation Drawer (Termasuk Master Data untuk Admin) */}
      {showMobileDrawer && (
        <div className="nav-mobile-backdrop" onClick={() => setShowMobileDrawer(false)}>
          <aside
            className="nav-mobile-drawer"
            aria-label="Menu Navigasi Mobile"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="nav-mobile-drawer-head">
              <div>
                <strong>RuteKu</strong>
                <span>{nama} · {roleLabel}</span>
              </div>
              <button
                type="button"
                onClick={() => setShowMobileDrawer(false)}
                className="nav-mobile-close"
                aria-label="Tutup menu"
              >
                ×
              </button>
            </div>

            <div className="nav-mobile-links">
              <Link to="/dashboard" onClick={() => setShowMobileDrawer(false)} className={location.pathname === '/dashboard' ? 'active' : ''}>
                Dashboard
              </Link>
              <Link to="/kunjungan" onClick={() => setShowMobileDrawer(false)} className={location.pathname === '/kunjungan' ? 'active' : ''}>
                {role === 'admin' ? 'Daftar Kunjungan' : 'Tugas Saya'}
              </Link>
              {role === 'admin' && (
                <>
                  <div className="nav-mobile-section">Manajemen &amp; Master Data</div>
                  <Link to="/klien" onClick={() => setShowMobileDrawer(false)} className={location.pathname === '/klien' ? 'active' : ''}>
                    Kelola Klien
                  </Link>
                  <Link to="/petugas" onClick={() => setShowMobileDrawer(false)} className={location.pathname === '/petugas' ? 'active' : ''}>
                    Kelola Petugas
                  </Link>
                  <Link to="/jenis-layanan" onClick={() => setShowMobileDrawer(false)} className={location.pathname === '/jenis-layanan' ? 'active' : ''}>
                    Jenis Layanan
                  </Link>
                  <Link to="/kualifikasi" onClick={() => setShowMobileDrawer(false)} className={location.pathname === '/kualifikasi' ? 'active' : ''}>
                    Kualifikasi
                  </Link>
                </>
              )}
              <div className="nav-mobile-section">Publik &amp; Akun</div>
              <Link to="/cek-status" onClick={() => setShowMobileDrawer(false)}>
                Portal Klien (Cek Tiket)
              </Link>
              <button type="button" onClick={handleLogout} className="nav-mobile-logout">
                Keluar (Logout)
              </button>
            </div>
          </aside>
        </div>
      )}
    </>
  )
}

export default Navbar
