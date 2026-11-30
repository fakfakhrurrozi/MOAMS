import { requireIzin } from '../../utils/auth'
import { catatAudit, hapusBerkasKasus, insidenStore } from '../../utils/insiden-store'

/**
 * Menghapus kasus yang salah input beserta semua run, hasil analisis, berkas
 * DOCX, dan draft narasinya. Kasus yang sudah memiliki laporan FINAL hanya
 * dapat dihapus Superadmin. Catatan audit penghapusan tetap disimpan.
 */
export default defineEventHandler(async (event) => {
  const user = await requireIzin(event, 'hapus')
  const id = getRouterParam(event, 'id') || ''
  let runIds: string[] = []
  let berkas: string[] = []
  let ringkas: Record<string, any> = {}
  await insidenStore.update((isi) => {
    const kasus = isi.kasus.find(item => item.id === id)
    if (!kasus) throw createError({ statusCode: 404, statusMessage: 'Kasus tidak ditemukan' })
    const laporan = isi.laporan.filter(item => item.kasusId === kasus.id)
    if (laporan.some(item => item.status === 'FINAL') && user.role !== 'SUPERADMIN') {
      throw createError({ statusCode: 403, statusMessage: 'Kasus dengan laporan FINAL hanya dapat dihapus Superadmin.' })
    }
    const run = isi.run.filter(item => item.kasusId === kasus.id)
    if (run.some(item => item.status === 'RUNNING' && Date.now() - Date.parse(item.dimulai) < 15 * 60_000)) {
      throw createError({ statusCode: 409, statusMessage: 'Analisis kasus ini masih berjalan; tunggu sampai selesai.' })
    }
    runIds = run.map(item => item.id)
    berkas = laporan.map(item => item.namaBerkas)
    ringkas = { nomor: kasus.nomor, judul: kasus.judul, run: runIds.length, laporan: laporan.length }
    isi.kasus = isi.kasus.filter(item => item.id !== kasus.id)
    isi.run = isi.run.filter(item => item.kasusId !== kasus.id)
    isi.laporan = isi.laporan.filter(item => item.kasusId !== kasus.id)
    for (const runId of runIds) delete isi.narasiDraft?.[runId]
    catatAudit(isi, { oleh: user.username, aksi: 'KASUS_DIHAPUS', target: kasus.id, detail: ringkas })
  })
  await hapusBerkasKasus(runIds, berkas)
  return { ok: true, ...ringkas }
})
