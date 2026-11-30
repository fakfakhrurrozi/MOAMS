import { normalizeSensors, sensorQuantities, sensorsFromLegacyQuantities } from '../sensors'
import type { Asset, MoamsData } from '../types'

/**
 * HF Radar Array November 2026:
 * - menambah site AOI 2 (Perairan Selayar), AOI 6 (Perairan Jawa Timur), dan AOI 8
 *   (Perairan IKN, Kalimantan Timur) dengan koordinat dari tangkapan layar sistem WERA dan
 *   Google Earth yang diberikan pengguna (19 Nov 2026);
 * - mengisi kabupaten/kota dan provinsi site Array yang masih "Belum Teridentifikasi",
 *   hasil pencocokan koordinat (OpenStreetMap). Isian yang sudah diubah pengguna tidak ditimpa.
 */
export const HF_RADAR_AOI_BARU_MIGRATION = 'hf-radar-aoi-baru-2026-11'

const BELUM = 'Belum Teridentifikasi'

type Situs = { aoi: number, aoiName: string, site: string, lat: number, lon: number, province: string, regency: string }

const SITUS_BARU: Situs[] = [
  { aoi: 2, aoiName: 'Perairan Selayar', site: 'Opu Karajeng', lat: -5.9019444, lon: 120.4511111, province: 'Sulawesi Selatan', regency: 'Kabupaten Kepulauan Selayar' },
  { aoi: 2, aoiName: 'Perairan Selayar', site: 'Merpati', lat: -5.5533333, lon: 120.2044444, province: 'Sulawesi Selatan', regency: 'Kabupaten Bulukumba' },
  { aoi: 6, aoiName: 'Perairan Jawa Timur', site: 'Javasindo', lat: -7.0340667, lon: 112.6455083, province: 'Jawa Timur', regency: 'Kabupaten Gresik' },
  { aoi: 6, aoiName: 'Perairan Jawa Timur', site: 'Bancaran', lat: -7.0015667, lon: 112.7692361, province: 'Jawa Timur', regency: 'Kabupaten Bangkalan' },
  { aoi: 8, aoiName: 'Perairan IKN', site: 'Apiapi', lat: -1.436925, lon: 116.571675, province: 'Kalimantan Timur', regency: 'Kabupaten Penajam Paser Utara' },
  { aoi: 8, aoiName: 'Perairan IKN', site: 'Lamaru', lat: -1.1930944, lon: 117.0046667, province: 'Kalimantan Timur', regency: 'Kota Balikpapan' }
]

/** Wilayah site Array yang sudah ada (per nama site). */
const WILAYAH: Record<string, [string, string]> = {
  'Tanjung Lesung': ['Banten', 'Kabupaten Pandeglang'],
  Carita: ['Banten', 'Kabupaten Serang'],
  'Teluk Buton': ['Kepulauan Riau', 'Kabupaten Natuna'],
  Tanjung: ['Kepulauan Riau', 'Kabupaten Natuna'],
  'Al-Hakim': ['Sumatera Barat', 'Kota Padang'],
  Anas: ['Sumatera Barat', 'Kota Pariaman'],
  Glagah: ['DI Yogyakarta', 'Kabupaten Kulon Progo'],
  Pandan: ['Jawa Tengah', 'Kabupaten Kebumen'],
  Teres: ['Nusa Tenggara Timur', 'Kabupaten Kupang'],
  Haubenkase: ['Nusa Tenggara Timur', 'Kabupaten Kupang'],
  Lamteungoh: ['Aceh', 'Kabupaten Aceh Besar'],
  Ujongbatee: ['Aceh', 'Kabupaten Aceh Besar'],
  Lolak: ['Sulawesi Utara', 'Kabupaten Bolaang Mongondow'],
  Poigar: ['Sulawesi Utara', 'Kabupaten Bolaang Mongondow']
}

function adaWilayah(data: MoamsData, province: string, regency: string) {
  return data.catalogs.some(item => !item.deleted && item.group === 'REGENCY' && item.parentValue === province && item.value === regency)
}

export function applyHfRadarAoiBaru(data: MoamsData) {
  const now = new Date().toISOString()
  const dibuat: string[] = []
  const wilayahDiisi: string[] = []
  const arrays = () => data.assets.filter(asset => asset.category === 'HF_RADAR_ARRAY')
  const nextCode = () => `RADAR-${String(Math.max(0, ...data.assets.map(asset => Number(asset.code.match(/^RADAR-(\d+)$/)?.[1] || 0))) + 1).padStart(3, '0')}`

  for (const s of SITUS_BARU) {
    const nama = `HF Radar Array AOI ${s.aoi} ${s.aoiName} - ${s.site}`
    const ada = arrays().find(asset => (asset.siteName || '').toLowerCase() === s.site.toLowerCase() || asset.name === nama)
    if (ada) continue
    const code = nextCode()
    const id = `aloptama-${code.toLowerCase()}`
    const sensors = normalizeSensors(sensorsFromLegacyQuantities(['SURFACE_CURRENT_SPEED', 'SURFACE_CURRENT_DIRECTION', 'WAVE_HEIGHT'], id), [], id)
    const wilayahValid = adaWilayah(data, s.province, s.regency)
    data.assets.push({
      id,
      code,
      inventoryNumber: '-',
      serialNumber: '-',
      name: nama,
      siteName: s.site,
      stationCluster: `HF Radar Array AOI ${s.aoi} ${s.aoiName}`,
      category: 'HF_RADAR_ARRAY',
      assetType: 'HF Radar Array',
      vendor: BELUM,
      model: 'HF Radar',
      status: 'ACTIVE',
      condition: 'GOOD',
      province: wilayahValid ? s.province : BELUM,
      regency: wilayahValid ? s.regency : BELUM,
      latitude: s.lat,
      longitude: s.lon,
      sensors,
      measuredQuantities: sensorQuantities(sensors),
      operatingEnvironment: 'COASTAL',
      stationType: 'landFixed',
      programmeAffiliation: 'Jaringan Observasi Meteorologi Maritim BMKG',
      samplingStrategy: 'continuous',
      referenceTime: 'UTC',
      contacts: [],
      applicationAreas: [],
      sourceSystem: 'Koordinat dari sistem WERA dan Google Earth (pengguna, 19 Nov 2026)',
      description: 'Site HF Radar Array; UPT, pabrikan, dan kelengkapan lain belum tersedia.',
      createdAt: now,
      updatedAt: now
    } as Asset)
    dibuat.push(`${code} ${nama}`)
  }

  for (const asset of arrays()) {
    const baru = SITUS_BARU.find(x => x.site.toLowerCase() === (asset.siteName || '').toLowerCase())
    const wilayah = WILAYAH[asset.siteName || ''] || (baru ? [baru.province, baru.regency] as [string, string] : undefined)
    if (!wilayah || (asset.regency && asset.regency !== BELUM)) continue
    const [province, regency] = wilayah
    if (!adaWilayah(data, province, regency)) continue
    asset.province = province
    asset.regency = regency
    asset.updatedAt = now
    wilayahDiisi.push(`${asset.code} ${asset.siteName}: ${regency}, ${province}`)
  }
  return { dibuat, wilayahDiisi }
}
