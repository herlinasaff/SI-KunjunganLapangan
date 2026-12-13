if (typeof process.loadEnvFile === 'function') {
  try {
    process.loadEnvFile()
  } catch {
    // Abaikan jika .env tidak ada (misal env disediakan langsung oleh OS/container)
  }
}

const http = require('http')
const express = require('express')
const cors = require('cors')
const { initSocket } = require('./src/config/socket')
const testRoutes = require('./src/routes/testRoutes')
const jenisLayananRoutes = require('./src/routes/jenisLayananRoutes')
const kualifikasiRoutes = require('./src/routes/kualifikasiRoutes')
const klienRoutes = require('./src/routes/klienRoutes')
const authRoutes = require('./src/routes/authRoutes')
const petugasProfilRoutes = require('./src/routes/petugasProfilRoutes')
const kunjunganRoutes = require('./src/routes/kunjunganRoutes')
const notifikasiRoutes = require('./src/routes/notifikasiRoutes')

if (!process.env.JWT_SECRET) {
  console.warn('Peringatan: variabel lingkungan JWT_SECRET belum diatur.')
}

const app = express()
const server = http.createServer(app)
initSocket(server)

const PORT = process.env.PORT || 3000

app.use(cors())
app.use(express.json())

app.get('/', (req, res) => {
  res.send('Backend jalan!')
})

app.use('/api', testRoutes)
app.use('/api', jenisLayananRoutes)
app.use('/api', kualifikasiRoutes)
app.use('/api', klienRoutes)
app.use('/api', authRoutes)
app.use('/api', petugasProfilRoutes)
app.use('/api', kunjunganRoutes)
app.use('/api', notifikasiRoutes)

// Hanya jalankan server.listen saat di lokal (bukan di Vercel)
if (!process.env.VERCEL) {
  server.listen(PORT, () => {
    console.log(`Server berjalan di http://localhost:${PORT} (Socket.io aktif)`)
  })
}

module.exports = app
