import { assertCatalogValue } from './catalogs'
import type { MaintenanceLog, MoamsData, SparePart, SparePartLog, SparePartLogType, SparePartUsage } from './types'

/**
 * Suku cadang: katalog jenis barang (data.spareParts) dan buku besar transaksi
 * (data.sparePartLogs). Stok tidak pernah disimpan langsung; selalu dihitung dari
 * buku besar per lokasi gudang, sehingga setiap angka stok dapat ditelusuri.
 *
 * Pemakaian pada maintenance (MaintenanceLog.sparePartUsage) menghasilkan baris
 * buku besar bertipe MAINTENANCE yang dibuat ulang setiap maintenance disimpan
 * atau dihapus (syncSparePartUsage), mengikuti pola syncSensorReplacements.
 */

export const LOG_TYPE_LABELS: Record<SparePartLogType, string> = {
  IN: 'Masuk',
  OUT: 'Keluar',
  TRANSFER: 'Mutasi',
  ADJUSTMENT: 'Penyesuaian',
  MAINTENANCE: 'Pemakaian maintenance'
}

export type StockMap = Map<string, Map<string, number>>

/** Stok per barang per gudang. `kecuali` mengabaikan baris milik maintenance tertentu. */
export function stockMap(data: MoamsData, kecualiMaintenanceId?: string): StockMap {
  const map: StockMap = new Map()
  for (const log of data.sparePartLogs || []) {
    if (kecualiMaintenanceId && log.maintenanceId === kecualiMaintenanceId) continue
    const perGudang = map.get(log.sparePartId) || new Map<string, number>()
    perGudang.set(log.warehouse, (perGudang.get(log.warehouse) || 0) + log.quantity)
    map.set(log.sparePartId, perGudang)
  }
  return map
}

export function stockOf(map: StockMap, partId: string, warehouse?: string) {
  const perGudang = map.get(partId)
  if (!perGudang) return 0
  if (warehouse) return perGudang.get(warehouse) || 0
  return [...perGudang.values()].reduce((total, value) => total + value, 0)
}

export function nextSparePartCode(parts: SparePart[]) {
  const used = new Set(parts.map(part => part.code.toUpperCase()))
  for (let n = parts.length + 1; ; n += 1) {
    const kode = `SC-${String(n).padStart(3, '0')}`
    if (!used.has(kode)) return kode
  }
}

function wajibKatalog(data: MoamsData, group: Parameters<typeof assertCatalogValue>[1], value: string, field: string) {
  if (!value) throw createError({ statusCode: 400, statusMessage: `${field} wajib dipilih` })
  assertCatalogValue(data.catalogs, group, value, field)
}

function cleanText(value: unknown, max = 500) {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

function cleanInt(value: unknown, name: string, { min = 0, allowZero = true } = {}) {
  const n = Number(value)
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < min || (!allowZero && n === 0)) {
    throw createError({ statusCode: 400, statusMessage: `${name} harus bilangan bulat${min >= 0 ? ' positif' : ''}` })
  }
  return n
}

export function validDate(value: unknown, name: string) {
  const text = cleanText(value, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || Number.isNaN(Date.parse(text))) {
    throw createError({ statusCode: 400, statusMessage: `${name} tidak valid (format YYYY-MM-DD)` })
  }
  return text
}

/** Validasi isian jenis barang (tambah/ubah). */
export function validateSparePart(data: MoamsData, body: Partial<SparePart>, selfId?: string): Omit<SparePart, 'id' | 'createdAt' | 'active'> {
  const name = cleanText(body.name)
  if (!name) throw createError({ statusCode: 400, statusMessage: 'Nama suku cadang wajib diisi' })
  const category = cleanText(body.category, 80)
  wajibKatalog(data, 'SPARE_PART_CATEGORY', category, 'Kategori suku cadang')
  const unit = cleanText(body.unit, 40) || 'UNIT'
  wajibKatalog(data, 'SPARE_PART_UNIT', unit, 'Satuan')
  const sensorType = cleanText(body.sensorType, 120)
  if (sensorType) assertCatalogValue(data.catalogs, 'SENSOR_TYPE', sensorType, 'Jenis sensor')
  const parts = data.spareParts || []
  let code = cleanText(body.code, 40).toUpperCase()
  if (!code) code = selfId ? parts.find(part => part.id === selfId)?.code || nextSparePartCode(parts) : nextSparePartCode(parts)
  if (parts.some(part => part.id !== selfId && part.code.toUpperCase() === code)) {
    throw createError({ statusCode: 400, statusMessage: `Kode ${code} sudah dipakai suku cadang lain` })
  }
  const partNumber = cleanText(body.partNumber, 120)
  const manufacturer = cleanText(body.manufacturer, 200)
  const model = cleanText(body.model, 200)
  if (partNumber && parts.some(part => part.id !== selfId && part.active && (part.partNumber || '').toLowerCase() === partNumber.toLowerCase()
    && (part.manufacturer || '').toLowerCase() === manufacturer.toLowerCase())) {
    throw createError({ statusCode: 400, statusMessage: `Part number ${partNumber} sudah terdaftar` })
  }
  return {
    code,
    name,
    category,
    sensorType: sensorType || undefined,
    manufacturer: manufacturer || undefined,
    model: model || undefined,
    partNumber: partNumber || undefined,
    unit,
    minStock: cleanInt(body.minStock ?? 0, 'Stok minimum'),
    compatibleCategories: [...new Set((body.compatibleCategories || []).map(value => cleanText(value, 80)).filter(Boolean))],
    notes: cleanText(body.notes, 2000) || undefined
  }
}

export interface TransactionInput {
  type?: SparePartLogType
  warehouse?: string
  targetWarehouse?: string
  quantity?: number | string
  /** Untuk ADJUSTMENT: jumlah hasil hitung fisik (stock opname). */
  countedQuantity?: number | string
  date?: string
  serialNumber?: string
  reference?: string
  note?: string
}

/** Transaksi manual (masuk, keluar, mutasi, penyesuaian) menjadi baris buku besar. */
export function buildTransaction(data: MoamsData, part: SparePart, body: TransactionInput, createdBy: string): SparePartLog[] {
  const type = body.type
  if (!type || !['IN', 'OUT', 'TRANSFER', 'ADJUSTMENT'].includes(type)) {
    throw createError({ statusCode: 400, statusMessage: 'Jenis transaksi tidak valid' })
  }
  const warehouse = cleanText(body.warehouse, 80)
  wajibKatalog(data, 'WAREHOUSE', warehouse, 'Lokasi gudang')
  const date = validDate(body.date || new Date().toISOString().slice(0, 10), 'Tanggal transaksi')
  const stok = stockMap(data)
  const tersedia = stockOf(stok, part.id, warehouse)
  const base = {
    sparePartId: part.id,
    date,
    serialNumber: cleanText(body.serialNumber, 500) || undefined,
    reference: cleanText(body.reference, 300) || undefined,
    note: cleanText(body.note, 1000) || undefined,
    createdBy,
    createdAt: new Date().toISOString()
  }
  if (type === 'ADJUSTMENT') {
    const counted = cleanInt(body.countedQuantity, 'Jumlah hasil hitung')
    const delta = counted - tersedia
    if (!delta) throw createError({ statusCode: 400, statusMessage: 'Jumlah hasil hitung sama dengan stok tercatat; tidak ada yang disesuaikan' })
    return [{ ...base, id: crypto.randomUUID(), type, warehouse, quantity: delta }]
  }
  const quantity = cleanInt(body.quantity, 'Jumlah', { min: 1, allowZero: false })
  if (type === 'IN') return [{ ...base, id: crypto.randomUUID(), type, warehouse, quantity }]
  if (quantity > tersedia) {
    throw createError({ statusCode: 400, statusMessage: `Stok ${part.name} di ${warehouseLabel(data, warehouse)} hanya ${tersedia}` })
  }
  if (type === 'OUT') return [{ ...base, id: crypto.randomUUID(), type, warehouse, quantity: -quantity }]
  const target = cleanText(body.targetWarehouse, 80)
  wajibKatalog(data, 'WAREHOUSE', target, 'Gudang tujuan')
  if (target === warehouse) throw createError({ statusCode: 400, statusMessage: 'Gudang asal dan tujuan tidak boleh sama' })
  const transferId = crypto.randomUUID()
  return [
    { ...base, id: crypto.randomUUID(), type, warehouse, quantity: -quantity, transferId },
    { ...base, id: crypto.randomUUID(), type, warehouse: target, quantity, transferId }
  ]
}

export function warehouseLabel(data: MoamsData, value: string) {
  return data.catalogs.find(item => item.group === 'WAREHOUSE' && item.value === value)?.label || value
}

export interface SparePartUsageInput {
  sparePartId?: string
  warehouse?: string
  quantity?: number | string
  /** Sensor (utama) pada baris penggantian yang unit barunya diambil dari gudang. */
  replacementSensorId?: string
  note?: string
}

/**
 * Validasi pemakaian suku cadang pada form maintenance (stok dicek saat sinkronisasi).
 * Form menautkan barang ke penggantian lewat id sensor yang diganti; di sini diterjemahkan
 * ke groupId penggantian yang sudah divalidasi.
 */
export function validateSparePartUsage(data: MoamsData, input: SparePartUsageInput[] = [], replacements: Array<{ sensorId: string, groupId: string }> = []): SparePartUsage[] {
  const usage: SparePartUsage[] = []
  const grupTerpakai = new Set<string>()
  for (const item of input) {
    const part = (data.spareParts || []).find(p => p.id === item.sparePartId)
    if (!part) throw createError({ statusCode: 400, statusMessage: 'Suku cadang tidak ditemukan' })
    if (!part.active) throw createError({ statusCode: 400, statusMessage: `Suku cadang ${part.code} sudah diarsipkan` })
    const warehouse = cleanText(item.warehouse, 80)
    wajibKatalog(data, 'WAREHOUSE', warehouse, `Gudang asal ${part.name}`)
    let replacementGroupId: string | undefined
    if (item.replacementSensorId) {
      replacementGroupId = replacements.find(entry => entry.sensorId === item.replacementSensorId)?.groupId
      if (!replacementGroupId) {
        throw createError({ statusCode: 400, statusMessage: 'Suku cadang untuk penggantian sensor tidak cocok dengan baris penggantiannya' })
      }
      if (grupTerpakai.has(replacementGroupId)) {
        throw createError({ statusCode: 400, statusMessage: 'Satu penggantian sensor hanya boleh mengambil satu barang dari gudang' })
      }
      grupTerpakai.add(replacementGroupId)
    }
    usage.push({
      sparePartId: part.id,
      warehouse,
      quantity: replacementGroupId ? 1 : cleanInt(item.quantity ?? 1, `Jumlah ${part.name}`, { min: 1, allowZero: false }),
      replacementGroupId,
      note: cleanText(item.note, 500) || undefined
    })
  }
  return usage
}

/**
 * Menyelaraskan buku besar dengan pemakaian suku cadang sebuah maintenance:
 * baris lama milik maintenance dihapus, baris baru dibuat dari \`baru\`. Stok dicek
 * tanpa menghitung pemakaian lama maintenance ini, jadi menyunting maintenance tidak
 * "memakai dua kali". \`baru\` null berarti maintenance dihapus (stok kembali).
 */
export function syncSparePartUsage(data: MoamsData, lama: MaintenanceLog | null, baru: MaintenanceLog | null, createdBy?: string) {
  const id = baru?.id || lama?.id
  if (!id) return
  const sisa = (data.sparePartLogs || []).filter(log => log.maintenanceId !== id)
  if (!baru?.sparePartUsage?.length) {
    data.sparePartLogs = sisa
    return
  }
  const stok = stockMap(data, id)
  const dipakai = new Map<string, number>()
  const now = new Date().toISOString()
  const baris: SparePartLog[] = []
  for (const usage of baru.sparePartUsage) {
    const part = (data.spareParts || []).find(p => p.id === usage.sparePartId)
    if (!part) throw createError({ statusCode: 400, statusMessage: 'Suku cadang tidak ditemukan' })
    const kunci = `${usage.sparePartId}|${usage.warehouse}`
    const total = (dipakai.get(kunci) || 0) + usage.quantity
    const tersedia = stockOf(stok, usage.sparePartId, usage.warehouse)
    if (total > tersedia) {
      throw createError({
        statusCode: 400,
        statusMessage: `Stok ${part.code} ${part.name} di ${warehouseLabel(data, usage.warehouse)} hanya ${tersedia}, tidak cukup untuk ${total}`
      })
    }
    dipakai.set(kunci, total)
    const penggantian = usage.replacementGroupId
      ? baru.sensorReplacements?.filter(entry => entry.groupId === usage.replacementGroupId) || []
      : []
    const lamaBaris = (data.sparePartLogs || []).find(log => log.maintenanceId === id && log.sparePartId === usage.sparePartId)
    baris.push({
      id: crypto.randomUUID(),
      sparePartId: usage.sparePartId,
      type: 'MAINTENANCE',
      warehouse: usage.warehouse,
      quantity: -usage.quantity,
      date: baru.maintenanceDate,
      maintenanceId: id,
      assetId: baru.assetId,
      sensorIds: penggantian.map(entry => entry.sensorId),
      serialNumber: penggantian[0]?.replacement.serialNumber || undefined,
      note: usage.note,
      createdBy: lamaBaris?.createdBy || createdBy,
      createdAt: lamaBaris?.createdAt || now
    })
  }
  data.sparePartLogs = [...sisa, ...baris]
}
