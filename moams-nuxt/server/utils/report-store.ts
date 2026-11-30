import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { databasePool, databaseUrl } from './store'

/**
 * Penyimpanan laporan monitoring per jam dan harian dari API monitoring
 * (X-Band, AWS Maritim). API hanya memberikan laporan jam terakhir dan hari
 * kemarin tanpa parameter tanggal, jadi riwayat 30 hari terbentuk dari
 * menyimpan setiap laporan yang diterima.
 *
 * - Dengan DATABASE_URL: satu tabel PostgreSQL per sumber.
 * - Tanpa database (lokal): satu berkas per hari UTC untuk laporan per jam,
 *   sehingga sinkronisasi tiap 10 menit hanya menulis ulang berkas hari itu,
 *   bukan seluruh riwayat 30 hari.
 */

export type ReportPeriod = 'hour' | 'day'

export interface StoredReport {
  period: ReportPeriod
  site: string
  /** Awal periode (ISO UTC). */
  start: string
}

export interface ReportSyncState {
  lastRunAt: string | null
  lastSuccessAt: string | null
  lastTrigger: string | null
  lastError: string | null
  lastHourStart: string | null
  lastDailyDate: string | null
  lastDurationMs: number
}

const EMPTY_STATE: ReportSyncState = {
  lastRunAt: null,
  lastSuccessAt: null,
  lastTrigger: null,
  lastError: null,
  lastHourStart: null,
  lastDailyDate: null,
  lastDurationMs: 0
}

interface StoreOptions {
  /** Nama tabel PostgreSQL untuk laporan; tabel status memakai akhiran `_sync_state`. */
  table: string
  /** Kunci runtimeConfig yang berisi direktori penyimpanan berkas. */
  dirConfigKey: string
  defaultDir: string
  /** Berkas lama (satu JSON berisi semua laporan) yang dipindah ke susunan per hari. */
  legacyFile?: string
}

const key = (report: StoredReport) => `${report.period}|${report.site}|${report.start}`

export function createReportStore<T extends StoredReport>(options: StoreOptions) {
  const stateTable = `${options.table.replace(/_reports$/, '')}_sync_state`
  const backend = (): 'postgresql' | 'file' => (databaseUrl() ? 'postgresql' : 'file')

  // ------------------------------------------------------------ PostgreSQL
  let schemaReady: Promise<void> | undefined
  function ensureSchema() {
    if (!schemaReady) {
      schemaReady = databasePool().query(`
        CREATE TABLE IF NOT EXISTS ${options.table} (
          period TEXT NOT NULL,
          site TEXT NOT NULL,
          period_start TIMESTAMPTZ NOT NULL,
          record JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (period, site, period_start)
        );
        CREATE INDEX IF NOT EXISTS ${options.table}_start_idx ON ${options.table} (period, period_start);
        CREATE TABLE IF NOT EXISTS ${stateTable} (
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

  async function pgUpsert(reports: T[]) {
    if (!reports.length) return 0
    await ensureSchema()
    let inserted = 0
    // 4 parameter x 500 baris, jauh di bawah batas parameter PostgreSQL.
    for (let offset = 0; offset < reports.length; offset += 500) {
      const params: any[] = []
      const tuples = reports.slice(offset, offset + 500).map((report) => {
        params.push(report.period, report.site, report.start, JSON.stringify(report))
        const n = params.length
        return `($${n - 3}, $${n - 2}, $${n - 1}, $${n}::jsonb, NOW())`
      })
      const result = await databasePool().query(
        `INSERT INTO ${options.table} (period, site, period_start, record, updated_at) VALUES ${tuples.join(', ')}
         ON CONFLICT (period, site, period_start) DO UPDATE SET record = EXCLUDED.record, updated_at = NOW()
         RETURNING (xmax = 0) AS inserted`,
        params
      )
      inserted += result.rows.filter((row: any) => row.inserted).length
    }
    return inserted
  }

  // ------------------------------------------------------------ Berkas
  const dir = () => resolve(process.cwd(), String((useRuntimeConfig() as any)[options.dirConfigKey] || options.defaultDir))
  const hourFile = (date: string) => join(dir(), `jam-${date}.json`)
  const dayFile = () => join(dir(), 'harian.json')
  const stateFile = () => join(dir(), 'status.json')

  async function readJson<V>(path: string, fallback: V): Promise<V> {
    try {
      return JSON.parse(await readFile(path, 'utf-8')) as V
    } catch {
      return fallback
    }
  }

  // Ditulis ke berkas sementara lalu diganti namanya, supaya pembacaan yang
  // bersamaan tidak pernah menemukan berkas setengah tertulis.
  async function writeJson(path: string, value: unknown) {
    await mkdir(dir(), { recursive: true })
    const temporary = `${path}.tmp`
    await writeFile(temporary, JSON.stringify(value))
    await rename(temporary, path)
  }

  // Sinkronisasi terjadwal dan manual bisa berjalan bersamaan; penulisan
  // diantrekan agar yang satu tidak menimpa hasil yang lain.
  let queue: Promise<unknown> = Promise.resolve()
  function withLock<R>(task: () => Promise<R>): Promise<R> {
    const run = queue.then(migrateLegacy).then(task)
    queue = run.catch(() => undefined)
    return run
  }

  let legacyChecked = false
  async function migrateLegacy() {
    if (legacyChecked || !options.legacyFile) return
    legacyChecked = true
    const legacyPath = join(dir(), options.legacyFile)
    const legacy = await readJson<{ reports?: T[]; state?: ReportSyncState } | null>(legacyPath, null)
    if (!legacy) return
    await fileUpsert(legacy.reports || [])
    if (legacy.state) await writeJson(stateFile(), { ...EMPTY_STATE, ...legacy.state })
    await rename(legacyPath, `${legacyPath}.dipindahkan`)
  }

  async function fileUpsert(reports: T[]) {
    let inserted = 0
    const groups = new Map<string, T[]>()
    for (const report of reports) {
      const path = report.period === 'hour' ? hourFile(report.start.slice(0, 10)) : dayFile()
      groups.set(path, [...(groups.get(path) || []), report])
    }
    for (const [path, items] of groups) {
      const existing = new Map((await readJson<T[]>(path, [])).map(report => [key(report), report]))
      for (const report of items) {
        if (!existing.has(key(report))) inserted += 1
        existing.set(key(report), report)
      }
      await writeJson(path, [...existing.values()])
    }
    return inserted
  }

  async function hourFiles() {
    try {
      return (await readdir(dir())).filter(name => /^jam-\d{4}-\d{2}-\d{2}\.json$/.test(name)).sort()
    } catch {
      return []
    }
  }

  // ------------------------------------------------------------ Antarmuka
  return {
    backend,

    upsert(reports: T[]) {
      if (backend() === 'postgresql') return pgUpsert(reports)
      return withLock(() => fileUpsert(reports))
    },

    async query(period: ReportPeriod, from: Date, to: Date): Promise<T[]> {
      if (backend() === 'postgresql') {
        await ensureSchema()
        const result = await databasePool().query(
          `SELECT record FROM ${options.table} WHERE period = $1 AND period_start >= $2 AND period_start < $3 ORDER BY period_start, site`,
          [period, from.toISOString(), to.toISOString()]
        )
        return result.rows.map((row: any) => row.record as T)
      }
      await withLock(async () => undefined)
      const lower = from.getTime()
      const upper = to.getTime()
      let reports: T[] = []
      if (period === 'day') {
        reports = await readJson<T[]>(dayFile(), [])
      } else {
        const firstDate = from.toISOString().slice(0, 10)
        const lastDate = new Date(upper - 1).toISOString().slice(0, 10)
        for (const name of await hourFiles()) {
          const date = name.slice(4, 14)
          if (date >= firstDate && date <= lastDate) reports.push(...await readJson<T[]>(join(dir(), name), []))
        }
      }
      return reports
        .filter(report => report.period === period && Date.parse(report.start) >= lower && Date.parse(report.start) < upper)
        .sort((a, b) => a.start.localeCompare(b.start) || a.site.localeCompare(b.site))
    },

    async prune(before: Date) {
      if (backend() === 'postgresql') {
        await ensureSchema()
        const result = await databasePool().query(`DELETE FROM ${options.table} WHERE period_start < $1`, [before.toISOString()])
        return result.rowCount || 0
      }
      return withLock(async () => {
        let pruned = 0
        const cutoff = before.getTime()
        const cutoffDate = before.toISOString().slice(0, 10)
        for (const name of await hourFiles()) {
          const date = name.slice(4, 14)
          if (date > cutoffDate) continue
          const path = join(dir(), name)
          const reports = await readJson<T[]>(path, [])
          const kept = reports.filter(report => Date.parse(report.start) >= cutoff)
          pruned += reports.length - kept.length
          if (!kept.length) await rm(path, { force: true })
          else if (kept.length !== reports.length) await writeJson(path, kept)
        }
        const days = await readJson<T[]>(dayFile(), [])
        const keptDays = days.filter(report => Date.parse(report.start) >= cutoff)
        if (keptDays.length !== days.length) {
          pruned += days.length - keptDays.length
          await writeJson(dayFile(), keptDays)
        }
        return pruned
      })
    },

    async oldestHour(): Promise<string | null> {
      if (backend() === 'postgresql') {
        await ensureSchema()
        const result = await databasePool().query(`SELECT MIN(period_start) AS oldest FROM ${options.table} WHERE period = 'hour'`)
        const oldest = result.rows[0]?.oldest
        return oldest ? new Date(oldest).toISOString() : null
      }
      await withLock(async () => undefined)
      const first = (await hourFiles())[0]
      if (!first) return null
      const reports = await readJson<T[]>(join(dir(), first), [])
      return reports.map(report => report.start).sort()[0] || null
    },

    async readState(): Promise<ReportSyncState> {
      if (backend() === 'postgresql') {
        await ensureSchema()
        const result = await databasePool().query(`SELECT state FROM ${stateTable} WHERE id = 1`)
        return { ...EMPTY_STATE, ...(result.rows[0]?.state || {}) }
      }
      await withLock(async () => undefined)
      return { ...EMPTY_STATE, ...await readJson<Partial<ReportSyncState>>(stateFile(), {}) }
    },

    async writeState(state: ReportSyncState) {
      if (backend() === 'postgresql') {
        await ensureSchema()
        await databasePool().query(
          `INSERT INTO ${stateTable} (id, state, updated_at) VALUES (1, $1::jsonb, NOW())
           ON CONFLICT (id) DO UPDATE SET state = EXCLUDED.state, updated_at = NOW()`,
          [JSON.stringify(state)]
        )
        return
      }
      await withLock(() => writeJson(stateFile(), state))
    }
  }
}
