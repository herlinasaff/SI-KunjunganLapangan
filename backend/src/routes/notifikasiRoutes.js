const express = require('express')
const router = express.Router()
const { verifyToken } = require('../middleware/authMiddleware')
const {
  getNotifikasiSaya,
  tandaiDibaca,
  tandaiSemuaDibaca
} = require('../controllers/notifikasiController')

router.get('/notifikasi', verifyToken, getNotifikasiSaya)
router.patch('/notifikasi/baca-semua', verifyToken, tandaiSemuaDibaca)
router.patch('/notifikasi/:id/baca', verifyToken, tandaiDibaca)

module.exports = router
