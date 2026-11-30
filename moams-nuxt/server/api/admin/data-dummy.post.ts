// Panel Admin → Data Contoh: buat / hapus data contoh Aloptama Portable & Suku Cadang.
import { readBody } from 'h3'
import { requireSuperadmin } from '../../utils/auth'
import { buatDataDummy, hapusDataDummy, ringkasDummy } from '../../utils/data-dummy'
import { readData } from '../../utils/store'

export default defineEventHandler(async (event) => {
  await requireSuperadmin(event)
  const body = await readBody<{ aksi?: string }>(event).catch(() => ({} as { aksi?: string }))
  if (body?.aksi === 'buat') return { aksi: 'dibuat', ...(await buatDataDummy(event)) }
  if (body?.aksi === 'hapus') return { aksi: 'dihapus', ...(await hapusDataDummy(event)) }
  return ringkasDummy(await readData())
})
