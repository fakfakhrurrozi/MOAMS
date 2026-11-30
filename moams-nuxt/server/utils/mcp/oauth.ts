import { getHeader, setResponseHeader, setResponseStatus } from 'h3'
import type { H3Event } from 'h3'
import { readData } from '../store'
import type { User } from '../types'
import { mcpResourceUrl, publicBaseUrl, redirectDiizinkan } from './config'
import { aksesPengguna, bacaPengaturanMcp, versiTokenUntuk, type TingkatMcp } from './pengaturan'
import { decodeToken, type AccessPayload, type ClientPayload } from './tokens'

export const ACCESS_TTL_MS = 60 * 60 * 1000
export const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000
export const CODE_TTL_MS = 5 * 60 * 1000

export function authorizationServerMetadata(event: H3Event) {
  const base = publicBaseUrl(event)
  return {
    issuer: base,
    authorization_endpoint: `${base}/oauth/authorize`,
    token_endpoint: `${base}/oauth/token`,
    registration_endpoint: `${base}/oauth/register`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
    scopes_supported: ['moams'],
    // RFC 9207: setiap redirect dari /oauth/authorize membawa `iss` (dipakai ChatGPT).
    authorization_response_iss_parameter_supported: true,
    service_documentation: `${base}/`
  }
}

export function protectedResourceMetadata(event: H3Event) {
  return {
    resource: mcpResourceUrl(event),
    authorization_servers: [publicBaseUrl(event)],
    bearer_methods_supported: ['header'],
    scopes_supported: ['moams'],
    resource_name: 'MOAMS'
  }
}

export function oauthError(event: H3Event, status: number, error: string, description: string) {
  setResponseStatus(event, status)
  setResponseHeader(event, 'Cache-Control', 'no-store')
  return { error, error_description: description }
}

/** Validasi client_id + redirect_uri dari permintaan otorisasi. */
export async function resolveClient(clientId: string | undefined, redirectUri: string | undefined) {
  const client = decodeToken<ClientPayload>(clientId, 'client')
  if (!client) return { error: 'Client tidak dikenal. Hapus lalu tambahkan ulang connector.' as const }
  if (!redirectUri || !client.r.includes(redirectUri) || !redirectDiizinkan(await bacaPengaturanMcp(), redirectUri)) {
    return { error: 'Alamat redirect tidak diizinkan. Aktifkan klien ini di Admin → MCP Connector.' as const }
  }
  return { client }
}

export interface PenggunaMcp {
  user: User
  /** Tingkat efektif: pengaturan admin dibatasi role (PUBLIC = BACA, PENUH hanya SUPERADMIN). */
  tingkat: TingkatMcp
  /** Versi token yang berlaku saat ini untuk user ini. */
  versi: string
}

const URUTAN: TingkatMcp[] = ['BACA', 'TULIS', 'PENUH']

export function tingkatEfektif(diatur: TingkatMcp, role: User['role']): TingkatMcp {
  const batas: TingkatMcp = role === 'SUPERADMIN' ? 'PENUH' : role === 'PUBLIC' ? 'BACA' : 'TULIS'
  return URUTAN[Math.min(URUTAN.indexOf(diatur), URUTAN.indexOf(batas))]!
}

export function tingkatCukup(punya: TingkatMcp, butuh: TingkatMcp) {
  return URUTAN.indexOf(punya) >= URUTAN.indexOf(butuh)
}

/** User MOAMS yang boleh memakai MCP: ada, aktif di MOAMS, dan aktif di daftar akses MCP. */
export async function allowedMcpUser(username: string): Promise<PenggunaMcp | null> {
  const pengaturan = await bacaPengaturanMcp()
  const akses = aksesPengguna(pengaturan, username)
  if (!akses) return null
  const data = await readData()
  const user = data.users.find(item => item.username === username)
  if (!user || !user.active) return null
  return {
    user: { username: user.username, name: user.name, role: user.role, active: user.active, createdAt: user.createdAt },
    tingkat: tingkatEfektif(akses.tingkat, user.role),
    versi: versiTokenUntuk(pengaturan, username)
  }
}

/** Token versi lama (sebelum fitur pencabutan) dianggap versi "1.0". */
export function versiCocok(tokenVersi: string | undefined, sekarang: string) {
  return (tokenVersi || '1.0') === sekarang
}

/** Baca token Bearer pada /mcp. Mengembalikan pengguna + nama klien, atau null (pemanggil mengirim 401). */
export async function bearerUser(event: H3Event) {
  const header = getHeader(event, 'authorization') || ''
  const match = /^Bearer\s+(.+)$/i.exec(header)
  const token = decodeToken<AccessPayload>(match?.[1]?.trim(), 'access')
  if (!token || token.res !== mcpResourceUrl(event)) return null
  const pengguna = await allowedMcpUser(token.u)
  if (!pengguna || !versiCocok(token.v, pengguna.versi)) return null
  return { ...pengguna, klien: token.n || '' }
}

export function sendUnauthorized(event: H3Event, description = 'Token tidak ada atau tidak valid') {
  const metadataUrl = `${publicBaseUrl(event)}/.well-known/oauth-protected-resource`
  setResponseStatus(event, 401)
  setResponseHeader(event, 'WWW-Authenticate', `Bearer resource_metadata="${metadataUrl}", error="invalid_token", error_description="${description}"`)
  return { error: 'invalid_token', error_description: description }
}

// ---- Pembatasan percobaan login (memori proses) ----
const WINDOW_MS = 15 * 60 * 1000
const MAX_PER_KEY = 5
const MAX_GLOBAL = 30
const failures = new Map<string, { count: number; resetAt: number }>()

function bucket(key: string) {
  const now = Date.now()
  const item = failures.get(key)
  if (!item || item.resetAt <= now) {
    const fresh = { count: 0, resetAt: now + WINDOW_MS }
    failures.set(key, fresh)
    return fresh
  }
  return item
}

export function loginBlocked(ip: string, username: string) {
  return bucket(`ip:${ip}`).count >= MAX_PER_KEY
    || bucket(`user:${username.toLowerCase()}`).count >= MAX_PER_KEY
    || bucket('global').count >= MAX_GLOBAL
}

export function recordLoginFailure(ip: string, username: string) {
  bucket(`ip:${ip}`).count++
  bucket(`user:${username.toLowerCase()}`).count++
  bucket('global').count++
}
