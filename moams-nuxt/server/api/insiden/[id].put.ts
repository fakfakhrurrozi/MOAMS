import { requireIzin } from '../../utils/auth'
import { catatAudit, insidenStore } from '../../utils/insiden-store'
import { validasiKasus } from '../../utils/insiden-validasi'

export default defineEventHandler(async (event) => {
  const user = await requireIzin(event, 'laporan.ubah')
  const id = getRouterParam(event, 'id') || ''
  const body = await readBody(event)
  // Mengarsipkan/membuka arsip tidak memerlukan isian lengkap.
  const hanyaArsip = body && Object.keys(body).length === 1 && typeof body.arsip === 'boolean'
  const data = hanyaArsip ? null : validasiKasus(body)
  let hasil: any
  await insidenStore.update((isi) => {
    const kasus = isi.kasus.find(item => item.id === id)
    if (!kasus) throw createError({ statusCode: 404, statusMessage: 'Kasus tidak ditemukan' })
    const sebelum = { ...kasus }
    if (hanyaArsip) kasus.arsip = body.arsip
    else Object.assign(kasus, data)
    kasus.diubahOleh = user.username
    kasus.diubahPada = new Date().toISOString()
    const berubah = Object.keys(data || { arsip: true }).filter(key => JSON.stringify((sebelum as any)[key]) !== JSON.stringify((kasus as any)[key]))
    catatAudit(isi, {
      oleh: user.username,
      aksi: hanyaArsip ? (body.arsip ? 'KASUS_DIARSIPKAN' : 'KASUS_DIBUKA') : 'KASUS_DIUBAH',
      target: kasus.id,
      detail: { berubah }
    })
    hasil = kasus
  })
  return { kasus: hasil }
})
