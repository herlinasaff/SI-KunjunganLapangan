const express = require('express')
const router = express.Router()
const { verifyToken, requireRole } = require('../middleware/authMiddleware')
const {
  createKunjungan,
  getAllKunjungan,
  getKunjunganById,
  getKunjunganByTiket,
  updateStatusKunjungan,
  updateChecklistKunjungan,
  updateKunjungan,
  deleteKunjungan
} = require('../controllers/kunjunganController')
const { getRiwayatKunjungan } = require('../controllers/notifikasiController')

// Endpoint publik, TANPA verifyToken, karena klien belum tentu punya akun
router.get('/kunjungan/tiket/:kodeTiket', getKunjunganByTiket)

// Endpoint terproteksi + RBAC
router.post('/kunjungan', verifyToken, requireRole('admin'), createKunjungan)
router.get('/kunjungan', verifyToken, requireRole('admin', 'petugas'), getAllKunjungan)
router.get('/kunjungan/:id/riwayat', verifyToken, requireRole('admin', 'petugas'), getRiwayatKunjungan)
router.get('/kunjungan/:id', verifyToken, requireRole('admin', 'petugas'), getKunjunganById)
router.patch('/kunjungan/:id/status', verifyToken, requireRole('admin', 'petugas'), updateStatusKunjungan)
router.patch('/kunjungan/:id/checklist', verifyToken, requireRole('admin', 'petugas'), updateChecklistKunjungan)
router.put('/kunjungan/:id', verifyToken, requireRole('admin'), updateKunjungan)
router.delete('/kunjungan/:id', verifyToken, requireRole('admin'), deleteKunjungan)

module.exports = router
