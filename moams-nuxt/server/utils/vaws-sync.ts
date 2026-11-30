import { esSearchVaws } from './es-performance'
import { rememberVawsLastPositions } from './vaws-last-position'
import {
  pruneTrajectoryPoints,
  readTrajectorySyncState,
  trajectoryRetentionDays,
  upsertTrajectoryPoints,
  writeTrajectorySyncState,
  type TrajectoryPoint
} from './vaws-trajectory'

const PAGE_SIZE = 1000
// Laporan kapal bisa masuk ke Elasticsearch terlambat, jadi setiap sinkronisasi
// mengulang beberapa jam terakhir. Penyimpanan bersifat upsert, sehingga aman.
const OVERLAP_MS = 3 * 3600 * 1000
// Titik bertanggal jauh di masa depan (jam perangkat salah) tidak boleh
// menggeser penanda sinkronisasi, agar data sungguhan tidak terlewat.
const FUTURE_TOLERANCE_MS = 10 * 60 * 1000

const SOURCE_FIELDS = [
  'imei', 'lat', 'lon', 'MESSAGEDATE', 'sog10', 'cog10', 'wind_force', 'wind_direction',
  'temperature', 'sea_temperature', 'pressure', 'relative_humidity_alti', 'bmkg_id'
]

function firstValue(fields: Record<string, any> | undefined, key: string) {
  const value = fields?.[key]
  return Array.isArray(value) ? value[0] : value
}

function numeric(fields: Record<string, any> | undefined, key: string) {
  const raw = firstValue(fields, key)
  if (raw === null || raw === undefined || raw === '') return null
  if (typeof raw === 'string' && ['none', 'null', 'nan', 'n/a'].includes(raw.trim().toLowerCase())) return null
  const value = Number(raw)
  return Number.isFinite(value) ? value : null
}

const round = (value: number | null, digits: number) =>
  value === null ? null : Math.round(value * 10 ** digits) / 10 ** digits

export function hitToTrajectoryPoint(hit: any): TrajectoryPoint | null {
  const fields = hit?.fields || {}
  const imei = String(firstValue(fields, 'imei') ?? '').trim()
  const lat = numeric(fields, 'lat')
  const lon = numeric(fields, 'lon')
  const time = Date.parse(String(firstValue(fields, 'MESSAGEDATE') ?? ''))
  if (!imei || lat === null || lon === null || !Number.isFinite(time)) return null
  // Koordinat 0,0 dan di luar rentang berarti GPS belum terkunci.
  if ((lat === 0 && lon === 0) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null

  const kelvin = (key: string) => {
    const value = numeric(fields, key)
    return value === null ? null : round(value - 273.15, 2)
  }
  const pascal = numeric(fields, 'pressure')
  return {
    imei,
    messageDate: new Date(time).toISOString(),
    lat,
    lon,
    sog: numeric(fields, 'sog10'),
    cog: numeric(fields, 'cog10'),
    windSpeed: round(numeric(fields, 'wind_force'), 2),
    windDirection: round(numeric(fields, 'wind_direction'), 1),
    airTemperature: kelvin('temperature'),
    seaTemperature: kelvin('sea_temperature'),
    pressure: pascal === null ? null : round(pascal / 100, 2),
    humidity: round(numeric(fields, 'relative_humidity_alti'), 1),
    bmkgId: firstValue(fields, 'bmkg_id') ? String(firstValue(fields, 'bmkg_id')) : null
  }
}

/**
 * Mengambil titik trajectory langsung dari Elasticsearch, halaman demi halaman.
 * `onPage` dipanggil per halaman supaya sinkronisasi besar tidak menumpuk
 * seluruh data di memori.
 */
export async function fetchTrajectoryFromElasticsearch(options: {
  from: Date
  to: Date
  imei?: string
  onPage?: (points: TrajectoryPoint[]) => Promise<void>
  maxDocuments?: number
}) {
  const collected: TrajectoryPoint[] = []
  let fetched = 0
  let searchAfter: any[] | undefined
  const filters: any[] = [{ range: { MESSAGEDATE: { gte: options.from.toISOString(), lte: options.to.toISOString() } } }]
  if (options.imei) filters.push({ term: { imei: options.imei } })

  while (fetched < (options.maxDocuments ?? Number.POSITIVE_INFINITY)) {
    const query: Record<string, any> = {
      size: PAGE_SIZE,
      sort: [{ MESSAGEDATE: { order: 'asc' } }, { _doc: { order: 'asc' } }],
      fields: SOURCE_FIELDS,
      _source: false,
      query: { bool: { filter: filters } }
    }
    if (searchAfter) query.search_after = searchAfter
    const result = await esSearchVaws(query)
    const hits = result?.hits?.hits || []
    fetched += hits.length
    const points = hits.map(hitToTrajectoryPoint).filter(Boolean) as TrajectoryPoint[]
    if (options.onPage) await options.onPage(points)
    else collected.push(...points)
    if (hits.length < PAGE_SIZE) break
    searchAfter = hits[hits.length - 1].sort
  }
  return { fetched, points: collected }
}

/**
 * Asal sebuah putaran sinkronisasi. Dicatat pada status dan log supaya setiap
 * putaran dapat dijelaskan asalnya, termasuk bila muncul di luar jadwal.
 */
export type TrajectorySyncTrigger = 'start' | 'jadwal' | 'manual' | 'lainnya'

export interface TrajectorySyncResult {
  ok: boolean
  trigger: TrajectorySyncTrigger
  mode: 'backfill' | 'incremental'
  from: string
  to: string
  fetched: number
  inserted: number
  pruned: number
  durationMs: number
  lastMessageDate: string | null
  error?: string
}

let running: Promise<TrajectorySyncResult> | null = null

/** Sinkronisasi trajectory; pemanggilan yang tumpang tindih berbagi satu proses. */
export function syncVawsTrajectory(options: { full?: boolean; trigger?: TrajectorySyncTrigger } = {}) {
  if (!running) {
    running = runSync(options).finally(() => {
      running = null
    })
  }
  return running
}

export function trajectorySyncRunning() {
  return running !== null
}

async function runSync({ full = false, trigger = 'lainnya' }: { full?: boolean; trigger?: TrajectorySyncTrigger }): Promise<TrajectorySyncResult> {
  const startedAt = Date.now()
  const now = new Date(startedAt)
  const retentionStart = new Date(startedAt - trajectoryRetentionDays() * 86400 * 1000)
  const state = await readTrajectorySyncState()

  const lastKnown = state.lastMessageDate ? Date.parse(state.lastMessageDate) : Number.NaN
  const incremental = !full && Number.isFinite(lastKnown) && lastKnown > retentionStart.getTime()
  const from = incremental ? new Date(Math.max(retentionStart.getTime(), lastKnown - OVERLAP_MS)) : retentionStart

  let inserted = 0
  let newest = Number.isFinite(lastKnown) ? lastKnown : 0
  const futureLimit = startedAt + FUTURE_TOLERANCE_MS

  try {
    const { fetched } = await fetchTrajectoryFromElasticsearch({
      from,
      to: now,
      onPage: async (points) => {
        inserted += await upsertTrajectoryPoints(points)
        for (const point of points) {
          const time = Date.parse(point.messageDate)
          if (time <= futureLimit && time > newest) newest = time
        }
      }
    })
    const pruned = await pruneTrajectoryPoints(retentionStart)
    const result: TrajectorySyncResult = {
      ok: true,
      trigger,
      mode: incremental ? 'incremental' : 'backfill',
      from: from.toISOString(),
      to: now.toISOString(),
      fetched,
      inserted,
      pruned,
      durationMs: Date.now() - startedAt,
      lastMessageDate: newest ? new Date(newest).toISOString() : null
    }
    await writeTrajectorySyncState({
      lastMessageDate: result.lastMessageDate,
      lastRunAt: now.toISOString(),
      lastSuccessAt: now.toISOString(),
      lastTrigger: trigger,
      lastError: null,
      lastFetched: fetched,
      lastInserted: inserted,
      lastPruned: pruned,
      lastDurationMs: result.durationMs
    })
    // Posisi terakhir tiap kapal disalin ke asetnya, supaya kapal yang mati
    // lebih lama dari masa simpan trajectory tetap punya posisi di dashboard.
    await rememberVawsLastPositions().catch((error) => {
      console.error('[vaws-posisi] posisi terakhir gagal disimpan:', error?.message || error)
    })
    return result
  } catch (error: any) {
    const message = String(error?.message || error)
    // Penanda sinkronisasi sengaja tidak dimajukan: proses berikutnya mengulang
    // dari titik yang sama, dan upsert membuat pengulangan itu aman.
    await writeTrajectorySyncState({ ...state, lastRunAt: now.toISOString(), lastTrigger: trigger, lastError: message, lastDurationMs: Date.now() - startedAt })
      .catch(() => undefined)
    return {
      ok: false,
      trigger,
      mode: incremental ? 'incremental' : 'backfill',
      from: from.toISOString(),
      to: now.toISOString(),
      fetched: 0,
      inserted,
      pruned: 0,
      durationMs: Date.now() - startedAt,
      lastMessageDate: state.lastMessageDate,
      error: message
    }
  }
}
