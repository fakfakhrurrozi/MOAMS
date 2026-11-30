import { readFile } from 'node:fs/promises'
import { requireUser } from '../../../../utils/auth'
import { catatAudit, insidenStore, pathLaporan } from '../../../../utils/insiden-store'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const id = getRouterParam(event, 'id') || ''
  const isi = await insidenStore.read()
  const laporan = isi.laporan.find(item => item.id === id)
  if (!laporan) throw createError({ statusCode: 404, statusMessage: 'Laporan tidak ditemukan' })
  let berkas: Buffer
  try {
    berkas = await readFile(pathLaporan(laporan.namaBerkas))
  } catch {
    throw createError({ statusCode: 410, statusMessage: 'Berkas laporan tidak ditemukan di penyimpanan.' })
  }
  await insidenStore.update((data) => {
    catatAudit(data, { oleh: user.username, aksi: 'LAPORAN_DIUNDUH', target: laporan.kasusId, detail: { laporanId: laporan.id, versi: laporan.versi } })
  })
  setHeader(event, 'Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
  setHeader(event, 'Content-Disposition', `attachment; filename="${laporan.namaBerkas}"`)
  setHeader(event, 'Cache-Control', 'private, no-store')
  return berkas
})
