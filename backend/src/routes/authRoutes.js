const express = require('express')
const router = express.Router()
const { verifyToken, requireRole } = require('../middleware/authMiddleware')
const { register, login } = require('../controllers/authController')

// Hanya admin yang dapat mendaftarkan akun pengguna baru
router.post('/auth/register', verifyToken, requireRole('admin'), register)
router.post('/auth/login', login)

module.exports = router
