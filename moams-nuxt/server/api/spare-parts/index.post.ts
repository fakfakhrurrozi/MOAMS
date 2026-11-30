import { requireIzin } from '../../utils/auth'
import { buildTransaction, validateSparePart, type TransactionInput } from '../../utils/spare-parts'
import { readData, writeData } from '../../utils/store'
import type { SparePart } from '../../utils/types'

/** Tambah jenis barang, opsional sekaligus stok awal (transaksi Masuk). */
export default defineEventHandler(async (event) => {
  const user = await requireIzin(event, 'sukucadang.ubah')
  const body = await readBody<Partial<SparePart> & { initialStock?: TransactionInput }>(event)
  const data = await readData()
  const part: SparePart = {
    id: crypto.randomUUID(),
    ...validateSparePart(data, body),
    active: true,
    createdAt: new Date().toISOString()
  }
  data.spareParts = [...(data.spareParts || []), part]
  if (Number(body.initialStock?.quantity) > 0) {
    const logs = buildTransaction(data, part, { ...body.initialStock, type: 'IN', reference: body.initialStock?.reference || 'Stok awal' }, user.username)
    data.sparePartLogs = [...(data.sparePartLogs || []), ...logs]
  }
  await writeData(data)
  return part
})
