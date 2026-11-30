import { requireIzin } from '../../../utils/auth'
import { presentUsage, validateUsage } from '../../../utils/portable'
import { readData, writeData } from '../../../utils/store'
import type { PortableUsage } from '../../../utils/types'

/** Catat penggunaan aloptama portable (mulai dipakai; tanggal selesai boleh langsung diisi). */
export default defineEventHandler(async (event) => {
  const user = await requireIzin(event, 'portable.pakai')
  const body = await readBody<Partial<PortableUsage>>(event)
  const data = await readData()
  const usage: PortableUsage = {
    id: crypto.randomUUID(),
    ...validateUsage(data, body),
    createdBy: user.username,
    createdAt: new Date().toISOString()
  }
  data.portableUsage = [...(data.portableUsage || []), usage]
  await writeData(data)
  return presentUsage(data, [usage])[0]
})
