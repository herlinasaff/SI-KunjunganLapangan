const express = require('express')
const router = express.Router()
const { verifyToken, requireRole } = require('../middleware/authMiddleware')

const {
  createJenisLayanan,
  getAllJenisLayanan,
  getJenisLayananById,
  updateJenisLayanan,
  deleteJenisLayanan
} = require('../controllers/jenisLayananController')

router.post('/jenis-layanan', verifyToken, requireRole('admin'), createJenisLayanan)
router.get('/jenis-layanan', verifyToken, getAllJenisLayanan)
router.get('/jenis-layanan/:id', verifyToken, getJenisLayananById)
router.put('/jenis-layanan/:id', verifyToken, requireRole('admin'), updateJenisLayanan)
router.delete('/jenis-layanan/:id', verifyToken, requireRole('admin'), deleteJenisLayanan)

module.exports = router
