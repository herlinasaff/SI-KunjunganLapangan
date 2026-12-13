import api from './api'

export const getAllKunjungan = async () => {
  const response = await api.get('/kunjungan')
  return response.data
}

export const createKunjungan = async (data) => {
  const response = await api.post('/kunjungan', data)
  return response.data
}

export const updateKunjungan = async (id, data) => {
  const response = await api.put(`/kunjungan/${id}`, data)
  return response.data
}

export const deleteKunjungan = async (id) => {
  const response = await api.delete(`/kunjungan/${id}`)
  return response.data
}

export const getKunjunganByTiket = async (kodeTiket) => {
  const response = await api.get(`/kunjungan/tiket/${kodeTiket}`)
  return response.data
}

export const updateStatusKunjungan = async (id, status, alasanGagal) => {
  const response = await api.patch(`/kunjungan/${id}/status`, { status, alasanGagal })
  return response.data
}

export const updateChecklistKunjungan = async (id, hasilChecklist) => {
  const response = await api.patch(`/kunjungan/${id}/checklist`, { hasilChecklist })
  return response.data
}
