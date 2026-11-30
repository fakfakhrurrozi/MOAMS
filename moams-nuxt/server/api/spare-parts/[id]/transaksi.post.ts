import { requireIzin } from '../../../utils/auth'
import { buildTransaction, type TransactionInput } from '../../../utils/spare-parts'
import { presentSparePartLogs } from '../../../utils/spare-part-presenter'
import { readData, writeData } from '../../../utils/store'

/** Transaksi manual: Masuk, Keluar, Mutasi antar gudang, Penyesuaian (stock opname). */
export default defineEventHandler(async (event) => {
  const user = await requireIzin(event, 'sukucadang.ubah')
  const id = getRouterParam(event, 'id') || ''
  const body = await readBody<TransactionInput>(event)
  const data = await readData()
  const part = (data.spareParts || []).find(item => item.id === id)
  if (!part) throw createError({ statusCode: 404, statusMessage: 'Suku cadang tidak ditemukan' })
  if (!part.active) throw createError({ statusCode: 400, statusMessage: `${part.code} sudah diarsipkan; pulihkan dulu sebelum mencatat transaksi` })
  const logs = buildTransaction(data, part, body, user.username)
  data.sparePartLogs = [...(data.sparePartLogs || []), ...logs]
  await writeData(data)
  return presentSparePartLogs(data, logs)
})
