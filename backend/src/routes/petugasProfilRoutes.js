const express = require('express')
const router = express.Router()
const { verifyToken, requireRole } = require('../middleware/authMiddleware')
const {
  createPetugasProfil,
  getAllPetugasProfil,
  getPetugasProfilById,
  updatePetugasProfil,
  updateLokasiSaya,
  deletePetugasProfil
} = require('../controllers/petugasProfilController')

// Petugas lapangan dapat memperbarui lokasi GPS terakhirnya sendiri
router.patch('/petugas/me/lokasi', verifyToken, requireRole('petugas'), updateLokasiSaya)

router.post('/petugas', verifyToken, requireRole('admin'), createPetugasProfil)
router.get('/petugas', verifyToken, getAllPetugasProfil)
router.get('/petugas/:id', verifyToken, getPetugasProfilById)
router.put('/petugas/:id', verifyToken, requireRole('admin'), updatePetugasProfil)
router.delete('/petugas/:id', verifyToken, requireRole('admin'), deletePetugasProfil)

module.exports = router
