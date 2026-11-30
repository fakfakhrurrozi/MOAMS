import { LOG_TYPE_LABELS, stockMap, stockOf, warehouseLabel } from './spare-parts'
import type { MoamsData, SparePart, SparePartLog } from './types'

function catalogLabel(data: MoamsData, group: string, value?: string) {
  if (!value) return ''
  return data.catalogs.find(item => item.group === group && item.value === value)?.label || value
}

/** Barang beserta stok per gudang, total, dan status menipis. */
export function presentSpareParts(data: MoamsData) {
  const stok = stockMap(data)
  const sejak30 = new Date(Date.now() - 30 * 86400_000).toISOString().slice(0, 10)
  return (data.spareParts || []).map((part) => {
    const logs = (data.sparePartLogs || []).filter(log => log.sparePartId === part.id)
    const perGudang = [...(stok.get(part.id) || new Map<string, number>()).entries()]
      .filter(([, qty]) => qty !== 0)
      .map(([warehouse, quantity]) => ({ warehouse, warehouseLabel: warehouseLabel(data, warehouse), quantity }))
      .sort((a, b) => a.warehouseLabel.localeCompare(b.warehouseLabel, 'id'))
    const total = stockOf(stok, part.id)
    return {
      ...part,
      categoryLabel: catalogLabel(data, 'SPARE_PART_CATEGORY', part.category),
      unitLabel: catalogLabel(data, 'SPARE_PART_UNIT', part.unit),
      sensorTypeLabel: catalogLabel(data, 'SENSOR_TYPE', part.sensorType),
      stock: perGudang,
      totalStock: total,
      lowStock: part.active && total <= part.minStock,
      usedLast30Days: -logs
        .filter(log => (log.type === 'MAINTENANCE' || log.type === 'OUT') && log.date >= sejak30)
        .reduce((sum, log) => sum + log.quantity, 0),
      lastMovement: logs.map(log => log.date).sort().at(-1) || null,
      logCount: logs.length
    }
  }).sort((a, b) => a.code.localeCompare(b.code, 'id', { numeric: true }))
}

/** Baris buku besar dengan nama barang, gudang, aset, dan sensor. */
export function presentSparePartLogs(data: MoamsData, logs: SparePartLog[]) {
  const parts = new Map((data.spareParts || []).map(part => [part.id, part]))
  const assets = new Map(data.assets.map(asset => [asset.id, asset]))
  const pasangan = new Map<string, SparePartLog[]>()
  for (const log of data.sparePartLogs || []) {
    if (log.transferId) pasangan.set(log.transferId, [...(pasangan.get(log.transferId) || []), log])
  }
  return logs.map((log) => {
    const part = parts.get(log.sparePartId) as SparePart | undefined
    const asset = log.assetId ? assets.get(log.assetId) : undefined
    const lawan = log.transferId ? pasangan.get(log.transferId)?.find(other => other.id !== log.id) : undefined
    return {
      ...log,
      typeLabel: LOG_TYPE_LABELS[log.type],
      warehouseLabel: warehouseLabel(data, log.warehouse),
      counterpartWarehouseLabel: lawan ? warehouseLabel(data, lawan.warehouse) : '',
      partCode: part?.code || '',
      partName: part?.name || 'Suku cadang terhapus',
      unitLabel: catalogLabel(data, 'SPARE_PART_UNIT', part?.unit),
      assetCode: asset?.code || '',
      assetName: asset?.name || '',
      sensorNames: (log.sensorIds || []).map(id => asset?.sensors?.find(sensor => sensor.id === id)?.name || id)
    }
  }).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
}
