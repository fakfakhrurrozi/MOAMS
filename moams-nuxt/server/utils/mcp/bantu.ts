// Fungsi bersama untuk semua tool MCP.
// Prinsip: tool TIDAK menulis data sendiri. Semua penulisan lewat endpoint
// /api/... yang sama dengan halaman web, memakai sesi milik user pemilik token,
// sehingga validasi, role, sinkronisasi sensor/suku cadang, dan Drive sama persis.
import type { H3Event } from 'h3'
import { sessionCookieHeader } from '../auth'
import type { User } from '../types'
import { publicBaseUrl } from './config'
import { tingkatCukup } from './oauth'
import type { TingkatMcp } from './pengaturan'

export interface ToolContext {
  event: H3Event
  user: User
  tingkat: TingkatMcp
  klien: string
  base: string
  cookie: string
}

export class ToolError extends Error {}

/** Tingkat minimal untuk memakai tool/aksi: baca, tulis, hapus (PENUH), massal (PENUH). */
export type KebutuhanAkses = 'baca' | 'tulis' | 'hapus' | 'massal'

export interface ToolDefinition {
  name: string
  title: string
  description: string
  inputSchema: Record<string, unknown>
  annotations: { readOnlyHint?: boolean; destructiveHint?: boolean; idempotentHint?: boolean; openWorldHint?: boolean }
  /** Akses minimal agar tool tampil di daftar. Tool modul (aksi) memeriksa ulang per aksi. */
  akses: KebutuhanAkses
  run: (ctx: ToolContext, args: Record<string, any>) => Promise<unknown>
}

const TINGKAT_UNTUK: Record<KebutuhanAkses, TingkatMcp> = { baca: 'BACA', tulis: 'TULIS', hapus: 'PENUH', massal: 'PENUH' }

export function bolehAkses(ctx: Pick<ToolContext, 'tingkat'>, butuh: KebutuhanAkses) {
  return tingkatCukup(ctx.tingkat, TINGKAT_UNTUK[butuh])
}

export function wajibAkses(ctx: ToolContext, butuh: KebutuhanAkses, apa = 'aksi ini') {
  if (bolehAkses(ctx, butuh)) return
  const pesan = butuh === 'hapus' || butuh === 'massal'
    ? `Hapus dan aksi massal lewat MCP hanya untuk Superadmin dengan akses PENUH. Lakukan ${apa} lewat web MOAMS, atau minta Superadmin.`
    : `Akun Anda hanya punya akses ${ctx.tingkat} untuk MCP; ${apa} butuh akses TULIS.`
  throw new ToolError(pesan)
}

export function toolContext(event: H3Event, user: User, tingkat: TingkatMcp, klien: string): ToolContext {
  return { event, user, tingkat, klien, base: publicBaseUrl(event), cookie: sessionCookieHeader(event, user.username) }
}

function galatApi(error: any): never {
  const status = error?.statusCode || error?.response?.status
  const message = error?.data?.statusMessage || error?.data?.message || error?.statusMessage || error?.message || 'Gagal'
  throw new ToolError(status ? `${message} (HTTP ${status})` : message)
}

export async function api<T = any>(ctx: Pick<ToolContext, 'cookie'>, method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> {
  try {
    return await $fetch<T>(path, { method, body: body as any, headers: { cookie: ctx.cookie } })
  } catch (error: any) {
    galatApi(error)
  }
}

/**
 * Kirim multipart (berkas) ke API MOAMS lewat loopback HTTP. $fetch internal Nitro
 * tidak meneruskan FormData berisi berkas dengan andal, jadi dipakai fetch biasa ke
 * proses ini sendiri (127.0.0.1:PORT).
 */
export async function apiMultipart<T = any>(ctx: Pick<ToolContext, 'cookie'>, method: 'POST' | 'PUT', path: string, form: FormData): Promise<T> {
  const port = process.env.NITRO_PORT || process.env.PORT || '3000'
  const response = await fetch(`http://127.0.0.1:${port}${path}`, { method, body: form, headers: { cookie: ctx.cookie } })
  const teks = await response.text()
  let isi: any = null
  try { isi = teks ? JSON.parse(teks) : null } catch { isi = null }
  if (!response.ok) {
    throw new ToolError(`${isi?.statusMessage || isi?.message || response.statusText || 'Gagal'} (HTTP ${response.status})`)
  }
  return isi as T
}

export const PAGE_SIZE = 25

export const text = (value: unknown, max = 240) => {
  const str = String(value ?? '').replace(/\s+/g, ' ').trim()
  return str.length > max ? `${str.slice(0, max)}…` : str
}

export const paginate = <T>(items: T[], page: unknown, size = PAGE_SIZE) => {
  const total = items.length
  const pages = Math.max(1, Math.ceil(total / size))
  const current = Math.min(Math.max(1, Number(page) || 1), pages)
  return { total, halaman: current, jumlah_halaman: pages, items: items.slice((current - 1) * size, current * size) }
}

/** Ukuran halaman yang diminta pemanggil (per_halaman), dibatasi. */
export const ukuranHalaman = (value: unknown, bawaan = PAGE_SIZE, maks = 100) =>
  Math.min(Math.max(Math.round(Number(value) || bawaan), 1), maks)

export const tanggalValid = (value: unknown, nama: string) => {
  const teks = String(value || '').trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(teks) || Number.isNaN(Date.parse(teks))) throw new ToolError(`${nama} harus berformat YYYY-MM-DD.`)
  return teks
}

/** Konfirmasi ketik ulang (kode/nomor) untuk aksi hapus. */
export function wajibKonfirmasi(konfirmasi: unknown, harus: string, apa: string) {
  if (String(konfirmasi || '').trim().toUpperCase() !== String(harus).trim().toUpperCase()) {
    throw new ToolError(`Konfirmasi tidak cocok. Minta pengguna mengetik ulang ${apa} persis: ${harus}`)
  }
}

// ---------- Aset ----------

export function assetBrief(ctx: ToolContext, asset: any) {
  return {
    id: asset.id,
    kode: asset.code,
    nama: asset.name,
    kategori: asset.categoryLabel || asset.category,
    status: asset.statusLabel || asset.status,
    provinsi: asset.provinceLabel || asset.province,
    kabupaten: asset.regencyLabel || asset.regency,
    lokasi: asset.siteName || undefined,
    portable: asset.portable || undefined,
    url: `${ctx.base}/${asset.portable ? 'portable' : 'assets'}/${asset.id}`
  }
}

/** Cari aset berdasarkan id atau kode (persis), lalu teks bebas bila hanya ada satu kandidat. */
export async function resolveAsset(ctx: ToolContext, ref: unknown, daftar?: any[]) {
  const key = String(ref || '').trim()
  if (!key) throw new ToolError('Parameter aset wajib diisi (id atau kode aset).')
  const all = daftar || await api<any[]>(ctx, 'GET', '/api/assets')
  const lower = key.toLowerCase()
  const exact = all.find(item => item.id === key) || all.find(item => String(item.code || '').toLowerCase() === lower)
  if (exact) return exact
  const candidates = all.filter(item =>
    [item.code, item.name, item.siteName, item.inventoryNumber, item.wigosId].some(v => String(v || '').toLowerCase().includes(lower)))
  if (candidates.length === 1) return candidates[0]
  if (!candidates.length) throw new ToolError(`Aset "${key}" tidak ditemukan. Gunakan moams_cari_aset.`)
  throw new ToolError(`"${key}" cocok dengan ${candidates.length} aset: ${candidates.slice(0, 8).map(a => `${a.code} (${a.name})`).join(', ')}. Sebutkan kode aset yang tepat.`)
}
