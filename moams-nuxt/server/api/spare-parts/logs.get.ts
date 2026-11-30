import { requireUser } from '../../utils/auth'
import { presentSparePartLogs } from '../../utils/spare-part-presenter'
import { readData } from '../../utils/store'

/** Riwayat transaksi suku cadang; filter: sparePartId, warehouse, type, assetId, maintenanceId, from, to. */
export default defineEventHandler(async (event) => {
  await requireUser(event)
  const q = getQuery(event)
  const data = await readData()
  const teks = (key: string) => (typeof q[key] === 'string' ? q[key] as string : '')
  const logs = (data.sparePartLogs || []).filter(log =>
    (!teks('sparePartId') || log.sparePartId === teks('sparePartId'))
    && (!teks('warehouse') || log.warehouse === teks('warehouse'))
    && (!teks('type') || log.type === teks('type'))
    && (!teks('assetId') || log.assetId === teks('assetId'))
    && (!teks('maintenanceId') || log.maintenanceId === teks('maintenanceId'))
    && (!teks('from') || log.date >= teks('from'))
    && (!teks('to') || log.date <= teks('to')))
  return presentSparePartLogs(data, logs)
})
