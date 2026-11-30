import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { databasePool, databaseUrl } from './store'

/**
 * Penyimpanan kecil terpisah dari data utama MOAMS, untuk status yang ditulis
 * proses latar (sinkronisasi Google Drive, posisi terakhir VAWS).
 *
 * Proses latar TIDAK boleh menulis ulang data utama: pengguna bisa sedang
 * menyimpan form pada saat yang sama, dan salah satu perubahan akan tertimpa.
 * Di sini setiap penyimpanan punya dokumen JSON sendiri, ditulis berurutan
 * dalam satu proses, dan dibaca dari cache.
 *
 * PostgreSQL: tabel `moams_side_state` (satu baris per nama). Tanpa database:
 * berkas `server/data/side-<nama>.json` (tulis atomik).
 */
export function createSideStore<T extends object>(name: string, initial: () => T) {
  let cache: T | null = null
  let loading: Promise<T> | null = null
  let queue: Promise<unknown> = Promise.resolve()
  const filePath = () => resolve(process.cwd(), 'server/data', `side-${name}.json`)

  let schemaReady: Promise<void> | undefined
  function ensureSchema() {
    schemaReady ||= databasePool().query(`
      CREATE TABLE IF NOT EXISTS moams_side_state (
        name TEXT PRIMARY KEY,
        data JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `).then(() => undefined).catch((error) => { schemaReady = undefined; throw error })
    return schemaReady
  }

  async function load(): Promise<T> {
    if (databaseUrl()) {
      await ensureSchema()
      const result = await databasePool().query('SELECT data FROM moams_side_state WHERE name = $1', [name])
      return { ...initial(), ...(result.rows[0]?.data || {}) }
    }
    try {
      return { ...initial(), ...JSON.parse(await readFile(filePath(), 'utf-8')) }
    } catch (error: any) {
      if (error?.code === 'ENOENT') return initial()
      throw error
    }
  }

  async function persist(value: T) {
    if (databaseUrl()) {
      await ensureSchema()
      await databasePool().query(
        `INSERT INTO moams_side_state (name, data, updated_at) VALUES ($1, $2::jsonb, NOW())
         ON CONFLICT (name) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`,
        [name, JSON.stringify(value)]
      )
      return
    }
    await mkdir(dirname(filePath()), { recursive: true })
    const temp = `${filePath()}.${process.pid}.${Date.now()}.tmp`
    await writeFile(temp, JSON.stringify(value, null, 1), 'utf-8')
    await rename(temp, filePath())
  }

  function read(): Promise<T> {
    if (cache) return Promise.resolve(cache)
    loading ||= load().then((value) => { cache = value; return value }).finally(() => { loading = null })
    return loading
  }

  return {
    /** Isi terkini (dibaca sekali lalu dari cache). */
    read,
    /** Isi cache tanpa menunggu; null bila belum pernah dibaca. */
    peek(): T | null {
      return cache
    },
    /** Ubah lalu simpan; panggilan berurutan sehingga perubahan tidak saling menimpa. */
    update(mutate: (value: T) => void | Promise<void>): Promise<T> {
      const next = queue.then(async () => {
        const value = structuredClone(await read())
        await mutate(value)
        await persist(value)
        cache = value
        return value
      })
      queue = next.catch(() => undefined)
      return next
    }
  }
}
