import { createError } from 'h3'
import type { H3Event } from 'h3'
import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { adalahKodeProduk, POLA_BULAN, type KodeProduk, type ManifestSatelit } from '~~/shared/satelit'
import { requireUser } from './auth'

/**
 * Modul Produk Satelit (PRD produk-satelit/prd/06 §2, 08 §4). MOAMS hanya membaca
 * berkas yang ditulis layanan-satelit; tidak ada NetCDF yang dibuka di sini.
 */

/** Modul Produk Satelit diaktifkan untuk server ini (NUXT_PUBLIC_SATELIT_AKTIF). */
export function satelitAktif(event?: H3Event) {
  return String(useRuntimeConfig(event).public.satelitAktif) === 'true'
}

export function satelitDir(event?: H3Event) {
  return path.resolve(useRuntimeConfig(event).satelitDir)
}

/** Baca: publik bila NUXT_SATELIT_PUBLIC=true (keputusan K5), selain itu harus login. */
export async function aksesBacaSatelit(event: H3Event) {
  if (String(useRuntimeConfig(event).public.satelitPublic) !== 'true') await requireUser(event)
}

export function produkDariParam(event: H3Event): KodeProduk {
  const kode = getRouterParam(event, 'produk')
  if (!adalahKodeProduk(kode)) throw createError({ statusCode: 404, statusMessage: 'Produk tidak dikenal' })
  return kode
}

// ------------------------------------------------------------------ manifest
let cache: { mtimeMs: number; dibaca: number; data: ManifestSatelit } | null = null
const UMUR_CACHE_MS = 60 * 1000

export async function bacaManifest(event?: H3Event): Promise<ManifestSatelit | null> {
  const berkas = path.join(satelitDir(event), 'manifest.json')
  let info
  try {
    info = await stat(berkas)
  } catch {
    return null
  }
  if (cache && cache.mtimeMs === info.mtimeMs && Date.now() - cache.dibaca < UMUR_CACHE_MS) return cache.data
  try {
    const data = JSON.parse(await readFile(berkas, 'utf8')) as ManifestSatelit
    cache = { mtimeMs: info.mtimeMs, dibaca: Date.now(), data }
    return data
  } catch {
    // Manifest ditulis atomik, tetapi bila tetap gagal dibaca pakai versi terakhir.
    return cache?.data || null
  }
}

export async function wajibManifest(event: H3Event) {
  const manifest = await bacaManifest(event)
  if (!manifest) throw createError({ statusCode: 503, statusMessage: 'Produk satelit belum tersedia' })
  return manifest
}

// ------------------------------------------------------------------ berkas
const TIPE: Record<string, string> = {
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8',
  '.gz': 'application/octet-stream',
  '.nc': 'application/x-netcdf'
}

/** Path aman di dalam <satelitDir>/produk (API-13a, API-13b). */
export function resolusiBerkas(event: H3Event, relatif: string) {
  const akar = path.join(satelitDir(event), 'produk')
  const bersih = decodeURIComponent(relatif || '').replace(/\\/g, '/')
  if (!bersih || bersih.includes('\0') || bersih.split('/').some(seg => seg === '..' || seg === '.') || path.isAbsolute(bersih)) {
    throw createError({ statusCode: 400, statusMessage: 'Path berkas tidak valid' })
  }
  const lengkap = path.resolve(akar, bersih)
  if (!lengkap.startsWith(akar + path.sep)) throw createError({ statusCode: 400, statusMessage: 'Path berkas tidak valid' })
  const ext = path.extname(lengkap).toLowerCase()
  const tipe = TIPE[ext]
  if (!tipe || (ext === '.gz' && !/\.(bin|json)\.gz$/.test(lengkap))) {
    throw createError({ statusCode: 404, statusMessage: 'Berkas tidak ditemukan' })
  }
  return { lengkap, tipe, ext }
}

// ------------------------------------------------------------------ layanan
export interface HasilLayanan<T = any> { ok: boolean; status: number; data?: T; galat?: string }

export async function panggilLayanan<T = any>(event: H3Event | undefined, rute: string, opsi: { method?: 'GET' | 'POST'; body?: any; timeout?: number } = {}): Promise<HasilLayanan<T>> {
  const base = String(useRuntimeConfig(event).satelitServiceUrl || '').replace(/\/$/, '')
  if (!base) return { ok: false, status: 0, galat: 'NUXT_SATELIT_SERVICE_URL belum diisi' }
  try {
    const res = await $fetch.raw<T>(`${base}${rute}`, {
      method: opsi.method || 'GET',
      body: opsi.body,
      timeout: opsi.timeout ?? 5000,
      ignoreResponseError: true
    })
    const data = res._data as any
    if (res.status >= 400) return { ok: false, status: res.status, data, galat: data?.galat || data?.detail?.[0]?.msg || `HTTP ${res.status}` }
    return { ok: true, status: res.status, data }
  } catch (error: any) {
    return { ok: false, status: 0, galat: error?.message || 'Layanan tidak merespons' }
  }
}

// ------------------------------------------------------------------ time series

/** Muat time series harian per tahun atau bulanan (PRD 05 §6). Dipakai API-11 dan API-12. */
export async function muatTimeseries(event: H3Event) {
  const kode = produkDariParam(event)
  const q = getQuery(event)
  const skala = q.skala === 'harian' ? 'harian' : 'bulanan'
  const bulan = typeof q.bulan === 'string' && POLA_BULAN.test(q.bulan) ? q.bulan : null
  const tahun = bulan ? Number(bulan.slice(0, 4)) : Number(q.tahun || new Date().getUTCFullYear())
  if (!Number.isInteger(tahun) || tahun < 1950 || tahun > 2200) throw createError({ statusCode: 400, statusMessage: 'Tahun tidak valid' })
  const nama = skala === 'harian' ? `${kode}_harian_${tahun}.json` : `${kode}_bulanan.json`
  let isi: any
  try {
    isi = JSON.parse(await readFile(path.join(satelitDir(event), 'produk', kode, 'timeseries', nama), 'utf8'))
  } catch {
    throw createError({ statusCode: 404, statusMessage: 'Time series tidak tersedia' })
  }
  if (skala === 'harian' && bulan) isi.data = isi.data.filter((d: any) => d.t.startsWith(bulan))
  if (skala === 'bulanan' && q.tahun) isi.data = isi.data.filter((d: any) => d.b.startsWith(String(tahun)))
  return { kode, skala, tahun, bulan, isi }
}

// ------------------------------------------------------------------ pemicu terjadwal

/** Status pemicu terjadwal, dibaca system-alerts (PL-22: peringatan setelah 3 kali gagal). */
export const pemicuSatelit = { gagalBerturut: 0, galat: null as string | null, sejak: null as string | null }

export async function picuJobSatelit(job: 'harian' | 'bulanan' | 'tahunan' | 'retensi') {
  if (!satelitAktif() || !String(useRuntimeConfig().satelitServiceUrl || '')) return { dilewati: true }   // FE-11
  const hasil = await panggilLayanan(undefined, '/jalankan', { method: 'POST', body: { job, pemicu: 'jadwal' }, timeout: 10000 })
  // 409 = job lain masih berjalan; itu normal, bukan gangguan.
  if (hasil.ok || hasil.status === 409) {
    pemicuSatelit.gagalBerturut = 0
    pemicuSatelit.galat = null
    pemicuSatelit.sejak = null
  } else {
    pemicuSatelit.gagalBerturut += 1
    pemicuSatelit.galat = hasil.galat || `HTTP ${hasil.status}`
    pemicuSatelit.sejak ||= new Date().toISOString()
    console.warn(`[satelit] pemicu ${job} gagal (${pemicuSatelit.gagalBerturut}x): ${pemicuSatelit.galat}`)
  }
  return { status: hasil.status, data: hasil.data, galat: hasil.galat }
}
