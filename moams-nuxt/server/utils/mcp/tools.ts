// Tool MCP inti: Referensi, Aset, Maintenance (termasuk penggantian sensor & suku
// cadang), Ringkasan. Tool tahap 2 ada di tools-*.ts; semuanya digabung di registry.ts.
import { buildMaintenanceChecklistOptions } from '~~/shared/maintenance-templates'
import { readData } from '../store'
import type { MaintenanceLog, MoamsData } from '../types'
import {
  api, assetBrief, paginate, resolveAsset, tanggalValid, text, ToolError, ukuranHalaman, wajibAkses, wajibKonfirmasi,
  type ToolContext, type ToolDefinition
} from './bantu'

// ---------- Maintenance ----------

function maintenanceBrief(ctx: ToolContext, item: any, asset?: any) {
  return {
    id: item.id,
    no: item.displayId,
    tanggal: item.maintenanceDate,
    jenis: item.maintenanceTypeLabel || item.maintenanceType,
    teknisi: item.technicianLabel || item.technician,
    aset: asset ? `${asset.code} — ${asset.name}` : item.assetId,
    deskripsi: text(item.description, 160),
    url: `${ctx.base}/maintenance/${item.id}`
  }
}

export async function maintenanceById(ctx: ToolContext, ref: unknown) {
  const key = String(ref || '').trim()
  if (!key) throw new ToolError('Parameter id maintenance wajib diisi.')
  if (/^MT-/i.test(key)) {
    const list = await api<any[]>(ctx, 'GET', '/api/maintenance')
    const found = list.find(item => String(item.displayId).toUpperCase() === key.toUpperCase())
    if (!found) throw new ToolError(`Maintenance ${key} tidak ditemukan.`)
    return api<any>(ctx, 'GET', `/api/maintenance/${encodeURIComponent(found.id)}`)
  }
  return api<any>(ctx, 'GET', `/api/maintenance/${encodeURIComponent(key)}`)
}

async function checklistOptions(assetId: string, maintenanceType: string) {
  const data = await readData()
  const asset = data.assets.find(item => item.id === assetId)
  return buildMaintenanceChecklistOptions({
    asset: asset as any,
    maintenanceType,
    catalogs: data.catalogs as any,
    templates: data.maintenanceTemplates as any
  })
}

/** Terima id checklist (GEN__/SNS__) atau label persis; label ganda pada beberapa sensor harus memakai id. */
function resolveChecklist(values: string[], options: any[], keepLegacy: string[] = []) {
  const ids = new Set(options.map(item => item.id))
  const resolved: string[] = []
  const unknown: string[] = []
  for (const raw of values) {
    const value = String(raw || '').trim()
    if (!value) continue
    if (ids.has(value) || keepLegacy.includes(value)) { resolved.push(value); continue }
    const byLabel = options.filter(item => item.label.toLowerCase() === value.toLowerCase())
    if (byLabel.length === 1) resolved.push(byLabel[0].id)
    else unknown.push(byLabel.length > 1 ? `${value} (ada di ${byLabel.length} sensor, pakai id)` : value)
  }
  if (unknown.length) {
    throw new ToolError(`Checklist tidak dikenal: ${unknown.join('; ')}. Ambil daftar dengan moams_referensi(jenis="CHECKLIST_MAINTENANCE", aset, jenis_maintenance).`)
  }
  return [...new Set(resolved)]
}

// ---------- Penggantian sensor & suku cadang ----------

/** Sensor aset dari id, nama persis, atau label jenis sensor (bila hanya satu yang cocok). */
function resolveSensor(data: MoamsData, assetId: string, ref: unknown) {
  const asset = data.assets.find(item => item.id === assetId)
  const sensors = asset?.sensors || []
  const key = String(ref || '').trim()
  if (!key) throw new ToolError('Sebutkan sensor yang diganti (id atau nama sensor).')
  const lower = key.toLowerCase()
  const byId = sensors.find(sensor => sensor.id === key)
  if (byId) return byId
  const label = (value?: string) => data.catalogs.find(item => item.group === 'SENSOR_TYPE' && item.value === value)?.label || value || ''
  const cocok = sensors.filter(sensor => [sensor.name, sensor.sensorType, label(sensor.sensorType), sensor.serialNumber]
    .some(value => String(value || '').toLowerCase() === lower))
  if (cocok.length === 1) return cocok[0]!
  const mirip = cocok.length ? cocok : sensors.filter(sensor => `${sensor.name} ${label(sensor.sensorType)}`.toLowerCase().includes(lower))
  if (mirip.length === 1) return mirip[0]!
  const daftar = sensors.map(sensor => `${sensor.id} = ${sensor.name}${sensor.serialNumber ? ` (SN ${sensor.serialNumber})` : ''}`).join('; ')
  throw new ToolError(mirip.length
    ? `Sensor "${key}" cocok dengan ${mirip.length} sensor; pakai id. Sensor aset: ${daftar}`
    : `Sensor "${key}" tidak ada di aset ini. Sensor aset: ${daftar}`)
}

export function resolveSparePart(data: MoamsData, ref: unknown) {
  const key = String(ref || '').trim()
  if (!key) throw new ToolError('Sebutkan suku cadang (kode SC-xxx atau id).')
  const parts = data.spareParts || []
  const found = parts.find(part => part.id === key) || parts.find(part => part.code.toLowerCase() === key.toLowerCase())
  if (found) return found
  const mirip = parts.filter(part => part.active && `${part.name} ${part.partNumber || ''}`.toLowerCase().includes(key.toLowerCase()))
  if (mirip.length === 1) return mirip[0]!
  throw new ToolError(mirip.length
    ? `"${key}" cocok dengan ${mirip.length} suku cadang: ${mirip.slice(0, 8).map(p => `${p.code} ${p.name}`).join(', ')}. Pakai kode.`
    : `Suku cadang "${key}" tidak ditemukan. Lihat moams_suku_cadang(aksi="stok").`)
}

export function resolveGudang(data: MoamsData, ref: unknown) {
  const key = String(ref || '').trim()
  const gudang = data.catalogs.filter(item => item.group === 'WAREHOUSE' && item.active !== false)
  const found = gudang.find(item => item.value === key) || gudang.find(item => item.label.toLowerCase() === key.toLowerCase())
  if (found) return found.value
  throw new ToolError(`Gudang "${key}" tidak dikenal. Pilihan: ${gudang.map(item => `${item.value} (${item.label})`).join(', ') || '(belum ada di master data WAREHOUSE)'}`)
}

/** Penggantian & pemakaian yang sudah tersimpan, diubah ke bentuk input form (agar tidak hilang saat diubah). */
function inputDariTersimpan(log: MaintenanceLog | undefined) {
  const grup = new Map<string, any>()
  for (const entry of log?.sensorReplacements || []) {
    const item = grup.get(entry.groupId) || {
      groupId: entry.groupId, sensorIds: [] as string[],
      manufacturer: entry.replacement.manufacturer, model: entry.replacement.model,
      serialNumber: entry.replacement.serialNumber, imei: entry.replacement.imei, reason: entry.reason || ''
    }
    item.sensorIds.push(entry.sensorId)
    grup.set(entry.groupId, item)
  }
  const sensorUtama = (groupId: string) => grup.get(groupId)?.sensorIds[0]
  const usage = (log?.sparePartUsage || []).map(item => ({
    sparePartId: item.sparePartId, warehouse: item.warehouse, quantity: item.quantity, note: item.note,
    replacementSensorId: item.replacementGroupId ? sensorUtama(item.replacementGroupId) : undefined,
    terkaitPenggantian: Boolean(item.replacementGroupId)
  }))
  return { replacements: [...grup.values()], usage }
}

interface ArgPenggantian {
  sensor: string | string[]
  pabrikan?: string
  model?: string
  sn?: string
  imei?: string
  alasan?: string
  dari_gudang?: { suku_cadang: string; gudang: string; catatan?: string }
}
interface ArgSukuCadang { suku_cadang: string; gudang: string; jumlah?: number; catatan?: string }

function bangunPenggantian(data: MoamsData, assetId: string, args: { penggantian_sensor?: ArgPenggantian[]; suku_cadang?: ArgSukuCadang[] }, lama?: MaintenanceLog) {
  const tersimpan = inputDariTersimpan(lama)
  let replacements = tersimpan.replacements
  let usageTerkait = tersimpan.usage.filter(item => item.terkaitPenggantian)
  let usageLain = tersimpan.usage.filter(item => !item.terkaitPenggantian)

  if (args.penggantian_sensor !== undefined) {
    if (!Array.isArray(args.penggantian_sensor)) throw new ToolError('penggantian_sensor harus berupa daftar.')
    replacements = []
    usageTerkait = []
    for (const item of args.penggantian_sensor) {
      const refs = Array.isArray(item.sensor) ? item.sensor : [item.sensor]
      const sensorIds = [...new Set(refs.map(ref => resolveSensor(data, assetId, ref).id))]
      if (!item.sn && !item.model) throw new ToolError(`Penggantian ${refs.join(', ')}: isi sn (serial number) atau model sensor pengganti.`)
      replacements.push({ sensorIds, manufacturer: item.pabrikan || '', model: item.model || '', serialNumber: item.sn || '', imei: item.imei || '', reason: item.alasan || '' })
      if (item.dari_gudang) {
        const part = resolveSparePart(data, item.dari_gudang.suku_cadang)
        usageTerkait.push({ sparePartId: part.id, warehouse: resolveGudang(data, item.dari_gudang.gudang), quantity: 1, note: item.dari_gudang.catatan, replacementSensorId: sensorIds[0], terkaitPenggantian: true })
      }
    }
  }
  if (args.suku_cadang !== undefined) {
    if (!Array.isArray(args.suku_cadang)) throw new ToolError('suku_cadang harus berupa daftar.')
    usageLain = args.suku_cadang.map(item => {
      const part = resolveSparePart(data, item.suku_cadang)
      return { sparePartId: part.id, warehouse: resolveGudang(data, item.gudang), quantity: Math.max(1, Math.round(Number(item.jumlah) || 1)), note: item.catatan, replacementSensorId: undefined, terkaitPenggantian: false }
    })
  }
  return {
    sensorReplacements: replacements,
    sparePartUsage: [...usageTerkait, ...usageLain].map(({ terkaitPenggantian, ...item }) => item)
  }
}

const SKEMA_PENGGANTIAN = {
  type: 'array',
  description: 'Penggantian sensor. Tidak dikirim saat mengubah = penggantian lama tetap; [] = hapus semua penggantian. Satu perangkat yang tercatat sebagai beberapa sensor (mis. anemometer: kecepatan & arah) cukup satu baris dengan sensor berupa daftar.',
  items: {
    type: 'object',
    properties: {
      sensor: { anyOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }], description: 'Id/nama sensor aset yang diganti (lihat moams_detail_aset bagian=sensor)' },
      pabrikan: { type: 'string' }, model: { type: 'string' }, sn: { type: 'string', description: 'Serial number unit baru' }, imei: { type: 'string' },
      alasan: { type: 'string' },
      dari_gudang: {
        type: 'object', description: 'Unit baru diambil dari stok gudang (stok berkurang 1)',
        properties: { suku_cadang: { type: 'string', description: 'Kode SC-xxx' }, gudang: { type: 'string', description: 'Kode/nama gudang (WAREHOUSE)' }, catatan: { type: 'string' } },
        required: ['suku_cadang', 'gudang']
      }
    },
    required: ['sensor']
  }
}
const SKEMA_SUKU_CADANG = {
  type: 'array',
  description: 'Suku cadang lain yang dipakai (selain unit pengganti sensor). Stok gudang berkurang. Tidak dikirim saat mengubah = tetap; [] = hapus.',
  items: {
    type: 'object',
    properties: { suku_cadang: { type: 'string' }, gudang: { type: 'string' }, jumlah: { type: 'integer', minimum: 1 }, catatan: { type: 'string' } },
    required: ['suku_cadang', 'gudang']
  }
}

/** Payload PUT lengkap dari maintenance tersimpan; dipakai juga untuk menambah lampiran. */
export async function payloadMaintenanceTersimpan(id: string) {
  const data = await readData()
  const log = data.maintenance.find(item => item.id === id)
  if (!log) throw new ToolError('Maintenance tidak ditemukan.')
  const { replacements, usage } = inputDariTersimpan(log)
  return {
    data,
    log,
    payload: {
      assetId: log.assetId,
      maintenanceDate: log.maintenanceDate,
      maintenanceType: log.maintenanceType,
      technician: log.technician,
      durationHours: log.durationHours,
      description: log.description,
      checklist: log.checklist,
      sensorIds: log.sensorIds,
      technicianNotes: log.technicianNotes,
      sensorReplacements: replacements,
      sparePartUsage: usage.map(({ terkaitPenggantian, ...item }) => item)
    }
  }
}

// ---------- Definisi tool ----------

export const CATALOG_GROUPS = [
  'ASSET_CATEGORY', 'ASSET_TYPE', 'ASSET_STATUS', 'MANUFACTURER', 'MODEL', 'SENSOR_TYPE', 'SENSOR_STATUS', 'NETWORK_TYPE',
  'ASSET_CONDITION', 'ASSET_CRITICALITY', 'OWNERSHIP_UNIT', 'PROVINCE', 'REGENCY', 'OPERATING_ENVIRONMENT',
  'MEASURED_QUANTITY', 'POWER_SOURCE', 'COMMUNICATION_METHOD', 'TELEMETRY_PROVIDER', 'IP_RATING',
  'MAINTENANCE_TYPE', 'TECHNICIAN_TEAM', 'CALIBRATION_TYPE', 'CALIBRATION_VENDOR', 'CALIBRATION_METHOD',
  'CALIBRATION_RESULT', 'DOCUMENT_CATEGORY', 'WAREHOUSE', 'SPARE_PART_CATEGORY', 'SPARE_PART_UNIT'
]

export const toolsInti: ToolDefinition[] = [
  {
    name: 'moams_referensi',
    title: 'Nilai referensi MOAMS',
    description: 'Nilai sah master data MOAMS (value + label). Wajib dipakai sebelum menyimpan agar isian sesuai master data. REGENCY butuh induk=provinsi, MODEL butuh induk=pabrikan, ASSET_TYPE bisa induk=kategori. CHECKLIST_MAINTENANCE butuh aset dan jenis_maintenance, menghasilkan id checklist untuk moams_simpan_maintenance.',
    inputSchema: {
      type: 'object',
      properties: {
        jenis: { type: 'string', enum: [...CATALOG_GROUPS, 'CHECKLIST_MAINTENANCE'] },
        induk: { type: 'string', description: 'Nilai induk (provinsi/pabrikan/kategori)' },
        aset: { type: 'string', description: 'Id/kode aset (khusus CHECKLIST_MAINTENANCE)' },
        jenis_maintenance: { type: 'string', description: 'Mis. PREVENTIVE (khusus CHECKLIST_MAINTENANCE)' }
      },
      required: ['jenis']
    },
    annotations: { readOnlyHint: true },
    akses: 'baca',
    async run(ctx, args) {
      if (args.jenis === 'CHECKLIST_MAINTENANCE') {
        const asset = await resolveAsset(ctx, args.aset)
        const type = String(args.jenis_maintenance || '').trim()
        if (!type) throw new ToolError('jenis_maintenance wajib diisi, lihat moams_referensi(jenis="MAINTENANCE_TYPE").')
        const options = await checklistOptions(asset.id, type)
        return {
          aset: `${asset.code} — ${asset.name}`,
          jenis_maintenance: type,
          checklist: options.map((item: any) => ({ id: item.id, bagian: item.section, label: item.label, sensor: item.sensorName || undefined }))
        }
      }
      const { groups } = await api<{ groups: Record<string, any[]> }>(ctx, 'GET', '/api/catalogs')
      let items = groups[args.jenis] || []
      if (args.induk) items = items.filter(item => item.parentValue === args.induk)
      else if (args.jenis === 'REGENCY') throw new ToolError('REGENCY terlalu banyak; isi induk dengan nama provinsi.')
      return { jenis: args.jenis, nilai: items.map(item => ({ value: item.value, label: item.label !== item.value ? item.label : undefined, induk: item.parentValue || undefined })) }
    }
  },
  {
    name: 'moams_cari_aset',
    title: 'Cari aset',
    description: 'Cari aset/aloptama MOAMS. q = teks bebas (kode, nama, lokasi, vendor, SN). Hasil ringkas, per_halaman bawaan 25 (maks 100). Untuk mengambil banyak data sekaligus dengan kolom pilihan, pakai moams_ekspor.',
    inputSchema: {
      type: 'object',
      properties: {
        q: { type: 'string' },
        kategori: { type: 'string', description: 'Nilai ASSET_CATEGORY, mis. MAWS' },
        provinsi: { type: 'string' },
        status: { type: 'string', description: 'Nilai ASSET_STATUS, mis. ACTIVE' },
        portable: { type: 'boolean', description: 'true = hanya portable, false = hanya aset tetap' },
        halaman: { type: 'integer', minimum: 1 },
        per_halaman: { type: 'integer', minimum: 1, maximum: 100 }
      }
    },
    annotations: { readOnlyHint: true },
    akses: 'baca',
    async run(ctx, args) {
      const query = new URLSearchParams()
      if (args.q) query.set('q', String(args.q))
      if (args.kategori) query.set('category', String(args.kategori))
      if (args.provinsi) query.set('province', String(args.provinsi))
      if (args.status) query.set('status', String(args.status))
      if (args.portable !== undefined) query.set('portable', args.portable ? '1' : '0')
      const list = await api<any[]>(ctx, 'GET', `/api/assets?${query}`)
      const page = paginate(list, args.halaman, ukuranHalaman(args.per_halaman))
      return { total: page.total, halaman: page.halaman, jumlah_halaman: page.jumlah_halaman, aset: page.items.map(item => assetBrief(ctx, item)) }
    }
  },
  {
    name: 'moams_detail_aset',
    title: 'Detail aset',
    description: 'Detail satu aset. bagian: ringkas (default), sensor, riwayat (maintenance & kalibrasi terakhir), lengkap (semua field, besar).',
    inputSchema: {
      type: 'object',
      properties: {
        aset: { type: 'string', description: 'Id atau kode aset' },
        bagian: { type: 'string', enum: ['ringkas', 'sensor', 'riwayat', 'lengkap'] }
      },
      required: ['aset']
    },
    annotations: { readOnlyHint: true },
    akses: 'baca',
    async run(ctx, args) {
      const found = await resolveAsset(ctx, args.aset)
      const detail = await api<any>(ctx, 'GET', `/api/assets/${encodeURIComponent(found.id)}`)
      const asset = detail.asset
      const sensors = (asset.sensorsDetailed || asset.sensors || []) as any[]
      const bagian = args.bagian || 'ringkas'
      if (bagian === 'lengkap') {
        const { sensorsDetailed, ...rest } = asset
        return { ...rest, sensors: sensors.length, url: assetBrief(ctx, asset).url }
      }
      if (bagian === 'sensor') {
        return {
          aset: `${asset.code} — ${asset.name}`,
          sensor: sensors.map(item => ({
            id: item.id, nama: item.name, jenis: item.sensorTypeLabel || item.sensorType,
            besaran: item.measuredQuantityLabel || item.measuredQuantity || undefined,
            pabrikan: item.manufacturer || undefined, model: item.model || undefined,
            sn: item.serialNumber || undefined, imei: item.imei || undefined, status: item.statusLabel || item.status || undefined
          }))
        }
      }
      if (bagian === 'riwayat') {
        return {
          aset: `${asset.code} — ${asset.name}`,
          maintenance: (detail.maintenance || []).sort((a: any, b: any) => b.maintenanceDate.localeCompare(a.maintenanceDate)).slice(0, 10).map((item: any) => maintenanceBrief(ctx, item)),
          jumlah_maintenance: (detail.maintenance || []).length,
          kalibrasi: (detail.calibration || []).sort((a: any, b: any) => String(b.calibrationDate).localeCompare(String(a.calibrationDate))).slice(0, 10).map((item: any) => ({
            id: item.id, tanggal: item.calibrationDate, jenis: item.calibrationTypeLabel || item.calibrationType,
            hasil: item.resultLabel || item.result, sertifikat: item.certificateNumber, berlaku_sampai: item.expiryDate
          })),
          jumlah_kalibrasi: (detail.calibration || []).length,
          dokumen: (detail.documents || []).length
        }
      }
      const lastMaintenance = [...(detail.maintenance || [])].sort((a: any, b: any) => b.maintenanceDate.localeCompare(a.maintenanceDate))[0]
      return {
        ...assetBrief(ctx, asset),
        jenis_alat: asset.assetType, pabrikan: asset.vendorLabel || asset.vendor, model: asset.model,
        sn: asset.serialNumber, no_inventaris: asset.inventoryNumber, wigos_id: asset.wigosId || undefined,
        tahun_pengadaan: asset.procurementYear, tanggal_instalasi: asset.installationDate,
        kondisi: asset.condition, kekritisan: asset.criticality, unit_pemilik: asset.ownershipUnit,
        koordinat: [asset.latitude, asset.longitude], catatan: text(asset.notes, 400) || undefined,
        tindak_lanjut_isu: text(asset.issueFollowUp, 400) || undefined,
        jumlah_sensor: sensors.length,
        jumlah_maintenance: (detail.maintenance || []).length,
        maintenance_terakhir: lastMaintenance ? maintenanceBrief(ctx, lastMaintenance) : null,
        jumlah_kalibrasi: (detail.calibration || []).length
      }
    }
  },
  {
    name: 'moams_simpan_aset',
    title: 'Tambah / ubah aset',
    description: 'Tanpa "aset" = tambah aset baru; dengan "aset" (id/kode) = ubah, cukup kirim field yang berubah. Field umum di data: code, name, category, assetType, status, vendor, model, serialNumber, inventoryNumber, procurementYear, installationDate (YYYY-MM-DD), province, regency, siteName, latitude, longitude, condition, criticality, ownershipUnit, notes, issueFollowUp. Nilai kategori/status/pabrikan/model/provinsi/kabupaten harus dari moams_referensi. Aset baru wajib punya minimal satu sensor: isi salin_sensor_dari (kode aset sejenis; sensor disalin tanpa nomor seri) atau data.sensors = [{name, sensorType (SENSOR_TYPE), measuredQuantity (MEASURED_QUANTITY), manufacturer, model, serialNumber}]. Mengganti sensor yang rusak dicatat lewat penggantian_sensor di moams_simpan_maintenance. Untuk mengubah banyak aset sekaligus pakai moams_massal. Tampilkan ringkasan ke pengguna dan minta persetujuan sebelum memanggil.',
    inputSchema: {
      type: 'object',
      properties: {
        aset: { type: 'string', description: 'Id/kode aset yang diubah; kosongkan untuk aset baru' },
        salin_sensor_dari: { type: 'string', description: 'Id/kode aset sumber daftar sensor (khusus aset baru)' },
        data: { type: 'object', additionalProperties: true }
      },
      required: ['data']
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
    akses: 'tulis',
    async run(ctx, args) {
      wajibAkses(ctx, 'tulis', 'menyimpan aset')
      const data = { ...(args.data || {}) }
      delete data.id
      if (!Object.keys(data).length) throw new ToolError('data kosong.')
      if (args.aset) {
        const found = await resolveAsset(ctx, args.aset)
        const saved = await api<any>(ctx, 'PUT', `/api/assets/${encodeURIComponent(found.id)}`, data)
        return { aksi: 'diubah', id: saved.id, kode: saved.code, nama: saved.name, field: Object.keys(data), url: assetBrief(ctx, saved).url }
      }
      if (!data.name || !data.category) throw new ToolError('Aset baru wajib punya name dan category.')
      if (args.salin_sensor_dari && !data.sensors?.length) {
        const source = await resolveAsset(ctx, args.salin_sensor_dari)
        const detail = await api<any>(ctx, 'GET', `/api/assets/${encodeURIComponent(source.id)}`)
        data.sensors = (detail.asset.sensors || []).map(({ id, serialNumber, imei, ...sensor }: any) => sensor)
        if (!data.sensors.length) throw new ToolError(`Aset ${source.code} tidak punya sensor untuk disalin.`)
      }
      const saved = await api<any>(ctx, 'POST', '/api/assets', data)
      return { aksi: 'dibuat', id: saved.id, kode: saved.code, nama: saved.name, url: assetBrief(ctx, saved).url }
    }
  },
  {
    name: 'moams_nonaktifkan_aset',
    title: 'Nonaktifkan aset',
    description: 'Nonaktifkan aset tanpa menghapus: ubah status aset menjadi INACTIVE atau DECOMMISSIONED. Riwayat tetap tersimpan (hapus permanen: moams_hapus, khusus Superadmin). konfirmasi harus sama dengan kode aset. Minta persetujuan pengguna dulu.',
    inputSchema: {
      type: 'object',
      properties: {
        aset: { type: 'string', description: 'Id/kode aset' },
        status: { type: 'string', enum: ['INACTIVE', 'DECOMMISSIONED'] },
        konfirmasi: { type: 'string', description: 'Kode aset, diketik ulang sebagai konfirmasi' }
      },
      required: ['aset', 'status', 'konfirmasi']
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    akses: 'tulis',
    async run(ctx, args) {
      wajibAkses(ctx, 'tulis', 'menonaktifkan aset')
      const found = await resolveAsset(ctx, args.aset)
      wajibKonfirmasi(args.konfirmasi, found.code, 'kode aset')
      const saved = await api<any>(ctx, 'PUT', `/api/assets/${encodeURIComponent(found.id)}`, { status: args.status })
      return { aksi: 'status diubah', kode: saved.code, nama: saved.name, status_lama: found.status, status_baru: saved.status, url: assetBrief(ctx, saved).url }
    }
  },
  {
    name: 'moams_cari_maintenance',
    title: 'Cari / detail maintenance',
    description: 'Dengan id (UUID atau no. MT-YYYY-XXXXXX) = detail satu maintenance (termasuk penggantian sensor, suku cadang, lampiran). Tanpa id = daftar ringkas terbaru, bisa difilter aset, jenis, rentang tanggal (YYYY-MM-DD), q (teks di deskripsi). per_halaman bawaan 25 (maks 100).',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        aset: { type: 'string', description: 'Id/kode aset' },
        jenis: { type: 'string', description: 'Nilai MAINTENANCE_TYPE' },
        dari: { type: 'string' },
        sampai: { type: 'string' },
        q: { type: 'string' },
        halaman: { type: 'integer', minimum: 1 },
        per_halaman: { type: 'integer', minimum: 1, maximum: 100 }
      }
    },
    annotations: { readOnlyHint: true },
    akses: 'baca',
    async run(ctx, args) {
      if (args.id) {
        const item = await maintenanceById(ctx, args.id)
        const asset = await resolveAsset(ctx, item.assetId).catch(() => null)
        const data = await readData()
        const sensorNama = (id: string) => data.assets.find(a => a.id === item.assetId)?.sensors?.find(s => s.id === id)?.name || id
        const part = (id: string) => (data.spareParts || []).find(p => p.id === id)
        return {
          ...maintenanceBrief(ctx, item, asset),
          deskripsi: item.description,
          durasi_jam: item.durationHours,
          checklist: item.checklistLabels || item.checklist,
          checklist_id: item.checklist,
          sensor_dikerjakan: (item.maintainedSensors || []).map((s: any) => s.name),
          sensor_ids: item.sensorIds,
          catatan_teknisi: item.technicianNotes || undefined,
          penggantian_sensor: (item.sensorReplacements || []).map((entry: any) => ({
            sensor: sensorNama(entry.sensorId), sensor_id: entry.sensorId, grup: entry.groupId,
            sebelumnya: entry.previous, pengganti: entry.replacement, alasan: entry.reason || undefined
          })),
          suku_cadang: (item.sparePartUsage || []).map((use: any) => ({
            kode: part(use.sparePartId)?.code, nama: part(use.sparePartId)?.name, gudang: use.warehouse, jumlah: use.quantity,
            untuk_penggantian: use.replacementGroupId ? true : undefined, catatan: use.note || undefined
          })),
          dokumen: (item.documents || []).map((d: any) => ({ id: d.id, nama: d.title || d.fileName || d.name, url: d.externalUrl || d.url || d.fileUrl || d.link })),
          foto: (item.photos || []).length
        }
      }
      let assetFilter: any = null
      if (args.aset) assetFilter = await resolveAsset(ctx, args.aset)
      const query = new URLSearchParams()
      if (assetFilter) query.set('assetId', assetFilter.id)
      if (args.jenis) query.set('type', String(args.jenis))
      let list = await api<any[]>(ctx, 'GET', `/api/maintenance?${query}`)
      if (args.dari) list = list.filter(item => item.maintenanceDate >= String(args.dari))
      if (args.sampai) list = list.filter(item => item.maintenanceDate <= String(args.sampai))
      if (args.q) {
        const q = String(args.q).toLowerCase()
        list = list.filter(item => `${item.description} ${item.technicianNotes || ''} ${item.location || ''}`.toLowerCase().includes(q))
      }
      const assets = new Map((await api<any[]>(ctx, 'GET', '/api/assets')).map(item => [item.id, item]))
      const page = paginate(list, args.halaman, ukuranHalaman(args.per_halaman))
      return { total: page.total, halaman: page.halaman, jumlah_halaman: page.jumlah_halaman, maintenance: page.items.map(item => maintenanceBrief(ctx, item, assets.get(item.assetId))) }
    }
  },
  {
    name: 'moams_simpan_maintenance',
    title: 'Tambah / ubah maintenance',
    description: 'Tanpa id = tambah maintenance; dengan id = ubah (field yang tidak dikirim tetap, termasuk penggantian sensor & suku cadang lama). Wajib untuk baru: aset, tanggal (YYYY-MM-DD), jenis (MAINTENANCE_TYPE), teknisi (TECHNICIAN_TEAM), deskripsi, checklist (id dari moams_referensi CHECKLIST_MAINTENANCE, atau label persis). penggantian_sensor mencatat sensor yang diganti (SN/model baru otomatis tercatat di aset, unit dari gudang mengurangi stok). suku_cadang = barang lain yang dipakai. tautan_dokumen = URL yang dilampirkan. Untuk melampirkan berkas/foto asli, pakai moams_unggah setelah maintenance tersimpan. Tampilkan ringkasan isian dan minta persetujuan pengguna sebelum memanggil.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'UUID / no. MT- untuk ubah' },
        aset: { type: 'string', description: 'Id/kode aset' },
        tanggal: { type: 'string' },
        jenis: { type: 'string' },
        teknisi: { type: 'string' },
        durasi_jam: { type: 'number', minimum: 0 },
        deskripsi: { type: 'string' },
        checklist: { type: 'array', items: { type: 'string' } },
        sensor_ids: { type: 'array', items: { type: 'string' }, description: 'Opsional; default dari checklist sensor' },
        catatan_teknisi: { type: 'string' },
        penggantian_sensor: SKEMA_PENGGANTIAN,
        suku_cadang: SKEMA_SUKU_CADANG,
        tautan_dokumen: { type: 'array', items: { type: 'string' } }
      }
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
    akses: 'tulis',
    async run(ctx, args) {
      wajibAkses(ctx, 'tulis', 'menyimpan maintenance')
      const links = (args.tautan_dokumen || []).map((link: string) => String(link).trim()).filter(Boolean)
      if (links.some((link: string) => !/^https?:\/\//i.test(link))) throw new ToolError('tautan_dokumen harus berupa URL http/https.')

      if (args.id) {
        const existing = await maintenanceById(ctx, args.id)
        const { data, log } = await payloadMaintenanceTersimpan(existing.id)
        const assetId = args.aset ? (await resolveAsset(ctx, args.aset)).id : log.assetId
        if (assetId !== log.assetId && (log.sensorReplacements?.length) && args.penggantian_sensor === undefined) {
          throw new ToolError('Maintenance ini memuat penggantian sensor milik aset lama; kirim penggantian_sensor yang baru (atau []) bila asetnya diganti.')
        }
        const type = args.jenis ?? log.maintenanceType
        const checklist = args.checklist
          ? resolveChecklist(args.checklist, await checklistOptions(assetId, type), log.checklist || [])
          : log.checklist
        const payload = {
          assetId,
          maintenanceDate: args.tanggal ? tanggalValid(args.tanggal, 'tanggal') : log.maintenanceDate,
          maintenanceType: type,
          technician: args.teknisi ?? log.technician,
          durationHours: args.durasi_jam ?? log.durationHours,
          description: args.deskripsi ?? log.description,
          checklist,
          sensorIds: args.sensor_ids ?? (args.checklist ? undefined : log.sensorIds),
          technicianNotes: args.catatan_teknisi ?? log.technicianNotes,
          ...bangunPenggantian(data, assetId, args, log),
          documentLinks: links
        }
        const saved = await api<any>(ctx, 'PUT', `/api/maintenance/${encodeURIComponent(existing.id)}`, payload)
        return {
          aksi: 'diubah', id: existing.id, no: existing.displayId,
          penggantian_sensor: (saved.sensorReplacements || []).length, suku_cadang: (saved.sparePartUsage || []).length,
          url: `${ctx.base}/maintenance/${existing.id}`
        }
      }

      for (const field of ['aset', 'tanggal', 'jenis', 'teknisi', 'deskripsi'] as const) {
        if (!args[field]) throw new ToolError(`${field} wajib diisi untuk maintenance baru.`)
      }
      const tanggal = tanggalValid(args.tanggal, 'tanggal')
      const asset = await resolveAsset(ctx, args.aset)
      const data = await readData()
      const checklist = resolveChecklist(args.checklist || [], await checklistOptions(asset.id, args.jenis))
      const saved = await api<any>(ctx, 'POST', '/api/maintenance', {
        assetId: asset.id,
        maintenanceDate: tanggal,
        maintenanceType: args.jenis,
        technician: args.teknisi,
        durationHours: args.durasi_jam ?? 0,
        description: args.deskripsi,
        checklist,
        sensorIds: args.sensor_ids,
        technicianNotes: args.catatan_teknisi || '',
        ...bangunPenggantian(data, asset.id, args),
        documentLinks: links
      })
      const no = `MT-${String(saved.maintenanceDate).slice(0, 4)}-${String(saved.id).slice(-6).toUpperCase()}`
      return {
        aksi: 'dibuat', id: saved.id, no, aset: `${asset.code} — ${asset.name}`, tanggal: saved.maintenanceDate,
        penggantian_sensor: (saved.sensorReplacements || []).length, suku_cadang: (saved.sparePartUsage || []).length,
        url: `${ctx.base}/maintenance/${saved.id}`,
        lampiran: 'Untuk melampirkan PDF/foto asli, panggil moams_unggah(aksi="siapkan", tujuan="MAINTENANCE_DOKUMEN" atau "MAINTENANCE_FOTO", id).'
      }
    }
  },
  {
    name: 'moams_hapus_maintenance',
    title: 'Hapus maintenance',
    description: 'Hapus permanen satu maintenance beserta foto/dokumennya; stok suku cadang yang dipakai kembali dan data sensor kembali ke sebelum penggantian. Hanya Superadmin (akses PENUH). konfirmasi harus sama dengan no. maintenance (MT-YYYY-XXXXXX). Wajib minta persetujuan pengguna dulu.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'UUID atau no. MT-' },
        konfirmasi: { type: 'string', description: 'No. maintenance MT-YYYY-XXXXXX diketik ulang' }
      },
      required: ['id', 'konfirmasi']
    },
    annotations: { readOnlyHint: false, destructiveHint: true },
    akses: 'hapus',
    async run(ctx, args) {
      wajibAkses(ctx, 'hapus', 'menghapus maintenance')
      const existing = await maintenanceById(ctx, args.id)
      wajibKonfirmasi(args.konfirmasi, existing.displayId, 'no. maintenance')
      await api(ctx, 'DELETE', `/api/maintenance/${encodeURIComponent(existing.id)}`)
      return { aksi: 'dihapus', no: existing.displayId, tanggal: existing.maintenanceDate }
    }
  },
  {
    name: 'moams_ringkasan',
    title: 'Ringkasan dashboard',
    description: 'Ringkasan kondisi MOAMS: jumlah aset, status monitoring OK/WARNING/NOT OK per sistem, daftar masalah teratas, dan alert aktif. Data per stasiun/jam ada di moams_monitoring.',
    inputSchema: { type: 'object', properties: { maks_masalah: { type: 'integer', minimum: 0, maximum: 200 } } },
    annotations: { readOnlyHint: true },
    akses: 'baca',
    async run(ctx, args) {
      const [dashboard, alerts] = await Promise.all([
        api<any>(ctx, 'GET', '/api/dashboard'),
        api<any>(ctx, 'GET', '/api/alerts').catch(() => null)
      ])
      const limit = Number.isInteger(args.maks_masalah) ? args.maks_masalah : 15
      return {
        tanggal_laporan: dashboard.monitoringReportDate,
        total_aset: dashboard.assetsTotal,
        monitoring: { ok: dashboard.monitoringOkTotal, warning: dashboard.monitoringWarningTotal, not_ok: dashboard.monitoringNotOkTotal, belum_terhubung: dashboard.monitoringUnlinkedTotal },
        sla_rata_rata: dashboard.monitoringOverallAverageSla,
        per_sistem: dashboard.monitoringSystemSummaries,
        downtime_aktif: dashboard.activeDowntimeTotal,
        masalah_teratas: (dashboard.topIssues || []).slice(0, limit).map((item: any) => ({
          aset: `${item.assetCode} — ${item.assetName}`, sistem: item.system, status: item.status,
          ketersediaan: item.availabilityPercent, update_terakhir: item.lastUpdate,
          tindak_lanjut: text(item.issueFollowUp, 160) || undefined
        })),
        jumlah_masalah: (dashboard.topIssues || []).length,
        alert: (alerts?.alerts || []).map((item: any) => ({ tingkat: item.severity, judul: item.title, pesan: text(item.message, 200), sejak: item.since || undefined })),
        sumber_data_bermasalah: (alerts?.sources || []).filter((item: any) => !item.ok).map((item: any) => `${item.label}: ${text(item.note, 120)}`)
      }
    }
  }
]
