import { vawsNumberOfAsset } from '../../utils/vaws-assets'
import { requireUser } from '../../utils/auth'
import {
  matchingMonitoringAssets,
  monitoringSystemForAsset,
  nameTokens,
  normalizeStationName
} from '../../utils/monitoring'
import { readData } from '../../utils/store'
import type { Asset, MonitoringStation } from '../../utils/types'

const ASET_BARU = '__aset_baru__'
// Kata wilayah yang terlalu umum untuk dijadikan tanda kemiripan nama.
const KATA_UMUM = new Set(['KOTA', 'KABUPATEN', 'KAB', 'PROVINSI', 'PULAU', 'LOKASI', 'BERGERAK', 'KAPAL', 'VESSEL'])

/**
 * Status tautan aset ke API monitoring untuk tab Koneksi Monitoring di
 * formulir aset. Dihitung dari isian formulir yang sedang dibuka (belum
 * disimpan), memakai aturan pencocokan yang sama dengan dashboard, sehingga
 * yang terlihat di formulir sama dengan yang akan terjadi setelah disimpan.
 *
 * Mengembalikan: stasiun yang terhubung beserta caranya (manual/otomatis),
 * saran stasiun bila belum terhubung, dan seluruh stasiun API beserta aset
 * yang sudah memakainya.
 */
export default defineEventHandler(async (event) => {
  await requireUser(event)
  const body = (await readBody(event).catch(() => ({}))) || {}
  const data = await readData()
  const stations: MonitoringStation[] = data.monitoring?.stations || []

  const selfId = typeof body.assetId === 'string' && body.assetId ? body.assetId : ASET_BARU
  const original = data.assets.find(asset => asset.id === selfId)
  const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '')
  const candidate = {
    ...(original || {}),
    id: selfId,
    code: text(body.code) || original?.code || '',
    category: text(body.category),
    name: text(body.name),
    siteName: text(body.siteName),
    regency: text(body.regency) || original?.regency || '',
    monitoringSystem: text(body.monitoringSystem),
    monitoringStationName: text(body.monitoringStationName)
  } as Asset
  const assets = [...data.assets.filter(asset => asset.id !== selfId), candidate]

  const usage = stations.map(station => ({ station, users: matchingMonitoringAssets(station, assets) }))
  const current = usage.find(item => item.users.some(asset => asset.id === selfId))
  const manual = Boolean(candidate.monitoringStationName)
  const method = current
    ? (manual && normalizeStationName(candidate.monitoringStationName) === normalizeStationName(current.station.stationName) ? 'manual' : 'otomatis')
    : null

  const others = (users: Asset[]) => users.filter(asset => asset.id !== selfId).map(asset => ({ id: asset.id, code: asset.code, name: asset.name }))
  const stationDto = (station: MonitoringStation, users: Asset[]) => ({
    system: station.system,
    stationName: station.stationName,
    status: station.status,
    rawStatus: station.rawStatus || station.status,
    availabilityPercent: station.availabilityPercent,
    usedBy: others(users)
  })

  const expectedSystem = monitoringSystemForAsset(candidate)

  // Saran hanya bila belum terhubung. Nama yang mirip diberi skor dari kata
  // yang sama; stasiun yang belum dipakai aset mana pun mendapat tambahan,
  // karena kasus seperti aset "Cilegon" dan stasiun "Ciwandan" tidak punya
  // kata yang sama sama sekali, tetapi hanya stasiun itu yang belum bertuan.
  const suggestions = current
    ? []
    : usage
        .filter(item => !expectedSystem || item.station.system === expectedSystem)
        .map((item) => {
          const reasons: string[] = []
          let score = 0
          const assetTokens = new Set([...nameTokens(candidate.name), ...nameTokens(candidate.siteName), ...nameTokens(candidate.regency)])
          const stationTokens = nameTokens(item.station.stationName)
          // Angka Romawi ("III") juga diabaikan: nama kapal bersaudara selalu memilikinya.
          const shared = [...stationTokens].filter(token => assetTokens.has(token) && !KATA_UMUM.has(token) && !/^[IVXL]+$/.test(token))
          const free = others(item.users).length === 0
          if (shared.length) {
            // Stasiun yang sudah dipakai aset lain tetap disarankan, tetapi
            // dengan bobot lebih kecil karena kemungkinan besar bukan aset ini.
            score += (shared.length / Math.max(1, stationTokens.size)) * (free ? 1 : 0.5)
            reasons.push(`Nama mirip (${shared.map(token => token.charAt(0) + token.slice(1).toLowerCase()).join(', ')})`)
          }
          // Kapal VAWS dikenali dari nomornya, misalnya aset ber-BMKG ID "MMS1_VAWS_6"
          // (kode lama "MMS1-VAWS#6") dan stasiun "#06 - ...".
          const assetNumber = String(vawsNumberOfAsset(candidate) ?? `${candidate.code} ${candidate.name}`.match(/#\s*0*(\d+)/)?.[1] ?? '') || undefined
          const stationNumber = item.station.stationName.match(/^#\s*0*(\d+)/)?.[1]
          if (assetNumber && stationNumber && assetNumber === stationNumber) {
            score += 1
            reasons.push(`Nomor sama (#${assetNumber})`)
          }
          if (free) {
            score += 0.3
            reasons.push('Belum dipakai aset lain')
          }
          return { ...stationDto(item.station, item.users), score: Math.round(score * 100) / 100, reasons }
        })
        .filter(item => item.score > 0)
        .sort((a, b) => b.score - a.score || a.stationName.localeCompare(b.stationName))
        .slice(0, 3)

  return {
    snapshotDate: data.monitoring?.reportDate || null,
    expectedSystem,
    current: current ? stationDto(current.station, current.users) : null,
    method,
    // Stasiun dipilih manual tetapi tidak ditemukan lagi di API, misalnya
    // kapal yang sudah tidak dipantau.
    missingManual: manual && !current
      ? { system: candidate.monitoringSystem, stationName: candidate.monitoringStationName }
      : null,
    suggestions,
    stations: usage
      .map(item => stationDto(item.station, item.users))
      .sort((a, b) => a.system.localeCompare(b.system) || a.stationName.localeCompare(b.stationName, 'id'))
  }
})
