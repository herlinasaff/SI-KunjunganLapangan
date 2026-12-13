import { io } from 'socket.io-client'

const getSocketUrl = () => {
  const apiUrl = import.meta.env.VITE_API_URL || 'http://localhost:3000/api'
  return apiUrl.replace(/\/api\/?$/, '')
}

export const createAuthSocket = () => {
  const token = localStorage.getItem('token')
  return io(getSocketUrl(), {
    auth: { token },
    transports: ['websocket', 'polling'],
  })
}

export const createPublicSocket = () =>
  io(getSocketUrl(), {
    transports: ['websocket', 'polling'],
  })
