const jwt = require('jsonwebtoken')

const verifyToken = (req, res, next) => {
  const authHeader = req.headers['authorization']

  if (!authHeader) {
    return res.status(401).json({ pesan: 'Token tidak ditemukan, silakan login dulu' })
  }

  const token = authHeader.split(' ')[1]

  if (!token) {
    return res.status(401).json({ pesan: 'Format token tidak valid' })
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET)
    req.user = decoded
    next()
  } catch {
    return res.status(401).json({ pesan: 'Token tidak valid atau sudah kadaluarsa, silakan login kembali' })
  }
}

const requireRole = (...allowedRoles) => (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ pesan: 'Autentikasi diperlukan' })
  }

  if (!allowedRoles.includes(req.user.role)) {
    return res.status(403).json({
      pesan: `Akses ditolak. Endpoint ini hanya untuk peran: ${allowedRoles.join(', ')}.`
    })
  }

  next()
}

verifyToken.verifyToken = verifyToken
verifyToken.requireRole = requireRole

module.exports = verifyToken
