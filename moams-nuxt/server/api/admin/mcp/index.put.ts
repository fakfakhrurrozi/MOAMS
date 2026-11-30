// Simpan pengaturan MCP dari halaman admin.
import { readBody } from 'h3'
import { requireSuperadmin } from '../../../utils/auth'
import { clientIp } from '../../../utils/mcp/config'
import { catatLogMcp } from '../../../utils/mcp/log'
import { BATAS_MASSAL_MAKS, simpanPengaturanMcp, type AksesPenggunaMcp, type TingkatMcp } from '../../../utils/mcp/pengaturan'
import { readData } from '../../../utils/store'

const TINGKAT: TingkatMcp[] = ['BACA', 'TULIS', 'PENUH']

export default defineEventHandler(async (event) => {
  const admin = await requireSuperadmin(event)
  const body = await readBody<any>(event)
  const data = await readData()

  const pengguna: AksesPenggunaMcp[] = []
  for (const item of Array.isArray(body?.pengguna) ? body.pengguna : []) {
    const username = String(item?.username || '').trim()
    if (!username) continue
    if (!data.users.some(user => user.username === username)) throw createError({ statusCode: 400, statusMessage: `User ${username} tidak ada di MOAMS` })
    if (pengguna.some(p => p.username === username)) continue
    const tingkat = TINGKAT.includes(item.tingkat) ? item.tingkat : 'BACA'
    pengguna.push({
      username, tingkat, aktif: item.aktif !== false,
      ditambahkanOleh: item.ditambahkanOleh || admin.username,
      ditambahkanPada: item.ditambahkanPada || new Date().toISOString()
    })
  }
  const redirectTambahan = (Array.isArray(body?.klien?.redirectTambahan) ? body.klien.redirectTambahan : [])
    .map((uri: unknown) => String(uri || '').trim()).filter(Boolean)
  for (const uri of redirectTambahan) {
    let url: URL
    try { url = new URL(uri) } catch { throw createError({ statusCode: 400, statusMessage: `Redirect URI tidak valid: ${uri}` }) }
    if (url.protocol !== 'https:') throw createError({ statusCode: 400, statusMessage: `Redirect URI harus https: ${uri}` })
  }
  const batasMassal = Math.min(Math.max(Math.round(Number(body?.batasMassal) || 50), 1), BATAS_MASSAL_MAKS)
  const simpanLogHari = Math.min(Math.max(Math.round(Number(body?.simpanLogHari) || 180), 30), 730)

  const hasil = await simpanPengaturanMcp((isi) => {
    isi.aktif = body?.aktif !== false
    isi.pengguna = pengguna
    isi.klien = { claude: body?.klien?.claude !== false, chatgpt: Boolean(body?.klien?.chatgpt), redirectTambahan: [...new Set(redirectTambahan)] as string[] }
    isi.batasMassal = batasMassal
    isi.simpanLogHari = simpanLogHari
  }, admin.username)

  await catatLogMcp({
    jenis: 'ADMIN', username: admin.username, tool: 'pengaturan', aksi: 'simpan', ip: clientIp(event),
    pesan: `MCP ${hasil.aktif ? 'aktif' : 'nonaktif'}; ${pengguna.map(p => `${p.username}=${p.tingkat}${p.aktif ? '' : '(off)'}`).join(', ') || 'tanpa user'}; Claude ${hasil.klien.claude ? 'ya' : 'tidak'}, ChatGPT ${hasil.klien.chatgpt ? 'ya' : 'tidak'}; batas massal ${batasMassal}`
  })
  return { ok: true }
})
