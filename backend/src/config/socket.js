const { Server } = require('socket.io')
const jwt = require('jsonwebtoken')

let ioInstance = null

const initSocket = (httpServer) => {
  ioInstance = new Server(httpServer, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']
    }
  })

  ioInstance.on('connection', (socket) => {
    // 1. Jika klien mengirim token JWT, masukkan ke room pribadi user & room role
    const token = socket.handshake.auth?.token
    if (token && process.env.JWT_SECRET) {
      try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET)
        socket.user = decoded
        socket.join(`user:${decoded.id}`)
        if (decoded.role) {
          socket.join(`role:${decoded.role}`)
        }
      } catch {
        // Token tidak valid/kadaluarsa: tetap izinkan koneksi publik hanya untuk room tiket
      }
    }

    // 2. Room publik per kode tiket untuk halaman Cek Status Klien (tanpa login)
    socket.on('tiket:join', (kodeTiket) => {
      if (!kodeTiket) return
      const kode = String(kodeTiket).trim().toUpperCase()
      if (kode) {
        socket.join(`tiket:${kode}`)
      }
    })

    socket.on('tiket:leave', (kodeTiket) => {
      if (!kodeTiket) return
      const kode = String(kodeTiket).trim().toUpperCase()
      if (kode) {
        socket.leave(`tiket:${kode}`)
      }
    })
  })

  return ioInstance
}

const getIO = () => ioInstance

// Siarkan pembaruan kunjungan ke room admin, petugas terkait, dan room publik kode tiket
const emitKunjunganUpdated = ({
  kunjunganId,
  kodeTiket = null,
  action = 'updated',
  petugasUserIds = [],
  status = null
}) => {
  if (!ioInstance) return

  const payload = {
    kunjunganId,
    kodeTiket,
    action,
    status,
    timestamp: new Date().toISOString()
  }

  ioInstance.to('role:admin').emit('kunjungan:updated', payload)

  const uniqueUserIds = [...new Set(petugasUserIds.filter(Boolean))]
  for (const uid of uniqueUserIds) {
    ioInstance.to(`user:${uid}`).emit('kunjungan:updated', payload)
  }

  if (kodeTiket) {
    ioInstance.to(`tiket:${String(kodeTiket).trim().toUpperCase()}`).emit('tiket:updated', payload)
  }
}

// Siarkan notifikasi baru ke room pribadi pengguna penerima
const emitNotifikasiBaru = ({ userId, notifikasi }) => {
  if (!ioInstance || !userId) return
  ioInstance.to(`user:${userId}`).emit('notifikasi:baru', notifikasi)
}

module.exports = {
  initSocket,
  getIO,
  emitKunjunganUpdated,
  emitNotifikasiBaru
}
