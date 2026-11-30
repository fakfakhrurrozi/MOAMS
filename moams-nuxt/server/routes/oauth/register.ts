// Dynamic Client Registration (RFC 7591). Hanya redirect klien yang diaktifkan di
// Admin → MCP Connector (Claude, ChatGPT, atau redirect tambahan) yang diterima.
import { readBody, setResponseStatus } from 'h3'
import { assertMcpEnabled, clientIp, namaKlienDariRedirect, redirectUriAllowed, setMcpCors } from '../../utils/mcp/config'
import { catatLogMcp } from '../../utils/mcp/log'
import { oauthError } from '../../utils/mcp/oauth'
import { clientSecretFor, encodeToken, randomId, type ClientPayload } from '../../utils/mcp/tokens'

const AUTH_METHODS = ['none', 'client_secret_post', 'client_secret_basic'] as const

export default defineEventHandler(async (event) => {
  await assertMcpEnabled()
  setMcpCors(event)
  if (event.method === 'OPTIONS') return ''
  if (event.method !== 'POST') return oauthError(event, 405, 'invalid_request', 'Gunakan POST')

  const body = await readBody<Record<string, unknown>>(event).catch(() => null)
  const redirectUris = Array.isArray(body?.redirect_uris) ? body!.redirect_uris.map(String) : []
  if (!redirectUris.length || redirectUris.length > 5) {
    return oauthError(event, 400, 'invalid_redirect_uri', 'redirect_uris wajib diisi (maksimal 5)')
  }
  const rejected: string[] = []
  for (const uri of redirectUris) if (!(await redirectUriAllowed(uri))) rejected.push(uri)
  if (rejected.length) {
    await catatLogMcp({ jenis: 'KLIEN', klien: String(body?.client_name || ''), ok: false, pesan: `Registrasi ditolak, redirect tidak diizinkan: ${rejected.join(', ')}`, ip: clientIp(event) })
    return oauthError(event, 400, 'invalid_redirect_uri', 'redirect_uri tidak diizinkan oleh MOAMS')
  }
  const requested = String(body?.token_endpoint_auth_method || 'none')
  const method = (AUTH_METHODS as readonly string[]).includes(requested) ? requested as ClientPayload['a'] : 'none'
  const name = String(body?.client_name || 'MCP client').slice(0, 80)
  const issuedAt = Math.floor(Date.now() / 1000)
  const clientId = encodeToken({ t: 'client', r: redirectUris, n: name, a: method, iat: issuedAt, j: randomId() })

  await catatLogMcp({ jenis: 'KLIEN', klien: namaKlienDariRedirect(redirectUris[0]!) || name, pesan: `Client terdaftar: "${name}" (${method}) -> ${redirectUris.join(', ')}`, ip: clientIp(event) })
  setResponseStatus(event, 201)
  return {
    client_id: clientId,
    ...(method === 'none' ? {} : { client_secret: clientSecretFor(clientId), client_secret_expires_at: 0 }),
    client_id_issued_at: issuedAt,
    client_name: name,
    redirect_uris: redirectUris,
    token_endpoint_auth_method: method,
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    scope: 'moams'
  }
})
