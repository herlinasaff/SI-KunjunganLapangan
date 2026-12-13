import api from './api'

export const getNotifikasi = async (limit = 20) => {
  const response = await api.get(`/notifikasi?limit=${limit}`)
  return response.data
}

export const tandaiNotifikasiDibaca = async (id) => {
  const response = await api.patch(`/notifikasi/${id}/baca`)
  return response.data
}

export const tandaiSemuaNotifikasiDibaca = async () => {
  const response = await api.patch('/notifikasi/baca-semua')
  return response.data
}

export const getRiwayatKunjungan = async (kunjunganId) => {
  const response = await api.get(`/kunjungan/${kunjunganId}/riwayat`)
  return response.data
}
