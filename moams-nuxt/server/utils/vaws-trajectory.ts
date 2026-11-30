import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { BACKDATE_MAX_DAYS } from '../../shared/monitoring-window'
import { databasePool, databaseUrl } from './store'

/**
 * Penyimpanan riwayat posisi (trajectory) VAWS.
 *
 * Disimpan terpisah dari dokumen utama MOAMS: satu bulan data berisi puluhan
 * ribu titik, dan dokumen utama ditulis ulang setiap kali ada perubahan aset.
 * - Dengan DATABASE_URL: tabel PostgreSQL `vaws_positions`.
 * - Tanpa database (lokal): satu berkas JSON per hari UTC, sehingga
 *   sinkronisasi hanya menulis ulang berkas hari yang berubah.
 */

export interface TrajectoryPoint {
  imei: string
  messageDate: string
  lat: number
  lon: number
  // Kecepatan dan haluan kapal apa adanya dari sumber (sog10, cog10).
  sog: number | null
  cog: number | null
  // Angin sejati (wind_force m/s, wind_direction derajat) dan cuaca di kapal.
  windSpeed: number | null
  windDirection: number | null
  airTemperature: number | null
  seaTemperature: number | null
  pressure: number | null
  humidity: number | null
  bmkgId: string | null
}

export interface TrajectorySyncState {
  lastMessageDate: string | null
  lastRunAt: string | null
  lastSuccessAt: string | null
  /** Asal putaran terakhir: 'start', 'jadwal', atau 'manual'. */
  lastTrigger: string | null
  lastError: string | null
  lastFetched: number
  lastInserted: number
  lastPruned: number
  lastDurationMs: number
}

export interface TrajectoryStats {
  backend: 'postgresql' | 'file'
  points: number
  vessels: number
  oldest: string | null
  newest: string | null
}

const EMPTY_STATE: TrajectorySyncState = {
  lastMessageDate: null,
  lastRunAt: null,
  lastSuccessAt: null,
  lastTrigger: null,
  lastError: null,
  lastFetched: 0,
  lastInserted: 0,
  lastPruned: 0,
  lastDurationMs: 0
}

export function trajectoryRetentionDays() {
  const days = Number(useRuntimeConfig().vawsTrajectoryRetentionDays)
  // Cadangan mengikuti batas backdate monitoring (30 hari), bukan angka lain,
  // supaya masa simpan tidak pernah menjanjikan lebih dari yang bisa diakses.
  return Number.isFinite(days) && days >= 1 ? Math.round(days) : BACKDATE_MAX_DAYS
}

export function trajectoryBackend(): 'postgresql' | 'file' {
  return databaseUrl() ? 'postgresql' : 'file'
}

// ---------------------------------------------------------------- PostgreSQL

let schemaReady: Promise<void> | undefined

function ensureSchema() {
  if (!schemaReady) {
    schemaReady = databasePool().query(`
      CREATE TABLE IF NOT EXISTS vaws_positions (
        imei TEXT NOT NULL,
        message_date TIMESTAMPTZ NOT NULL,
        lat DOUBLE PRECISION NOT NULL,
        lon DOUBLE PRECISION NOT NULL,
        sog REAL,
        cog REAL,
        wind_speed REAL,
        wind_direction REAL,
        air_temperature REAL,
        sea_temperature REAL,
        pressure REAL,
        humidity REAL,
        bmkg_id TEXT,
        PRIMARY KEY (imei, message_date)
      );
      CREATE INDEX IF NOT EXISTS vaws_positions_message_date_idx ON vaws_positions (message_date);
      CREATE TABLE IF NOT EXISTS vaws_sync_state (
        id SMALLINT PRIMARY KEY CHECK (id = 1),
        state JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `).then(() => undefined).catch((error) => {
      schemaReady = undefined
      throw error
    })
  }
  return schemaReady
}

const COLUMNS = ['imei', 'message_date', 'lat', 'lon', 'sog', 'cog', 'wind_speed', 'wind_direction',
  'air_temperature', 'sea_temperature', 'pressure', 'humidity', 'bmkg_id'] as const

function rowToPoint(row: any): TrajectoryPoint {
  const num = (value: any) => value === null || value === undefined ? null : Number(value)
  return {
    imei: row.imei,
    messageDate: new Date(row.message_date).toISOString(),
    lat: Number(row.lat),
    lon: Number(row.lon),
    sog: num(row.sog),
    cog: num(row.cog),
    windSpeed: num(row.wind_speed),
    windDirection: num(row.wind_direction),
    airTemperature: num(row.air_temperature),
    seaTemperature: num(row.sea_temperature),
    pressure: num(row.pressure),
    humidity: num(row.humidity),
    bmkgId: row.bmkg_id ?? null
  }
}

async function pgUpsert(points: TrajectoryPoint[]) {
  await ensureSchema()
  let inserted = 0
  // 13 kolom x 500 baris = 6.500 parameter, jauh di bawah batas PostgreSQL.
  for (let start = 0; start < points.length; start += 500) {
    const chunk = points.slice(start, start + 500)
    const params: any[] = []
    const tuples = chunk.map((point) => {
      const values = [point.imei, point.messageDate, point.lat, point.lon, point.sog, point.cog, point.windSpeed,
        point.windDirection, point.airTemperature, point.seaTemperature, point.pressure, point.humidity, point.bmkgId]
      const placeholders = values.map((value) => {
        params.push(value)
        return `$${params.length}`
      })
      return `(${placeholders.join(', ')})`
    })
    const updates = COLUMNS.filter(column => column !== 'imei' && column !== 'message_date')
      .map(column => `${column} = EXCLUDED.${column}`).join(', ')
    const result = await databasePool().query(
      `INSERT INTO vaws_positions (${COLUMNS.join(', ')}) VALUES ${tuples.join(', ')}
       ON CONFLICT (imei, message_date) DO UPDATE SET ${updates}
       RETURNING (xmax = 0) AS inserted`,
      params
    )
    inserted += result.rows.filter((row: any) => row.inserted).length
  }
  return inserted
}

async function pgQuery(from: Date, to: Date, imei?: string) {
  await ensureSchema()
  const params: any[] = [from.toISOString(), to.toISOString()]
  let filter = ''
  if (imei) {
    params.push(imei)
    filter = 'AND imei = $3'
  }
  const result = await databasePool().query(
    `SELECT * FROM vaws_positions WHERE message_date BETWEEN $1 AND $2 ${filter} ORDER BY imei, message_date`,
    params
  )
  return result.rows.map(rowToPoint)
}

// Titik terakhir per kapal; memakai urutan primary key (imei, message_date).
async function pgLatest(notAfter: Date) {
  await ensureSchema()
  const result = await databasePool().query(
    `SELECT DISTINCT ON (imei) * FROM vaws_positions
     WHERE message_date <= $1 AND NOT (lat = 0 AND lon = 0)
     ORDER BY imei, message_date DESC`,
    [notAfter.toISOString()]
  )
  return result.rows.map(rowToPoint)
}

async function pgPrune(before: Date) {
  await ensureSchema()
  const result = await databasePool().query('DELETE FROM vaws_positions WHERE message_date < $1', [before.toISOString()])
  return result.rowCount || 0
}

async function pgStats(): Promise<TrajectoryStats> {
  await ensureSchema()
  const result = await databasePool().query(
    'SELECT COUNT(*)::int AS points, COUNT(DISTINCT imei)::int AS vessels, MIN(message_date) AS oldest, MAX(message_date) AS newest FROM vaws_positions'
  )
  const row = result.rows[0] || {}
  return {
    backend: 'postgresql',
    points: row.points || 0,
    vessels: row.vessels || 0,
    oldest: row.oldest ? new Date(row.oldest).toISOString() : null,
    newest: row.newest ? new Date(row.newest).toISOString() : null
  }
}

async function pgReadState(): Promise<TrajectorySyncState> {
  await ensureSchema()
  const result = await databasePool().query('SELECT state FROM vaws_sync_state WHERE id = 1')
  return { ...EMPTY_STATE, ...(result.rows[0]?.state || {}) }
}

async function pgWriteState(state: TrajectorySyncState) {
  await ensureSchema()
  await databasePool().query(
    `INSERT INTO vaws_sync_state (id, state, updated_at) VALUES (1, $1::jsonb, NOW())
     ON CONFLICT (id) DO UPDATE SET state = EXCLUDED.state, updated_at = NOW()`,
    [JSON.stringify(state)]
  )
}

// ---------------------------------------------------------------- Berkas harian

function fileDirectory() {
  return resolve(process.cwd(), String(useRuntimeConfig().vawsTrajectoryDir || './server/data/vaws-trajectory'))
}

const dayOf = (iso: string) => iso.slice(0, 10)
const pointKey = (point: TrajectoryPoint) => `${point.imei}|${point.messageDate}`

// Semua penulisan berkas diantrikan agar dua sinkronisasi tidak saling menimpa.
let fileQueue: Promise<unknown> = Promise.resolve()
function enqueue<T>(work: () => Promise<T>): Promise<T> {
  const next = fileQueue.then(work, work)
  fileQueue = next.catch(() => undefined)
  return next
}

async function readDay(day: string): Promise<TrajectoryPoint[]> {
  try {
    return JSON.parse(await readFile(join(fileDirectory(), `${day}.json`), 'utf-8'))
  } catch {
    return []
  }
}

async function listDays() {
  try {
    return (await readdir(fileDirectory()))
      .filter(name => /^\d{4}-\d{2}-\d{2}\.json$/.test(name))
      .map(name => name.slice(0, 10))
      .sort()
  } catch {
    return []
  }
}

function fileUpsert(points: TrajectoryPoint[]) {
  return enqueue(async () => {
    await mkdir(fileDirectory(), { recursive: true })
    const byDay = new Map<string, TrajectoryPoint[]>()
    for (const point of points) {
      const list = byDay.get(dayOf(point.messageDate))
      if (list) list.push(point)
      else byDay.set(dayOf(point.messageDate), [point])
    }
    let inserted = 0
    for (const [day, incoming] of byDay) {
      const merged = new Map((await readDay(day)).map(point => [pointKey(point), point]))
      for (const point of incoming) {
        if (!merged.has(pointKey(point))) inserted += 1
        merged.set(pointKey(point), point)
      }
      const sorted = [...merged.values()].sort((a, b) =>
        a.imei === b.imei ? a.messageDate.localeCompare(b.messageDate) : a.imei.localeCompare(b.imei))
      await writeFile(join(fileDirectory(), `${day}.json`), JSON.stringify(sorted), 'utf-8')
    }
    return inserted
  })
}

async function fileQuery(from: Date, to: Date, imei?: string) {
  const fromIso = from.toISOString()
  const toIso = to.toISOString()
  const days = (await listDays()).filter(day => day >= dayOf(fromIso) && day <= dayOf(toIso))
  const points: TrajectoryPoint[] = []
  for (const day of days) {
    for (const point of await readDay(day)) {
      if (point.messageDate < fromIso || point.messageDate > toIso) continue
      if (imei && point.imei !== imei) continue
      points.push(point)
    }
  }
  return points.sort((a, b) => a.imei === b.imei ? a.messageDate.localeCompare(b.messageDate) : a.imei.localeCompare(b.imei))
}

// Berkas dibaca dari hari terbaru ke belakang; titik pertama per kapal adalah yang terakhir.
async function fileLatest(notAfter: Date) {
  const limitIso = notAfter.toISOString()
  const latest = new Map<string, TrajectoryPoint>()
  for (const day of (await listDays()).reverse()) {
    if (day > dayOf(limitIso)) continue
    for (const point of await readDay(day)) {
      if (point.messageDate > limitIso || (point.lat === 0 && point.lon === 0)) continue
      const known = latest.get(point.imei)
      if (!known || known.messageDate < point.messageDate) latest.set(point.imei, point)
    }
  }
  return [...latest.values()]
}

function filePrune(before: Date) {
  return enqueue(async () => {
    const cutoffIso = before.toISOString()
    let pruned = 0
    for (const day of await listDays()) {
      if (day > dayOf(cutoffIso)) continue
      const points = await readDay(day)
      const kept = points.filter(point => point.messageDate >= cutoffIso)
      pruned += points.length - kept.length
      const path = join(fileDirectory(), `${day}.json`)
      if (!kept.length) await rm(path, { force: true })
      else if (kept.length !== points.length) await writeFile(path, JSON.stringify(kept), 'utf-8')
    }
    return pruned
  })
}

async function fileStats(): Promise<TrajectoryStats> {
  const days = await listDays()
  let points = 0
  const vessels = new Set<string>()
  let oldest: string | null = null
  let newest: string | null = null
  for (const day of days) {
    for (const point of await readDay(day)) {
      points += 1
      vessels.add(point.imei)
      if (!oldest || point.messageDate < oldest) oldest = point.messageDate
      if (!newest || point.messageDate > newest) newest = point.messageDate
    }
  }
  return { backend: 'file', points, vessels: vessels.size, oldest, newest }
}

async function fileReadState(): Promise<TrajectorySyncState> {
  try {
    return { ...EMPTY_STATE, ...JSON.parse(await readFile(join(fileDirectory(), '_state.json'), 'utf-8')) }
  } catch {
    return { ...EMPTY_STATE }
  }
}

function fileWriteState(state: TrajectorySyncState) {
  return enqueue(async () => {
    await mkdir(fileDirectory(), { recursive: true })
    await writeFile(join(fileDirectory(), '_state.json'), JSON.stringify(state, null, 2), 'utf-8')
  })
}

// ---------------------------------------------------------------- API publik

export function upsertTrajectoryPoints(points: TrajectoryPoint[]) {
  if (!points.length) return Promise.resolve(0)
  return trajectoryBackend() === 'postgresql' ? pgUpsert(points) : fileUpsert(points)
}

export function queryTrajectoryPoints(from: Date, to: Date, imei?: string) {
  return trajectoryBackend() === 'postgresql' ? pgQuery(from, to, imei) : fileQuery(from, to, imei)
}

/** Posisi terakhir setiap kapal yang masih ada di riwayat (tidak melewati `notAfter`). */
export function latestTrajectoryPoints(notAfter = new Date(Date.now() + 10 * 60 * 1000)) {
  return trajectoryBackend() === 'postgresql' ? pgLatest(notAfter) : fileLatest(notAfter)
}

export function pruneTrajectoryPoints(before: Date) {
  return trajectoryBackend() === 'postgresql' ? pgPrune(before) : filePrune(before)
}

export function trajectoryStats() {
  return trajectoryBackend() === 'postgresql' ? pgStats() : fileStats()
}

export function readTrajectorySyncState() {
  return trajectoryBackend() === 'postgresql' ? pgReadState() : fileReadState()
}

export function writeTrajectorySyncState(state: TrajectorySyncState) {
  return trajectoryBackend() === 'postgresql' ? pgWriteState(state) : fileWriteState(state)
}
