// Token endpoint: authorization_code (+PKCE) dan refresh_token.
import { getHeader, readBody, setResponseHeader } from 'h3'
import { assertMcpEnabled, clientIp, mcpResourceUrl, setMcpCors } from '../../utils/mcp/config'
import { catatLogMcp } from '../../utils/mcp/log'
import { ACCESS_TTL_MS, REFRESH_TTL_MS, allowedMcpUser, oauthError, versiCocok } from '../../utils/mcp/oauth'
import {
  clientFingerprint,
  consumeCode,
  decodeToken,
  encodeToken,
  pkceMatches,
  randomId,
  verifyClientSecret,
  type AccessPayload,
  type ClientPayload,
  type CodePayload
} from '../../utils/mcp/tokens'

function clientCredentials(event: Parameters<typeof getHeader>[0], body: Record<string, string>) {
  const basic = /^Basic\s+(.+)$/i.exec(getHeader(event, 'authorization') || '')
  if (basic) {
    const decoded = Buffer.from(basic[1]!, 'base64').toString()
    const index = decoded.indexOf(':')
    return {
      clientId: decodeURIComponent(decoded.slice(0, index)),
      clientSecret: decodeURIComponent(decoded.slice(index + 1))
    }
  }
  return { clientId: body.client_id || '', clientSecret: body.client_secret || '' }
}

export default defineEventHandler(async (event) => {
  await assertMcpEnabled()
  setMcpCors(event)
  if (event.method === 'OPTIONS') return ''
  if (event.method !== 'POST') return oauthError(event, 405, 'invalid_request', 'Gunakan POST')
  setResponseHeader(event, 'Cache-Control', 'no-store')

  const body = (await readBody<Record<string, string>>(event).catch(() => null)) || {}
  const { clientId, clientSecret } = clientCredentials(event, body)
  const client = decodeToken<ClientPayload>(clientId, 'client')
  if (!client) return oauthError(event, 401, 'invalid_client', 'Client tidak dikenal')
  if (client.a !== 'none' && !verifyClientSecret(clientId, clientSecret)) {
    return oauthError(event, 401, 'invalid_client', 'Client secret salah')
  }
  const fingerprint = clientFingerprint(clientId)
  const resource = mcpResourceUrl(event)

  let username: string
  let namaKlien = client.n
  if (body.grant_type === 'authorization_code') {
    const code = decodeToken<CodePayload>(body.code, 'code')
    if (!code || code.c !== fingerprint) return oauthError(event, 400, 'invalid_grant', 'Kode otorisasi tidak valid atau kedaluwarsa')
    if (code.r !== body.redirect_uri) return oauthError(event, 400, 'invalid_grant', 'redirect_uri tidak cocok')
    if (!pkceMatches(body.code_verifier || '', code.ch)) return oauthError(event, 400, 'invalid_grant', 'PKCE code_verifier salah')
    if (!consumeCode(code.j, code.exp)) return oauthError(event, 400, 'invalid_grant', 'Kode otorisasi sudah dipakai')
    username = code.u
    namaKlien = code.n || client.n
  } else if (body.grant_type === 'refresh_token') {
    const refresh = decodeToken<AccessPayload>(body.refresh_token, 'refresh')
    if (!refresh || refresh.c !== fingerprint || refresh.res !== resource) {
      return oauthError(event, 400, 'invalid_grant', 'Refresh token tidak valid atau kedaluwarsa')
    }
    username = refresh.u
    namaKlien = refresh.n || client.n
    const cek = await allowedMcpUser(username)
    if (cek && !versiCocok(refresh.v, cek.versi)) {
      await catatLogMcp({ jenis: 'TOKEN', username, klien: namaKlien, ok: false, pesan: 'Refresh token sudah dicabut dari halaman admin', ip: clientIp(event) })
      return oauthError(event, 400, 'invalid_grant', 'Akses connector sudah dicabut; hubungkan ulang')
    }
  } else {
    return oauthError(event, 400, 'unsupported_grant_type', 'grant_type tidak didukung')
  }

  // Dicek ulang setiap kali token diterbitkan: user yang dinonaktifkan atau
  // dikeluarkan dari daftar akses MCP tidak bisa memperpanjang akses.
  const pengguna = await allowedMcpUser(username)
  if (!pengguna) {
    await catatLogMcp({ jenis: 'TOKEN', username, klien: namaKlien, ok: false, pesan: 'Akun tidak diizinkan memakai connector', ip: clientIp(event) })
    return oauthError(event, 400, 'invalid_grant', 'Akun tidak diizinkan memakai connector MOAMS')
  }

  const now = Date.now()
  const base = { u: pengguna.user.username, c: fingerprint, res: resource, v: pengguna.versi, n: namaKlien }
  // Perpanjangan token (refresh) terjadi tiap jam; cukup dicatat yang pertama (authorization_code).
  if (body.grant_type === 'authorization_code') {
    await catatLogMcp({ jenis: 'TOKEN', username: pengguna.user.username, klien: namaKlien, pesan: 'Token diterbitkan (koneksi baru)', ip: clientIp(event) })
  }
  return {
    access_token: encodeToken({ t: 'access', ...base, exp: now + ACCESS_TTL_MS, j: randomId() }),
    token_type: 'Bearer',
    expires_in: Math.floor(ACCESS_TTL_MS / 1000),
    refresh_token: encodeToken({ t: 'refresh', ...base, exp: now + REFRESH_TTL_MS, j: randomId() }),
    scope: 'moams'
  }
})
