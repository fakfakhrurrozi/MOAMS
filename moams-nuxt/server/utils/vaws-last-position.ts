import { createSideStore } from './side-store'
import { readData } from './store'
import type { Asset, LastKnownPosition, MonitoringStation } from './types'
import { vawsAssetFinder } from './vaws-assets'
import { latestTrajectoryPoints, type TrajectoryPoint } from './vaws-trajectory'

/**
 * Posisi VAWS di peta dashboard.
 *
 * Kapal yang berhenti mengirim data (NOT OK) sering tidak lagi punya posisi di
 * laporan monitoring, sehingga dulu hilang dari peta. Sekarang posisi diambil
 * dari sumber terbaru di antara:
 * - posisi stasiun pada laporan monitoring;
 * - titik terakhir riwayat trajectory VAWS (disimpan 30 hari);
 * - posisi terakhir yang tersimpan, diperbarui setiap sinkronisasi trajectory
 *   sehingga tetap ada walau kapal mati lebih dari 30 hari. Disimpan di
 *   penyimpanan terpisah `vaws-posisi` (bukan data utama), karena proses latar
 *   yang menulis ulang data utama dapat menimpa perubahan pengguna. Field lama
 *   `asset.lastKnownPosition` masih dibaca sebagai cadangan.
 */

const positionStore = createSideStore<{ positions: Record<string, LastKnownPosition> }>('vaws-posisi', () => ({ positions: {} }))

const CACHE_MS = 5 * 60 * 1000
const STORE_EVERY_MS = 6 * 3600 * 1000
let cache: { at: number; points: TrajectoryPoint[] } | null = null

const toTime = (value?: string | null) => {
  if (!value) return Number.NaN
  return Date.parse(String(value).replace(' ', 'T'))
}

async function cachedLatestPoints() {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.points
  try {
    cache = { at: Date.now(), points: await latestTrajectoryPoints() }
  } catch (error: any) {
    console.error('[vaws-posisi] riwayat trajectory tidak terbaca:', error?.message || error)
    cache = { at: Date.now(), points: cache?.points || [] }
  }
  return cache.points
}

function positionsByAsset(assets: Asset[], points: TrajectoryPoint[]) {
  const find = vawsAssetFinder(assets)
  const result = new Map<string, LastKnownPosition>()
  for (const point of points) {
    const { asset } = find(point.imei, point.bmkgId)
    if (!asset) continue
    const known = result.get(asset.id)
    if (known && toTime(known.at) >= toTime(point.messageDate)) continue
    result.set(asset.id, { latitude: point.lat, longitude: point.lon, at: point.messageDate, source: 'trajectory' })
  }
  return result
}

/** Posisi terakhir VAWS dari riwayat trajectory, per id aset (cache 5 menit). */
export async function vawsTrajectoryPositions(assets: Asset[]) {
  await positionStore.read()
  return positionsByAsset(assets, await cachedLatestPoints())
}

/** Pilih posisi terbaru untuk satu aset VAWS; null bila tidak ada sama sekali. */
export function newestVawsPosition(asset: Asset, station: MonitoringStation | undefined, fromTrajectory?: LastKnownPosition) {
  const candidates: LastKnownPosition[] = []
  if (station?.latitude != null && station.longitude != null && !(station.latitude === 0 && station.longitude === 0)) {
    candidates.push({ latitude: station.latitude, longitude: station.longitude, at: station.positionTimestamp || station.lastUpdate || '', source: 'monitoring' })
  }
  if (fromTrajectory) candidates.push(fromTrajectory)
  const stored = positionStore.peek()?.positions[asset.id]
  if (stored) candidates.push(stored)
  if (asset.lastKnownPosition) candidates.push(asset.lastKnownPosition)
  if (!candidates.length) return null
  return candidates.reduce((best, item) => {
    const a = toTime(best.at)
    const b = toTime(item.at)
    return (Number.isNaN(a) && !Number.isNaN(b)) || b > a ? item : best
  })
}

/**
 * Dipanggil setelah sinkronisasi trajectory: simpan posisi terakhir tiap VAWS
 * ke penyimpanan `vaws-posisi`, hanya bila ada posisi yang lebih baru 6 jam.
 */
export async function rememberVawsLastPositions() {
  cache = null
  const points = await cachedLatestPoints()
  if (!points.length) return 0
  const data = await readData()
  const latest = positionsByAsset(data.assets, points)
  const current = await positionStore.read()
  const berubah = [...latest].filter(([assetId, position]) => {
    const known = current.positions[assetId] || data.assets.find(asset => asset.id === assetId)?.lastKnownPosition
    // Cadangan ini hanya dipakai bila riwayat 30 hari sudah habis, jadi cukup
    // diperbarui tiap 6 jam; peta tetap memakai titik terbaru dari trajectory.
    return !known || toTime(position.at) - toTime(known.at) >= STORE_EVERY_MS
  })
  if (berubah.length) await positionStore.update((state) => { for (const [assetId, position] of berubah) state.positions[assetId] = position })
  return berubah.length
}
