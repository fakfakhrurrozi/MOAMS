// Konfigurasi MCP connector MOAMS (lihat RANCANGAN_MCP_MOAMS.md).
// Infrastruktur dari environment (saklar induk, secret, URL publik); user, tingkat
// akses, dan klien yang diizinkan diatur Superadmin di Admin → MCP Connector
// (pengaturan.ts). Tanpa NUXT_MCP_AKTIF=true seluruh endpoint /mcp, /oauth/*,
// /mcp-unggah, /mcp-berkas dan /.well-known/oauth-* menjawab 404.
import { createError, getHeader, setResponseHeaders } from 'h3'
import type { H3Event } from 'h3'
import { bacaPengaturanMcp, type PengaturanMcp } from './pengaturan'

export const CLAUDE_REDIRECTS = [
  'https://claude.ai/api/mcp/auth_callback',
  'https://claude.com/api/mcp/auth_callback'
]
/** ChatGPT: redirect tetap (server mendukung RFC 9207 `iss`) atau per callback id. */
export const CHATGPT_REDIRECT = 'https://chatgpt.com/connector_platform_oauth_redirect'
export const CHATGPT_REDIRECT_PREFIX = 'https://chatgpt.com/connector/oauth/'

const isProduction = () => process.env.NODE_ENV === 'production'

/** Saklar induk dari environment + secret. */
export function mcpInfrastrukturAktif() {
  return process.env.NUXT_MCP_AKTIF === 'true' && Boolean(mcpTokenSecret())
}

/** Aktif bila saklar induk menyala DAN tidak dimatikan dari halaman admin. */
export async function mcpEnabled() {
  if (!mcpInfrastrukturAktif()) return false
  return (await bacaPengaturanMcp()).aktif
}

export function mcpTokenSecret() {
  const secret = process.env.NUXT_MCP_TOKEN_SECRET || ''
  if (secret.length >= 32) return secret
  // Pengembangan lokal boleh tanpa secret khusus; production wajib mengisinya.
  if (!isProduction()) return `${process.env.NUXT_SESSION_SECRET || 'moams-local-session-secret'}::mcp-dev`
  return ''
}

/** Nama klien dari redirect URI, untuk log dan halaman admin. */
export function namaKlienDariRedirect(uri: string) {
  if (CLAUDE_REDIRECTS.includes(uri)) return 'Claude'
  if (uri === CHATGPT_REDIRECT || uri.startsWith(CHATGPT_REDIRECT_PREFIX)) return 'ChatGPT'
  return ''
}

export function redirectDiizinkan(pengaturan: PengaturanMcp, uri: string) {
  if (pengaturan.klien.claude && CLAUDE_REDIRECTS.includes(uri)) return true
  if (pengaturan.klien.chatgpt && (uri === CHATGPT_REDIRECT || (uri.startsWith(CHATGPT_REDIRECT_PREFIX) && /^[A-Za-z0-9_-]{1,120}$/.test(uri.slice(CHATGPT_REDIRECT_PREFIX.length))))) return true
  if (pengaturan.klien.redirectTambahan.includes(uri)) return true
  // Lokal: izinkan MCP Inspector dan klien uji di localhost.
  if (!isProduction()) {
    try {
      const url = new URL(uri)
      return url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname)
    } catch {
      return false
    }
  }
  return false
}

export async function redirectUriAllowed(uri: string) {
  return redirectDiizinkan(await bacaPengaturanMcp(), uri)
}

/** Alamat publik MOAMS, misalnya https://moams.tail1cbf2e.ts.net (tanpa garis miring akhir). */
export function publicBaseUrl(event: H3Event) {
  const configured = (process.env.NUXT_MCP_PUBLIC_URL || '').replace(/\/+$/, '')
  if (configured) return configured
  const proto = (getHeader(event, 'x-forwarded-proto') || '').split(',')[0]?.trim() || 'http'
  const host = (getHeader(event, 'x-forwarded-host') || getHeader(event, 'host') || 'localhost').split(',')[0]?.trim()
  return `${proto}://${host}`
}

export function mcpResourceUrl(event: H3Event) {
  return `${publicBaseUrl(event)}/mcp`
}

/** Hentikan permintaan dengan 404 bila MCP tidak aktif. */
export async function assertMcpEnabled() {
  if (!(await mcpEnabled())) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
}

/**
 * CORS terbuka untuk endpoint MCP/OAuth. Aman karena endpoint ini tidak memakai
 * cookie (token Bearer), dan dibutuhkan oleh klien berbasis browser seperti MCP Inspector.
 */
export function setMcpCors(event: H3Event) {
  setResponseHeaders(event, {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, Mcp-Protocol-Version, Mcp-Session-Id',
    'Access-Control-Expose-Headers': 'WWW-Authenticate, Mcp-Session-Id',
    'Access-Control-Max-Age': '600'
  })
}

export function clientIp(event: H3Event) {
  const forwarded = (getHeader(event, 'x-forwarded-for') || '').split(',')[0]?.trim()
  return forwarded || getHeader(event, 'x-real-ip') || event.node.req.socket?.remoteAddress || 'unknown'
}
