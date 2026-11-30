import { defaultStationType } from '~~/shared/wigos-metadata'
import sumber from '../daftar-aloptama.json'
import type { Asset, MoamsData } from '../types'

/**
 * Mengisi nilai awal metadata WIGOS (WMO-No. 1192) yang dapat dipastikan dari
 * kategori aset atau dari ringkasan "Daftar Aloptama (1).xlsx":
 *   3-04 jenis stasiun, 3-10 klaster, 2-02 afiliasi jaringan, 6-03 strategi
 *   sampling, 6-08 jadwal observasi, 7-07 format data, 7-10 acuan waktu,
 *   7-04 interval pelaporan spasial (VAWS), 8-04 sistem flag kualitas (AWS
 *   Maritim, sesuai flag QC API monitoring).
 * Elemen yang perlu keputusan instansi (kebijakan data 9-02, pertukaran
 * internasional 7-14, WIGOS ID aset lain) sengaja dibiarkan kosong.
 * Hanya mengisi field kosong.
 */
export const WIGOS_AWAL_MIGRATION = 'wigos-awal-2026-10'

const PROGRAMME = 'Jaringan Observasi Meteorologi Maritim BMKG'

/** Baris ringkasan jaringan pada lembar "Daftar Aloptama" per kategori aset. */
const NETWORK_BY_CATEGORY: Record<string, string> = {
  MAWS: 'Marine Automatic Weather Station',
  VAWS: 'Vessel Automatic Weather Station',
  HF_RADAR_MONOPOLES: 'High-Frequency Radar',
  RADAR_MARITIM: 'X-Band Radar'
}

function cluster(asset: Asset) {
  if (asset.category === 'MAWS') return 'MMS-1 MAWS'
  if (asset.category === 'VAWS') return 'MMS-1 VAWS'
  const aoi = asset.name.match(/AOI\s*\d+\s+[^-]+?(?=\s*-|$)/i)?.[0]
  if (asset.category === 'HF_RADAR_ARRAY' && aoi) return `HF Radar Array ${aoi.trim()}`
  if (asset.category === 'HF_RADAR_MONOPOLES' && asset.siteName) return `HF Radar ${asset.siteName.replace(/\s*\d+$/, '')}`
  return ''
}

function formatData(value: string) {
  return value.replace(/\bCSV \(Comma Separated Value\)/i, 'CSV').replace(/\s+/g, ' ').trim()
}

export function applyWigosAwal(data: MoamsData) {
  let filled = 0
  const fill = <K extends keyof Asset>(asset: Asset, field: K, value: Asset[K] | '' | undefined) => {
    if (value === undefined || value === '' || value === null) return
    const current = asset[field]
    if (current !== undefined && current !== null && current !== '' && !(Array.isArray(current) && !current.length)) return
    asset[field] = value as Asset[K]
    filled += 1
  }
  const networks = sumber.networks as Array<{ instrument: string; dataFormat: string; dataInterval: string }>

  for (const asset of data.assets) {
    fill(asset, 'stationType', defaultStationType(asset.category))
    fill(asset, 'stationCluster', cluster(asset))
    fill(asset, 'programmeAffiliation', PROGRAMME)
    fill(asset, 'samplingStrategy', 'continuous')
    fill(asset, 'referenceTime', 'UTC')

    const awalan = NETWORK_BY_CATEGORY[asset.category]
    const network = awalan ? networks.find(item => item.instrument.startsWith(awalan)) : undefined
    if (network) {
      fill(asset, 'dataFormat', formatData(network.dataFormat))
      const interval = network.dataInterval.replace(/\s*\(.*\)\s*/, '').toLowerCase()
      if (interval) fill(asset, 'observationSchedule', `Kontinu 24 jam; interval data ${interval}`)
    }
    if (asset.category === 'VAWS') {
      fill(asset, 'spatialReportingInterval', 'Satu posisi kapal setiap laporan (per jam), mengikuti lintasan kapal')
    }
    if (asset.category === 'AWS_MARITIM') {
      fill(asset, 'qualityFlaggingSystem', 'Flag QC API Monitoring BMKG: 1 OK, 2 OK?, 3 Ragu, 4 Bad, 0/9 tanpa data')
    }
  }
  return { fieldsFilled: filled }
}
