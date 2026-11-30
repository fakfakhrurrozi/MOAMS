import { requireIzin } from '../../../utils/auth'
import { sahkanFinal } from '../../../utils/insiden-laporan'

/**
 * Alur laporan: DRAFT (narasi masih dapat diedit dan dibuat ulang sebagai versi
 * baru) → FINAL (berkas dibuat ulang dengan tanda FINAL lalu dikunci).
 */
export default defineEventHandler(async (event) => {
  const user = await requireIzin(event, 'laporan.ubah')
  const body = await readBody(event)
  if (String(body?.status || '') !== 'FINAL') {
    throw createError({ statusCode: 400, statusMessage: 'Perubahan status yang tersedia hanya pengesahan FINAL.' })
  }
  const laporan = await sahkanFinal(getRouterParam(event, 'id') || '', user.username, String(body?.catatan || '').trim().slice(0, 1000))
  return { laporan }
})
