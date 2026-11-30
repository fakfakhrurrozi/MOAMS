// Unduh berkas lewat tautan bertanda tangan dari MCP (dokumen / DOCX Laporan
// Kecelakaan Kapal), tanpa perlu login di browser. Berlaku 60 menit dan batal
// bila akses MCP pemiliknya dicabut.
import { getQuery, getRouterParam, sendRedirect, setResponseHeader } from 'h3'
import { sessionCookieHeader } from '../../utils/auth'
import { assertMcpEnabled, clientIp } from '../../utils/mcp/config'
import { catatLogMcp } from '../../utils/mcp/log'
import { penggunaTautan } from '../../utils/mcp/tautan'
import { decodeToken, type BerkasPayload } from '../../utils/mcp/tokens'

export default defineEventHandler(async (event) => {
  await assertMcpEnabled()
  const payload = decodeToken<BerkasPayload>(getRouterParam(event, 'token'), 'berkas')
  if (!payload) throw createError({ statusCode: 410, statusMessage: 'Tautan unduh tidak valid atau sudah kedaluwarsa. Minta tautan baru lewat Claude/ChatGPT.' })
  const pengguna = await penggunaTautan(payload, false)
  if (!pengguna) throw createError({ statusCode: 403, statusMessage: 'Akses MCP pemilik tautan sudah dicabut.' })

  const file = String(getQuery(event).file || '').trim()
  const path = payload.jenis === 'LAPORAN_KAPAL'
    ? `/api/insiden/laporan/${encodeURIComponent(payload.id)}/unduh`
    : `/api/files/${encodeURIComponent(payload.id)}${file ? `?file=${encodeURIComponent(file)}` : ''}`
  const port = process.env.NITRO_PORT || process.env.PORT || '3000'
  const response = await fetch(`http://127.0.0.1:${port}${path}`, {
    headers: { cookie: sessionCookieHeader(event, pengguna.user.username) },
    redirect: 'manual'
  })
  const dasar = { jenis: 'UNDUH' as const, username: pengguna.user.username, klien: payload.n || '', tool: payload.jenis, argumen: payload.id, ip: clientIp(event) }
  if (response.status >= 300 && response.status < 400 && response.headers.get('location')) {
    await catatLogMcp({ ...dasar, pesan: 'Diarahkan ke Google Drive' })
    return sendRedirect(event, response.headers.get('location')!, 302)
  }
  if (!response.ok) {
    await catatLogMcp({ ...dasar, ok: false, pesan: `HTTP ${response.status}` })
    throw createError({ statusCode: response.status, statusMessage: 'Berkas tidak dapat diambil.' })
  }
  for (const header of ['content-type', 'content-disposition']) {
    const value = response.headers.get(header)
    if (value) setResponseHeader(event, header, value)
  }
  setResponseHeader(event, 'Cache-Control', 'private, no-store')
  await catatLogMcp(dasar)
  return Buffer.from(await response.arrayBuffer())
})
