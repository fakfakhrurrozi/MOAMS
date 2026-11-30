import type { Asset, AssetSensor, MaintenanceLog, MoamsData, SensorIdentity, SensorReplacement } from './types'

/**
 * Penggantian sensor dicatat pada maintenance, lalu identitas sensor di
 * Detail Alat (pabrikan, model, serial number, IMEI) diturunkan dari rantai
 * penggantian tersebut:
 *
 * - identitas terkini = hasil penggantian terakhir menurut tanggal maintenance;
 * - "sebelumnya" pada tiap penggantian = hasil penggantian sebelumnya, dan
 *   untuk penggantian pertama = identitas sensor sebelum pernah diganti.
 *
 * Dengan begitu menyunting tanggal, mengubah, atau menghapus maintenance
 * selalu mengembalikan sensor ke keadaan yang konsisten dengan riwayatnya.
 */

export interface SensorReplacementInput {
  groupId?: string
  sensorIds?: string[]
  manufacturer?: string
  model?: string
  serialNumber?: string
  imei?: string
  reason?: string
}

const EMPTY_IDENTITY: SensorIdentity = { manufacturer: '', model: '', serialNumber: '', imei: '' }

export function sensorIdentity(sensor?: Partial<AssetSensor>): SensorIdentity {
  return {
    manufacturer: sensor?.manufacturer?.trim() || '',
    model: sensor?.model?.trim() || '',
    serialNumber: sensor?.serialNumber?.trim() || '',
    imei: sensor?.imei?.trim() || ''
  }
}

export function validateSensorReplacements(asset: Asset, input: SensorReplacementInput[] = []): SensorReplacement[] {
  const seen = new Set<string>()
  const entries: SensorReplacement[] = []
  for (const item of input) {
    const sensorIds = [...new Set((item.sensorIds || []).filter(Boolean))]
    if (!sensorIds.length) throw createError({ statusCode: 400, statusMessage: 'Pilih sensor yang diganti' })
    for (const id of sensorIds) {
      if (!asset.sensors?.some(sensor => sensor.id === id)) {
        throw createError({ statusCode: 400, statusMessage: 'Sensor yang diganti tidak sesuai dengan aset yang dipilih' })
      }
      if (seen.has(id)) throw createError({ statusCode: 400, statusMessage: 'Satu sensor hanya boleh dicatat sekali penggantiannya dalam satu maintenance' })
      seen.add(id)
    }
    const replacement = sensorIdentity(item)
    if (!replacement.serialNumber && !replacement.model) {
      throw createError({ statusCode: 400, statusMessage: 'Isi serial number atau model sensor pengganti' })
    }
    const groupId = item.groupId?.trim() || crypto.randomUUID()
    for (const sensorId of sensorIds) {
      entries.push({
        sensorId,
        groupId,
        previous: { ...EMPTY_IDENTITY },
        replacement: { ...replacement },
        reason: item.reason?.trim() || ''
      })
    }
  }
  return entries
}

function entryFor(log: MaintenanceLog, sensorId: string) {
  return log.sensorReplacements?.find(entry => entry.sensorId === sensorId)
}

function chronological(a: MaintenanceLog, b: MaintenanceLog) {
  return a.maintenanceDate.localeCompare(b.maintenanceDate)
    || (a.createdAt || '').localeCompare(b.createdAt || '')
    || a.id.localeCompare(b.id)
}

/**
 * Menyelaraskan sensor aset setelah sebuah maintenance dibuat (before = null),
 * diubah, atau dihapus (after = null). Dipanggil sebelum `data.maintenance`
 * diperbarui; `after` adalah objek yang akan disimpan.
 */
export function syncSensorReplacements(data: MoamsData, before: MaintenanceLog | null, after: MaintenanceLog | null) {
  const recordId = (after || before)?.id
  const assetIds = new Set([before?.assetId, after?.assetId].filter(Boolean) as string[])

  for (const assetId of assetIds) {
    const asset = data.assets.find(item => item.id === assetId)
    if (!asset?.sensors?.length) continue
    const oldRecord = before?.assetId === assetId ? before : null
    const newRecord = after?.assetId === assetId ? after : null
    const touched = new Set([
      ...(oldRecord?.sensorReplacements || []).map(entry => entry.sensorId),
      ...(newRecord?.sensorReplacements || []).map(entry => entry.sensorId)
    ])

    for (const sensorId of touched) {
      const sensor = asset.sensors.find(item => item.id === sensorId)
      if (!sensor) continue
      const others = data.maintenance.filter(log => log.assetId === assetId && log.id !== recordId && entryFor(log, sensorId))
      const oldChain = [...others, ...(oldRecord && entryFor(oldRecord, sensorId) ? [oldRecord] : [])].sort(chronological)
      const newChain = [...others, ...(newRecord && entryFor(newRecord, sensorId) ? [newRecord] : [])].sort(chronological)
      const base = oldChain[0] ? { ...entryFor(oldChain[0], sensorId)!.previous } : sensorIdentity(sensor)

      newChain.forEach((log, index) => {
        const entry = entryFor(log, sensorId)!
        const appendedNew = !before && log === newRecord && index === newChain.length - 1 && index > 0
        // Penggantian baru di ujung rantai mengambil identitas sensor saat ini,
        // sehingga koreksi manual di Detail Alat ikut tercatat sebagai "sebelumnya".
        entry.previous = index === 0 ? { ...base } : appendedNew ? sensorIdentity(sensor) : { ...entryFor(newChain[index - 1]!, sensorId)!.replacement }
      })

      const terakhirRantai = newChain.at(-1)
    const current = terakhirRantai ? entryFor(terakhirRantai, sensorId)!.replacement : base
      Object.assign(sensor, current)
    }
    if (touched.size) asset.updatedAt = new Date().toISOString()
  }
}
