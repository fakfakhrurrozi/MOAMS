// Halaman izin connector: login dengan akun MOAMS, lalu kembali ke Claude
// membawa kode otorisasi. Dirender langsung sebagai HTML (bukan halaman Vue)
// agar tidak menyentuh router/middleware aplikasi.
import { getQuery, readBody, sendRedirect, setResponseHeaders, setResponseStatus } from 'h3'
import type { H3Event } from 'h3'
import { readData } from '../../utils/store'
import { verifyPassword } from '../../utils/passwords'
import { assertMcpEnabled, clientIp, mcpResourceUrl, namaKlienDariRedirect, publicBaseUrl } from '../../utils/mcp/config'
import { catatLogMcp } from '../../utils/mcp/log'
import { CODE_TTL_MS, allowedMcpUser, loginBlocked, recordLoginFailure, resolveClient } from '../../utils/mcp/oauth'
import { clientFingerprint, encodeToken, randomId } from '../../utils/mcp/tokens'

const PARAMS = ['response_type', 'client_id', 'redirect_uri', 'code_challenge', 'code_challenge_method', 'state', 'scope', 'resource'] as const
type Params = Partial<Record<typeof PARAMS[number], string>>

const escape = (value: string) => value.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]!))

function page(event: H3Event, body: string, status = 200) {
  setResponseStatus(event, status)
  setResponseHeaders(event, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'"
  })
  return `<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Izinkan akses MOAMS</title><style>
body{font-family:system-ui,Segoe UI,Arial,sans-serif;background:#eef3f8;margin:0;display:flex;min-height:100vh;align-items:center;justify-content:center;color:#0f172a}
.card{background:#fff;border-radius:12px;box-shadow:0 4px 24px rgba(15,23,42,.12);padding:28px;max-width:380px;width:calc(100% - 32px)}
h1{font-size:20px;margin:0 0 6px}p{font-size:14px;line-height:1.5;color:#334155}
label{display:block;font-size:13px;font-weight:600;margin:14px 0 4px}
input{width:100%;box-sizing:border-box;padding:10px;border:1px solid #cbd5e1;border-radius:8px;font-size:15px}
button{margin-top:18px;width:100%;padding:11px;border:0;border-radius:8px;background:#0b5394;color:#fff;font-size:15px;font-weight:600;cursor:pointer}
.err{background:#fee2e2;color:#991b1b;padding:10px;border-radius:8px;font-size:13px}.muted{font-size:12px;color:#64748b}
</style></head><body><div class="card">${body}</div></body></html>`
}

function errorPage(event: H3Event, message: string, status = 400) {
  return page(event, `<h1>Tidak dapat melanjutkan</h1><p class="err">${escape(message)}</p>`, status)
}

async function validate(event: H3Event, params: Params) {
  if (params.response_type !== 'code') return { error: 'response_type harus "code".' }
  const resolved = await resolveClient(params.client_id, params.redirect_uri)
  if ('error' in resolved) return { error: resolved.error }
  if (!params.code_challenge || params.code_challenge_method !== 'S256') return { error: 'PKCE (S256) wajib.' }
  if (params.resource && params.resource.replace(/\/+$/, '') !== mcpResourceUrl(event)) return { error: 'Resource tidak sesuai dengan server MOAMS ini.' }
  return { client: resolved.client }
}

function form(event: H3Event, params: Params, clientName: string, error = '', username = '') {
  const hidden = PARAMS.filter(key => params[key]).map(key => `<input type="hidden" name="${key}" value="${escape(params[key]!)}">`).join('')
  return page(event, `<h1>Izinkan akses MOAMS</h1>
<p><b>${escape(clientName)}</b> meminta akses ke MOAMS atas nama akun Anda. Setelah diizinkan, aplikasi tersebut dapat melihat dan mengubah data sesuai hak akses akun Anda.</p>
${error ? `<p class="err">${escape(error)}</p>` : ''}
<form method="post" action="/oauth/authorize" autocomplete="on">${hidden}
<label for="u">Username MOAMS</label><input id="u" name="username" value="${escape(username)}" autocomplete="username" required autofocus>
<label for="p">Password</label><input id="p" name="password" type="password" autocomplete="current-password" required>
<button type="submit">Masuk &amp; Izinkan</button></form>
<p class="muted">Hanya akun yang terdaftar untuk connector yang dapat diizinkan. Akses dapat dicabut oleh administrator MOAMS.</p>`)
}

export default defineEventHandler(async (event) => {
  await assertMcpEnabled()
  if (event.method === 'GET') {
    const query = getQuery(event)
    const params = Object.fromEntries(PARAMS.map(key => [key, query[key] === undefined ? undefined : String(query[key])])) as Params
    const checked = await validate(event, params)
    if ('error' in checked) {
      await catatLogMcp({ jenis: 'TOLAK', tool: 'oauth/authorize', ok: false, pesan: checked.error!, ip: clientIp(event), argumen: params.redirect_uri || '' })
      return errorPage(event, checked.error!)
    }
    return form(event, params, checked.client!.n)
  }
  if (event.method !== 'POST') return errorPage(event, 'Metode tidak didukung.', 405)

  const body = (await readBody<Record<string, string>>(event).catch(() => null)) || {}
  const params = Object.fromEntries(PARAMS.map(key => [key, body[key]])) as Params
  const checked = await validate(event, params)
  if ('error' in checked) return errorPage(event, checked.error!)
  const client = checked.client!
  const namaKlien = namaKlienDariRedirect(params.redirect_uri!) || client.n
  const username = String(body.username || '').trim()
  const ip = clientIp(event)

  if (loginBlocked(ip, username)) {
    await catatLogMcp({ jenis: 'LOGIN', username, klien: namaKlien, ok: false, pesan: 'Diblokir sementara (terlalu banyak percobaan gagal)', ip })
    return form(event, params, client.n, 'Terlalu banyak percobaan gagal. Coba lagi 15 menit lagi.', username)
  }
  const data = await readData()
  const user = data.users.find(item => item.username === username)
  const passwordOk = Boolean(user && user.active && verifyPassword(String(body.password || ''), user.passwordHash, user.password))
  if (!passwordOk) {
    recordLoginFailure(ip, username)
    await catatLogMcp({ jenis: 'LOGIN', username, klien: namaKlien, ok: false, pesan: 'Username atau password salah', ip })
    return form(event, params, client.n, 'Username atau password tidak sesuai.', username)
  }
  if (!(await allowedMcpUser(user!.username))) {
    recordLoginFailure(ip, username)
    await catatLogMcp({ jenis: 'LOGIN', username, klien: namaKlien, ok: false, pesan: 'Akun tidak terdaftar/aktif di Admin → MCP Connector', ip })
    return form(event, params, client.n, 'Akun ini belum diizinkan memakai connector MOAMS. Minta Superadmin menambahkannya di Admin → MCP Connector.', username)
  }

  const code = encodeToken({
    t: 'code',
    u: user!.username,
    c: clientFingerprint(params.client_id!),
    r: params.redirect_uri!,
    ch: params.code_challenge!,
    res: mcpResourceUrl(event),
    exp: Date.now() + CODE_TTL_MS,
    j: randomId(),
    n: namaKlien
  })
  await catatLogMcp({ jenis: 'IZIN', username: user!.username, klien: namaKlien, pesan: `Akses diizinkan untuk client "${client.n}"`, ip })
  const target = new URL(params.redirect_uri!)
  target.searchParams.set('code', code)
  if (params.state) target.searchParams.set('state', params.state)
  // RFC 9207: issuer identik dengan metadata `issuer`.
  target.searchParams.set('iss', publicBaseUrl(event))
  return sendRedirect(event, target.toString(), 302)
})
