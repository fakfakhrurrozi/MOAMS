import { mkdir, readdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import {
  batasMenitHari, menitPeriksaHari, persentil90, ringkasSeri,
  type HasilPeriksa, type SeriRingkas
} from '../../shared/radar-monitoring'
import { createSideStore } from './side-store'
import { databasePool, databaseUrl } from './store'

/**
 * Monitoring Radar: hasil pemeriksaan layanan analisis disimpan per hari UTC
 * (satu dokumen per tanggal, 35 hari), lalu diringkas saat halaman dibuka.
 *
 * PostgreSQL: tabel `moams_radar_hari`. Tanpa database: berkas
 * `server/data/radar/<tanggal>.json`.
 */

const SIMPAN_HARI = 35
const ACUAN_HARI = 30
const DIR = () => resolve(process.cwd(), 'server/data/radar')

let skema: Promise<void> | undefined
function siapkanSkema() {
  skema ||= databasePool().query(`
    CREATE TABLE IF NOT EXISTS moams_radar_hari (
      tanggal DATE PRIMARY KEY,
      data JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `).then(() => undefined).catch((error) => { skema = undefined; throw error })
  return skema
}

export async function bacaHari(tanggal: string): Promise<HasilPeriksa | null> {
  if (databaseUrl()) {
    await siapkanSkema()
    const r = await databasePool().query('SELECT data FROM moams_radar_hari WHERE tanggal = $1', [tanggal])
    return r.rows[0]?.data ?? null
  }
  try {
    return JSON.parse(await readFile(resolve(DIR(), `${tanggal}.json`), 'utf-8'))
  } catch (error: any) {
    if (error?.code === 'ENOENT') return null
    throw error
  }
}

async function simpanHari(hasil: HasilPeriksa) {
  const batas = new Date(Date.now() - SIMPAN_HARI * 86400_000).toISOString().slice(0, 10)
  if (databaseUrl()) {
    await siapkanSkema()
    await databasePool().query(
      `INSERT INTO moams_radar_hari (tanggal, data, updated_at) VALUES ($1, $2::jsonb, NOW())
       ON CONFLICT (tanggal) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`,
      [hasil.tanggal, JSON.stringify(hasil)]
    )
    await databasePool().query('DELETE FROM moams_radar_hari WHERE tanggal < $1', [batas])
    return
  }
  await mkdir(DIR(), { recursive: true })
  const tujuan = resolve(DIR(), `${hasil.tanggal}.json`)
  const sementara = `${tujuan}.${process.pid}.${Date.now()}.tmp`
  await writeFile(sementara, JSON.stringify(hasil), 'utf-8')
  await rename(sementara, tujuan)
  for (const nama of await readdir(DIR())) {
    if (/^\d{4}-\d{2}-\d{2}\.json$/.test(nama) && nama.slice(0, 10) < batas) await unlink(resolve(DIR(), nama)).catch(() => {})
  }
}

/** Acuan cakupan normal per seri: persentil 90 jumlah titik valid per hari, 30 hari. */
const acuanStore = createSideStore<{ seri: Record<string, Record<string, number>> }>('radar-acuan', () => ({ seri: {} }))

async function perbaruiAcuan(hasil: HasilPeriksa) {
  const batas = new Date(Date.now() - ACUAN_HARI * 86400_000).toISOString().slice(0, 10)
  await acuanStore.update((isi) => {
    for (const s of hasil.seri) {
      if (s.tingkat !== 'ISI') continue
      const p90 = persentil90(s.berkas.filter(b => b.dicek && !b.galat).map(b => b.titik ?? 0))
      const riwayat = isi.seri[s.id] ||= {}
      if (p90) riwayat[hasil.tanggal] = p90
      for (const t of Object.keys(riwayat)) if (t < batas) delete riwayat[t]
    }
  })
}

export async function acuanSeri(): Promise<Record<string, number | null>> {
  const isi = await acuanStore.read()
  const keluar: Record<string, number | null> = {}
  for (const [id, riwayat] of Object.entries(isi.seri)) {
    // Median dari acuan harian: satu hari buruk tidak menggeser patokan.
    const n = Object.values(riwayat).sort((a, b) => a - b)
    keluar[id] = n.length ? n[Math.floor((n.length - 1) / 2)]! : null
  }
  return keluar
}

function layananUrl() {
  const c = useRuntimeConfig()
  return String(c.radarServiceUrl || c.insidenServiceUrl).replace(/\/$/, '')
}

const berjalan = new Map<string, Promise<HasilPeriksa>>()
/** Tanggal yang masih punya berkas antre: putaran berikutnya dijalankan otomatis (paling banyak 30;
 * hari penuh pertama untuk 8 area Array + Monopoles + X-Band bisa belasan ribu berkas). */
const lanjutan = new Map<string, number>()
const MAKS_PUTARAN = 30

/** Memanggil layanan analisis untuk satu tanggal UTC dan menyimpan hasilnya. Panggilan bersamaan digabung. */
export function periksaRadar(tanggal: string): Promise<HasilPeriksa> {
  const ada = berjalan.get(tanggal)
  if (ada) return ada
  const kerja = satuPutaran(tanggal)
  kerja.then((hasil) => {
    const putaran = (lanjutan.get(tanggal) || 0) + 1
    if (hasil.selesai || putaran >= MAKS_PUTARAN) { lanjutan.delete(tanggal); return }
    lanjutan.set(tanggal, putaran)
    setTimeout(() => { periksaRadar(tanggal).catch(() => lanjutan.delete(tanggal)) }, 2000)
  }, () => lanjutan.delete(tanggal))
  return kerja
}

function satuPutaran(tanggal: string): Promise<HasilPeriksa> {
  const ada = berjalan.get(tanggal)
  if (ada) return ada
  const kerja = (async () => {
    try {
      const hasil = await $fetch<HasilPeriksa>(`${layananUrl()}/radar/periksa`, {
        query: { tanggal },
        signal: AbortSignal.timeout(360_000)
      })
      await simpanHari(hasil)
      await perbaruiAcuan(hasil)
      return hasil
    } catch (error: any) {
      const kode = Number(error?.statusCode || error?.response?.status || 0)
      if (kode === 503) throw createError({ statusCode: 503, statusMessage: 'Kredensial radar belum diisi pada layanan analisis.' })
      if (!kode) throw createError({ statusCode: 503, statusMessage: 'Layanan analisis tidak dapat dihubungi.' })
      throw createError({ statusCode: 502, statusMessage: 'Pemeriksaan radar gagal di layanan analisis.' })
    }
  })().finally(() => berjalan.delete(tanggal))
  berjalan.set(tanggal, kerja)
  return kerja
}

export const sedangDiperiksa = (tanggal: string) => berjalan.has(tanggal) || lanjutan.has(tanggal)

/**
 * Kemajuan pemeriksaan untuk bilah persentase: dari layanan analisis (server radar yang sudah
 * selesai dari 13, berkas dibuka) ditambah putaran lanjutan yang dijalankan MOAMS.
 */
export async function kemajuanRadar(tanggal: string) {
  const dasar = { berjalan: sedangDiperiksa(tanggal), putaran: (lanjutan.get(tanggal) || 0) + 1, maksPutaran: MAKS_PUTARAN }
  try {
    const k = await $fetch<any>(`${layananUrl()}/radar/kemajuan`, { signal: AbortSignal.timeout(5000) })
    return { ...dasar, layanan: k.tanggal === tanggal ? k : null }
  } catch {
    return { ...dasar, layanan: null }
  }
}

export function tanggalUtc(offsetHari = 0) {
  return new Date(Date.now() + offsetHari * 86400_000).toISOString().slice(0, 10)
}

export interface RingkasanHari {
  tanggal: string
  dibuat: string
  selesai: boolean
  statistik: HasilPeriksa['statistik'] | null
  seri: SeriRingkas[]
  kpi: {
    seri: number
    seriIsi: number
    rataBerkas: number | null
    rataEfektif: number | null
    berkasMasukKosong: number
    tidakTerbaca: number
    ok: number
    warning: number
    notOk: number
    /** Hari ini: produk yang berkas terakhirnya melewati batas kritis keterlambatan. */
    offline: number
    terlambat: number
  }
}

export async function ringkasHari(hasil: HasilPeriksa): Promise<RingkasanHari> {
  const acuan = await acuanSeri()
  const batas = batasMenitHari(hasil.tanggal, hasil.dibuat)
  const menitPeriksa = menitPeriksaHari(hasil.tanggal, hasil.dibuat)
  const seri = hasil.seri.map(s => ringkasSeri(s, acuan[s.id] ?? null, batas, menitPeriksa))
  const rata = (n: (number | null)[]) => {
    const v = n.filter((x): x is number => typeof x === 'number')
    return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length * 10) / 10 : null
  }
  const isi = seri.filter(s => s.tingkat === 'ISI')
  return {
    tanggal: hasil.tanggal,
    dibuat: hasil.dibuat,
    selesai: hasil.selesai,
    statistik: hasil.statistik ?? null,
    seri,
    kpi: {
      seri: seri.length,
      seriIsi: isi.length,
      rataBerkas: rata(isi.map(s => s.persenBerkas)),
      rataEfektif: rata(isi.map(s => s.persenEfektif)),
      berkasMasukKosong: isi.reduce((a, s) => a + s.berkasKosong, 0),
      tidakTerbaca: new Set(seri.filter(s => s.status === 'TIDAK TERBACA').map(s => `${s.radar} ${s.lokasi}`)).size,
      ok: seri.filter(s => s.status === 'OK').length,
      warning: seri.filter(s => s.status === 'WARNING').length,
      notOk: seri.filter(s => s.status === 'NOT OK').length,
      offline: seri.filter(s => s.statusTunda === 'OFFLINE').length,
      terlambat: seri.filter(s => s.statusTunda === 'TERLAMBAT').length
    }
  }
}
