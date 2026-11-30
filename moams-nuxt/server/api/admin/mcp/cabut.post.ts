// Cabut token MCP: satu user (username) atau semua koneksi. Klien harus
// menghubungkan ulang (login MOAMS lagi). Tautan unggah/unduh ikut batal.
import { readBody } from 'h3'
import { requireSuperadmin } from '../../../utils/auth'
import { clientIp } from '../../../utils/mcp/config'
import { catatLogMcp } from '../../../utils/mcp/log'
import { simpanPengaturanMcp } from '../../../utils/mcp/pengaturan'

export default defineEventHandler(async (event) => {
  const admin = await requireSuperadmin(event)
  const body = await readBody<{ username?: string }>(event).catch(() => ({} as { username?: string }))
  const username = String(body?.username || '').trim()
  await simpanPengaturanMcp((isi) => {
    if (username) isi.versiPengguna[username] = (isi.versiPengguna[username] || 0) + 1
    else isi.versiToken += 1
  }, admin.username)
  await catatLogMcp({
    jenis: 'ADMIN', username: admin.username, tool: 'cabut', aksi: username || 'semua', ip: clientIp(event),
    pesan: username ? `Semua koneksi MCP milik ${username} dicabut` : 'Semua koneksi MCP dicabut'
  })
  return { ok: true }
})
