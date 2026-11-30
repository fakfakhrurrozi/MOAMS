import { UNIDENTIFIED_REGENCY } from '~~/shared/wilayah-indonesia'
import sumber from '../hf-radar-sites.json'
import { normalizeSensors, sensorQuantities, sensorsFromLegacyQuantities } from '../sensors'
import type { Asset, MoamsData } from '../types'

/**
 * Meluruskan data HF Radar berdasarkan "List koordinat dan frekuensi_Array.xlsx":
 *
 * HF Radar Array
 * - nama mengikuti AOI resmi (AOI 4 adalah Perairan Sumatra Barat, bukan AOI 1);
 * - koordinat dan frekuensi dilengkapi, site terpasang yang belum ada didaftarkan
 *   (Natuna AOI 3, NTT AOI 7, Aceh AOI 9, Sulawesi Utara AOI 10). Site berstatus
 *   "Plan" tidak didaftarkan;
 * - status dari API memakai laporan "Combined" per AOI, bukan per site, karena
 *   sebagian site melaporkan frekuensi High dan Low terpisah.
 *
 * HF Radar Monopoles
 * - tetap dua aset per lokasi (dua site radial, metadata masing-masing), tetapi
 *   keduanya ditautkan ke satu stasiun API gabungan: BALI, KALA (Labuan Bajo),
 *   BADA (Selat Sunda), SEGA (Selat Lombok).
 */
export const HF_RADAR_MIGRATION = 'hf-radar-2026-10'

type Site = { aoi: number; aoiName: string; site: string; frequency: string; longitude: number | null; latitude: number | null; status: string; type: string }

/** Penggalan nama aset lama yang menunjuk site pada berkas koordinat. */
const ALIAS: Record<string, string> = {
  glagah: 'Glagah', pandan: 'Pandan', 'tanjung lesung': 'Tanjung Lesung', carita: 'Carita',
  'al-hakim': 'Al-Hakim', annas: 'Anas', 'teluk betung': 'Teluk Buton', 'teluk buton': 'Teluk Buton',
  lamteugoh: 'Lamteungoh', lamteungoh: 'Lamteungoh', 'ujung batee': 'Ujongbatee', ujongbatee: 'Ujongbatee'
}

const PROVINCE_BY_AOI: Record<number, string> = {
  1: 'Banten', 3: 'Kepulauan Riau', 4: 'Sumatera Barat', 5: 'DI Yogyakarta', 7: 'Nusa Tenggara Timur', 9: 'Aceh', 10: 'Sulawesi Utara'
}

/** Stasiun API gabungan per AOI (laporan arus "Combined"). */
const ARRAY_STATION_BY_AOI: Record<number, string> = {
  1: 'Sunda-Combined Low', 3: 'Natuna-Combined Low', 4: 'Padang-Combined Low', 5: 'Yogyakarta-Combined Low'
}

const MONOPOLE_STATION: Array<[RegExp, string]> = [
  [/Selat Bali/i, 'BALI'], [/Labuan Bajo/i, 'KALA'], [/Selat Sunda/i, 'BADA'], [/Selat Lombok/i, 'SEGA']
]

function ensureRegency(data: MoamsData, province: string, regency: string) {
  const items = data.catalogs.filter(item => item.group === 'REGENCY' && item.parentValue === province && item.value === regency)
  for (const item of items) { item.deleted = false; item.active = true }
  if (items.length) return
  data.catalogs.push({
    id: `catalog-aloptama-regency-${province.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${regency.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    group: 'REGENCY', value: regency, label: regency, parentValue: province, active: true, createdAt: new Date().toISOString()
  })
}

export function applyHfRadar(data: MoamsData) {
  const sites = (sumber.sites as Site[]).filter(item => item.type === 'Array' && item.status === 'Installed')
  const renamed: string[] = []
  const created: string[] = []
  const coordinates: string[] = []
  const linked: string[] = []
  const now = new Date().toISOString()
  const arrays = data.assets.filter(asset => asset.category === 'HF_RADAR_ARRAY')
  const nextCode = () => `RADAR-${String(Math.max(0, ...data.assets.map(asset => Number(asset.code.match(/^RADAR-(\d+)$/)?.[1] || 0))) + 1).padStart(3, '0')}`

  for (const site of sites) {
    const name = `HF Radar Array AOI ${site.aoi} ${site.aoiName} - ${site.site}`
    const cluster = `HF Radar Array AOI ${site.aoi} ${site.aoiName}`
    let asset = arrays.find(item => {
      const lower = item.name.toLowerCase()
      return Object.entries(ALIAS).some(([alias, target]) => target === site.site && lower.includes(alias))
    })
    if (!asset) {
      const code = nextCode()
      const province = PROVINCE_BY_AOI[site.aoi] || 'Belum Teridentifikasi'
      const sensors = normalizeSensors(sensorsFromLegacyQuantities(['SURFACE_CURRENT_SPEED', 'SURFACE_CURRENT_DIRECTION', 'WAVE_HEIGHT'], `aloptama-${code.toLowerCase()}`), [], `aloptama-${code.toLowerCase()}`)
      asset = {
        id: `aloptama-${code.toLowerCase()}`,
        code,
        inventoryNumber: '-',
        serialNumber: '-',
        name,
        category: 'HF_RADAR_ARRAY',
        assetType: 'HF Radar Array',
        vendor: 'Belum Teridentifikasi',
        model: 'HF Radar',
        status: 'ACTIVE',
        condition: 'GOOD',
        province,
        regency: UNIDENTIFIED_REGENCY,
        latitude: 0,
        longitude: 0,
        sensors,
        measuredQuantities: sensorQuantities(sensors),
        operatingEnvironment: 'COASTAL',
        stationType: 'landFixed',
        programmeAffiliation: 'Jaringan Observasi Meteorologi Maritim BMKG',
        samplingStrategy: 'continuous',
        referenceTime: 'UTC',
        contacts: [],
        applicationAreas: [],
        sourceSystem: sumber.source,
        description: 'Site HF Radar Array terpasang; kabupaten/kota, UPT, dan kelengkapan lain belum tersedia.',
        createdAt: now,
        updatedAt: now
      } as Asset
      data.assets.push(asset)
      arrays.push(asset)
      ensureRegency(data, province, UNIDENTIFIED_REGENCY)
      created.push(`${code} ${name}`)
    } else if (asset.name !== name) {
      renamed.push(`${asset.name} -> ${name}`)
      asset.name = name
    }
    asset.siteName = site.site
    asset.stationCluster = cluster
    if (site.frequency) asset.instrumentSpecifications = `Frekuensi ${site.frequency}; jenis Array`

    // Bujur Glagah pada berkas sama persis dengan Pandan (salah salin); koordinat
    // yang sudah ada dipertahankan bila koordinat berkas menyalin site lain.
    const duplicate = sites.some(other => other !== site && other.longitude === site.longitude && other.latitude !== site.latitude)
    const hasCoordinates = Boolean(asset.latitude || asset.longitude)
    if (site.latitude != null && site.longitude != null && !(duplicate && hasCoordinates)) {
      if (Math.max(Math.abs(asset.latitude - site.latitude), Math.abs(asset.longitude - site.longitude)) > 0.0001) {
        coordinates.push(`${asset.name}: ${asset.latitude}, ${asset.longitude} -> ${site.latitude}, ${site.longitude}`)
        asset.latitude = site.latitude
        asset.longitude = site.longitude
      }
    }
    const station = ARRAY_STATION_BY_AOI[site.aoi]
    if (station && asset.monitoringStationName !== station) {
      asset.monitoringSystem = 'HF RADAR ARRAY'
      asset.monitoringStationName = station
      linked.push(`${asset.name} -> ${station}`)
    }
    asset.updatedAt = now
  }

  for (const asset of data.assets.filter(item => item.category === 'HF_RADAR_MONOPOLES')) {
    const station = MONOPOLE_STATION.find(([pattern]) => pattern.test(asset.name))?.[1]
    if (!station || asset.monitoringStationName === station) continue
    asset.monitoringSystem = 'HF RADAR MONOPOLES'
    asset.monitoringStationName = station
    asset.updatedAt = now
    linked.push(`${asset.name} -> ${station}`)
  }

  return { renamed, created, coordinates, linked }
}
