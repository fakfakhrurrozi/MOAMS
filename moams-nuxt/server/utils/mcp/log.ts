// Log aktivitas MCP: login/izin, token, setiap pemanggilan tool, unggah/unduh berkas.
// PostgreSQL: tabel moams_mcp_log (INSERT per kejadian, tidak menulis ulang data utama).
// Tanpa database (lokal): server/data/mcp-log.jsonl.
// Selain itu tetap dicetak ke journal: journalctl -u moams | grep '\[mcp\]'
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { databasePool, databaseUrl } from '../store'

export type JenisLogMcp = 'TOOL' | 'LOGIN' | 'IZIN' | 'TOKEN' | 'KLIEN' | 'UNGGAH' | 'UNDUH' | 'TOLAK' | 'ADMIN'

export interface EntriLogMcp {
  id?: number
  waktu: string
  jenis: JenisLogMcp
  username: string
  klien: string
  tool: string
  aksi: string
  ok: boolean
  durasiMs: number
  argumen: string
  pesan: string
  ip: string
}

const filePath = () => resolve(process.cwd(), 'server/data', 'mcp-log.jsonl')
let schemaReady: Promise<void> | undefined

function ensureSchema() {
  schemaReady ||= databasePool().query(`
    CREATE TABLE IF NOT EXISTS moams_mcp_log (
      id BIGSERIAL PRIMARY KEY,
      waktu TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      jenis TEXT NOT NULL,
      username TEXT NOT NULL DEFAULT '',
      klien TEXT NOT NULL DEFAULT '',
      tool TEXT NOT NULL DEFAULT '',
      aksi TEXT NOT NULL DEFAULT '',
      ok BOOLEAN NOT NULL DEFAULT TRUE,
      durasi_ms INTEGER NOT NULL DEFAULT 0,
      argumen TEXT NOT NULL DEFAULT '',
      pesan TEXT NOT NULL DEFAULT '',
      ip TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS moams_mcp_log_waktu ON moams_mcp_log (waktu DESC);
    CREATE INDEX IF NOT EXISTS moams_mcp_log_user ON moams_mcp_log (username, waktu DESC);
  `).then(() => undefined).catch((error) => { schemaReady = undefined; throw error })
  return schemaReady
}

/** Ringkas argumen: potong teks panjang (mis. isi PDF) dan jangan simpan nilai rahasia. */
export function ringkasArgumen(args: unknown, maks = 2000) {
  const json = JSON.stringify(args ?? {}, (key, value) => {
    if (/password|secret|token/i.test(key)) return '***'
    if (typeof value === 'string' && value.length > 300) return `${value.slice(0, 300)}…(${value.length} karakter)`
    return value
  })
  return json.length > maks ? `${json.slice(0, maks)}…` : json
}

/** Catat satu kejadian. Tidak pernah melempar galat (log tidak boleh menggagalkan aksi). */
export async function catatLogMcp(entri: Partial<EntriLogMcp> & { jenis: JenisLogMcp }) {
  const baris: EntriLogMcp = {
    waktu: new Date().toISOString(),
    username: '', klien: '', tool: '', aksi: '', ok: true, durasiMs: 0, argumen: '', pesan: '', ip: '',
    ...entri
  }
  const teks = `[mcp] ${baris.jenis} ${baris.username || '-'} ${baris.tool}${baris.aksi ? `/${baris.aksi}` : ''} ${baris.ok ? 'OK' : 'GAGAL'}${baris.durasiMs ? ` ${baris.durasiMs}ms` : ''}${baris.klien ? ` klien="${baris.klien}"` : ''}${baris.pesan ? ` :: ${baris.pesan}` : ''}`
  if (baris.ok) console.info(teks)
  else console.warn(teks)
  try {
    if (databaseUrl()) {
      await ensureSchema()
      await databasePool().query(
        `INSERT INTO moams_mcp_log (waktu, jenis, username, klien, tool, aksi, ok, durasi_ms, argumen, pesan, ip)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [baris.waktu, baris.jenis, baris.username, baris.klien.slice(0, 120), baris.tool, baris.aksi, baris.ok, Math.round(baris.durasiMs),
          baris.argumen.slice(0, 4000), baris.pesan.slice(0, 2000), baris.ip.slice(0, 80)]
      )
    } else {
      await mkdir(dirname(filePath()), { recursive: true })
      await appendFile(filePath(), `${JSON.stringify(baris)}\n`, 'utf-8')
    }
  } catch (error) {
    console.error('[mcp] log gagal disimpan', error)
  }
}

export interface FilterLogMcp {
  username?: string
  jenis?: string
  tool?: string
  ok?: boolean
  dari?: string
  sampai?: string
  q?: string
  halaman?: number
  perHalaman?: number
}

async function semuaLogBerkas(): Promise<EntriLogMcp[]> {
  try {
    const isi = await readFile(filePath(), 'utf-8')
    return isi.split('\n').filter(Boolean).map((baris, index) => ({ id: index + 1, ...JSON.parse(baris) }))
  } catch {
    return []
  }
}

export async function cariLogMcp(filter: FilterLogMcp) {
  const perHalaman = Math.min(Math.max(Number(filter.perHalaman) || 50, 1), 200)
  const halaman = Math.max(Number(filter.halaman) || 1, 1)
  if (databaseUrl()) {
    await ensureSchema()
    const kondisi: string[] = []
    const nilai: unknown[] = []
    const tambah = (sql: string, value: unknown) => { nilai.push(value); kondisi.push(sql.replace('?', `$${nilai.length}`)) }
    if (filter.username) tambah('username = ?', filter.username)
    if (filter.jenis) tambah('jenis = ?', filter.jenis)
    if (filter.tool) tambah('tool = ?', filter.tool)
    if (typeof filter.ok === 'boolean') tambah('ok = ?', filter.ok)
    if (filter.dari) tambah('waktu >= ?', `${filter.dari}T00:00:00+07:00`)
    if (filter.sampai) tambah('waktu <= ?', `${filter.sampai}T23:59:59.999+07:00`)
    if (filter.q) tambah("(argumen ILIKE ? OR pesan ILIKE $X OR aksi ILIKE $X)".replace(/\$X/g, `$${nilai.length + 1}`), `%${filter.q}%`)
    const where = kondisi.length ? `WHERE ${kondisi.join(' AND ')}` : ''
    const total = Number((await databasePool().query(`SELECT COUNT(*)::int AS n FROM moams_mcp_log ${where}`, nilai)).rows[0]?.n || 0)
    const rows = (await databasePool().query(
      `SELECT id, waktu, jenis, username, klien, tool, aksi, ok, durasi_ms, argumen, pesan, ip FROM moams_mcp_log ${where}
       ORDER BY waktu DESC, id DESC LIMIT ${perHalaman} OFFSET ${(halaman - 1) * perHalaman}`, nilai)).rows
    return {
      total, halaman, perHalaman,
      items: rows.map((row: any) => ({ ...row, waktu: new Date(row.waktu).toISOString(), durasiMs: row.durasi_ms, id: Number(row.id) })) as EntriLogMcp[]
    }
  }
  let items = (await semuaLogBerkas()).reverse()
  if (filter.username) items = items.filter(item => item.username === filter.username)
  if (filter.jenis) items = items.filter(item => item.jenis === filter.jenis)
  if (filter.tool) items = items.filter(item => item.tool === filter.tool)
  if (typeof filter.ok === 'boolean') items = items.filter(item => item.ok === filter.ok)
  if (filter.dari) items = items.filter(item => item.waktu >= new Date(`${filter.dari}T00:00:00+07:00`).toISOString())
  if (filter.sampai) items = items.filter(item => item.waktu <= new Date(`${filter.sampai}T23:59:59.999+07:00`).toISOString())
  if (filter.q) {
    const q = filter.q.toLowerCase()
    items = items.filter(item => `${item.argumen} ${item.pesan} ${item.aksi}`.toLowerCase().includes(q))
  }
  return { total: items.length, halaman, perHalaman, items: items.slice((halaman - 1) * perHalaman, halaman * perHalaman) }
}

/** Ringkasan per user + klien: terakhir aktif, jumlah tool 30 hari. Untuk tabel "Koneksi". */
export async function ringkasanKoneksiMcp() {
  const batas = new Date(Date.now() - 30 * 86400_000).toISOString()
  let baris: Array<{ username: string; klien: string; terakhir: string; panggilan: number; gagal: number }>
  if (databaseUrl()) {
    await ensureSchema()
    baris = (await databasePool().query(`
      SELECT username, klien, MAX(waktu) AS terakhir,
        COUNT(*) FILTER (WHERE jenis = 'TOOL')::int AS panggilan,
        COUNT(*) FILTER (WHERE jenis = 'TOOL' AND NOT ok)::int AS gagal
      FROM moams_mcp_log WHERE waktu >= $1 AND username <> '' AND klien <> '' AND jenis IN ('TOOL','TOKEN','IZIN','UNGGAH','UNDUH')
      GROUP BY username, klien ORDER BY MAX(waktu) DESC`, [batas])).rows
      .map((row: any) => ({ ...row, terakhir: new Date(row.terakhir).toISOString() }))
  } else {
    const peta = new Map<string, { username: string; klien: string; terakhir: string; panggilan: number; gagal: number }>()
    for (const item of await semuaLogBerkas()) {
      if (item.waktu < batas || !item.username || !item.klien || !['TOOL', 'TOKEN', 'IZIN', 'UNGGAH', 'UNDUH'].includes(item.jenis)) continue
      const kunci = `${item.username}|${item.klien}`
      const isi = peta.get(kunci) || { username: item.username, klien: item.klien, terakhir: item.waktu, panggilan: 0, gagal: 0 }
      if (item.waktu > isi.terakhir) isi.terakhir = item.waktu
      if (item.jenis === 'TOOL') { isi.panggilan++; if (!item.ok) isi.gagal++ }
      peta.set(kunci, isi)
    }
    baris = [...peta.values()].sort((a, b) => b.terakhir.localeCompare(a.terakhir))
  }
  return baris
}

/** Hapus log yang lebih tua dari masa simpan. Dipanggil sesekali dari pencatatan. */
export async function pangkasLogMcp(hari: number) {
  const batas = new Date(Date.now() - Math.max(7, hari) * 86400_000).toISOString()
  try {
    if (databaseUrl()) {
      await ensureSchema()
      await databasePool().query('DELETE FROM moams_mcp_log WHERE waktu < $1', [batas])
    } else {
      const sisa = (await semuaLogBerkas()).filter(item => item.waktu >= batas).map(({ id, ...item }) => JSON.stringify(item))
      await writeFile(filePath(), sisa.length ? `${sisa.join('\n')}\n` : '', 'utf-8')
    }
  } catch (error) {
    console.error('[mcp] pemangkasan log gagal', error)
  }
}
