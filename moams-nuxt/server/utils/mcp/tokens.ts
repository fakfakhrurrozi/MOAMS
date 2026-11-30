// Token OAuth MCP tanpa penyimpanan (stateless): setiap token adalah payload JSON
// yang ditandatangani HMAC-SHA256 dengan NUXT_MCP_TOKEN_SECRET.
// Pencabutan dari Admin → MCP Connector: token membawa versi (`v`) =
// "<versi global>.<versi user>"; menaikkan salah satunya membatalkan token lama.
// Akses user juga dicek ulang setiap pemanggilan (aktif, tingkat).
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { mcpTokenSecret } from './config'

export type TokenKind = 'client' | 'code' | 'access' | 'refresh' | 'unggah' | 'berkas' | 'massal'

export interface ClientPayload {
  t: 'client'
  /** redirect_uris */
  r: string[]
  /** client_name */
  n: string
  /** token_endpoint_auth_method */
  a: 'none' | 'client_secret_post' | 'client_secret_basic'
  iat: number
  j: string
}

export interface CodePayload {
  t: 'code'
  u: string
  c: string
  r: string
  ch: string
  res: string
  exp: number
  j: string
  /** Nama klien (Claude/ChatGPT/...) untuk log. */
  n?: string
}

export interface AccessPayload {
  t: 'access' | 'refresh'
  u: string
  c: string
  res: string
  exp: number
  j: string
  /** Versi pencabutan "<global>.<user>" saat token diterbitkan. */
  v?: string
  n?: string
}

/** Tujuan unggah berkas lewat tautan sekali pakai (moams_unggah). */
export interface TujuanUnggah {
  jenis: 'DOKUMEN' | 'MAINTENANCE_DOKUMEN' | 'MAINTENANCE_FOTO' | 'KALIBRASI_DOKUMEN' | 'PORTABLE_FOTO'
  /** Id maintenance/kalibrasi/aset portable; kosong untuk dokumen baru. */
  id?: string
  aset?: string
  judul?: string
  kategori?: string
  deskripsi?: string
  /** Teks ringkas untuk ditampilkan di halaman unggah. */
  label: string
}

export interface UnggahPayload {
  t: 'unggah'
  u: string
  v: string
  n?: string
  tujuan: TujuanUnggah
  maks: number
  exp: number
  j: string
}

export interface BerkasPayload {
  t: 'berkas'
  u: string
  v: string
  n?: string
  jenis: 'DOKUMEN' | 'LAPORAN_KAPAL'
  id: string
  exp: number
  j: string
}

/** Pratinjau aksi massal yang harus dikonfirmasi; hash memastikan isinya tidak berubah. */
export interface MassalPayload {
  t: 'massal'
  u: string
  h: string
  exp: number
  j: string
}

type AnyPayload = ClientPayload | CodePayload | AccessPayload | UnggahPayload | BerkasPayload | MassalPayload

const PREFIX = 'mcp1'

function sign(data: string, purpose = 'token') {
  return createHmac('sha256', `${mcpTokenSecret()}::${purpose}`).update(data).digest('base64url')
}

function safeEqual(a: string, b: string) {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  return left.length === right.length && timingSafeEqual(left, right)
}

export function randomId() {
  return randomBytes(12).toString('base64url')
}

export function encodeToken(payload: AnyPayload) {
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url')
  return `${PREFIX}.${encoded}.${sign(`${PREFIX}.${encoded}`)}`
}

export function decodeToken<T extends AnyPayload>(token: string | undefined, kind: TokenKind): T | null {
  if (!token) return null
  const [prefix, encoded, signature] = token.split('.')
  if (prefix !== PREFIX || !encoded || !signature) return null
  if (!safeEqual(signature, sign(`${PREFIX}.${encoded}`))) return null
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString()) as AnyPayload
    if (payload.t !== kind) return null
    if ('exp' in payload && (!payload.exp || payload.exp <= Date.now())) return null
    return payload as T
  } catch {
    return null
  }
}

/** Secret client (untuk client_secret_post/basic) diturunkan dari client_id, jadi tidak perlu disimpan. */
export function clientSecretFor(clientId: string) {
  return sign(clientId, 'client-secret')
}

export function verifyClientSecret(clientId: string, secret: string) {
  return safeEqual(secret, clientSecretFor(clientId))
}

/** Sidik pendek client_id agar token tidak membawa client_id utuh. */
export function clientFingerprint(clientId: string) {
  return createHash('sha256').update(clientId).digest('base64url').slice(0, 16)
}

export function pkceMatches(verifier: string, challenge: string) {
  if (!/^[A-Za-z0-9\-._~]{43,128}$/.test(verifier)) return false
  return safeEqual(createHash('sha256').update(verifier).digest('base64url'), challenge)
}

// Kode otorisasi hanya boleh dipakai sekali. Disimpan di memori proses
// (MOAMS berjalan sebagai satu proses systemd); kode berlaku 5 menit.
const usedCodes = new Map<string, number>()

export function consumeCode(jti: string, expiresAt: number) {
  const now = Date.now()
  for (const [key, exp] of usedCodes) if (exp <= now) usedCodes.delete(key)
  if (usedCodes.has(jti)) return false
  usedCodes.set(jti, expiresAt)
  return true
}
