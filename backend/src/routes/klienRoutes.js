const express = require('express')
const router = express.Router()
const { verifyToken, requireRole } = require('../middleware/authMiddleware')

const {
  createKlien,
  getAllKlien,
  getKlienById,
  updateKlien,
  deleteKlien
} = require('../controllers/klienController')

router.post('/klien', verifyToken, requireRole('admin'), createKlien)
router.get('/klien', verifyToken, getAllKlien)
router.get('/klien/:id', verifyToken, getKlienById)
router.put('/klien/:id', verifyToken, requireRole('admin'), updateKlien)
router.delete('/klien/:id', verifyToken, requireRole('admin'), deleteKlien)

module.exports = router
