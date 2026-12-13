const express = require('express')
const router = express.Router()
const { verifyToken, requireRole } = require('../middleware/authMiddleware')

const {
  createKualifikasi,
  getAllKualifikasi,
  getKualifikasiById,
  updateKualifikasi,
  deleteKualifikasi
} = require('../controllers/kualifikasiController')

router.post('/kualifikasi', verifyToken, requireRole('admin'), createKualifikasi)
router.get('/kualifikasi', verifyToken, getAllKualifikasi)
router.get('/kualifikasi/:id', verifyToken, getKualifikasiById)
router.put('/kualifikasi/:id', verifyToken, requireRole('admin'), updateKualifikasi)
router.delete('/kualifikasi/:id', verifyToken, requireRole('admin'), deleteKualifikasi)

module.exports = router
