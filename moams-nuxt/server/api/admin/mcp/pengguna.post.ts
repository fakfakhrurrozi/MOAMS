// Menambah atau mengeluarkan satu pengguna MCP dan langsung menyimpannya.
// Sebelumnya tombol Tambah hanya mengubah formulir di layar, sehingga pengguna hilang
// bila halaman dimuat ulang sebelum tombol Simpan ditekan.
import { readBody } from 'h3'
import { requireSuperadmin } from '../../../utils/auth'
import { clientIp } from '../../../utils/mcp/config'
import { catatLogMcp } from '../../../utils/mcp/log'
import { simpanPengaturanMcp, type TingkatMcp } from '../../../utils/mcp/pengaturan'
import { readData } from '../../../utils/store'

const TINGKAT: TingkatMcp[] = ['BACA', 'TULIS', 'PENUH']

export default defineEventHandler(async (event) => {
  const admin = await requireSuperadmin(event)
  const body = await readBody<{ username?: string, aksi?: string, tingkat?: string }>(event).catch(() => ({} as any))
  const username = String(body?.username || '').trim()
  const aksi = body?.aksi === 'keluarkan' ? 'keluarkan' : 'tambah'
  if (!username) throw createError({ statusCode: 400, statusMessage: 'Pilih pengguna MOAMS terlebih dahulu' })

  const data = await readData()
  const user = data.users.find(item => item.username === username)
  if (aksi === 'tambah' && !user) throw createError({ statusCode: 400, statusMessage: `Pengguna ${username} tidak ada di MOAMS` })
  if (aksi === 'tambah' && user && !user.active) throw createError({ statusCode: 400, statusMessage: `Akun ${username} sedang nonaktif; aktifkan dulu di halaman Pengguna` })

  // Bawaan: Public hanya baca, peran lain baca & tulis. Penuh harus dipilih sengaja lewat tabel.
  const tingkatMinta = TINGKAT.includes(body?.tingkat as TingkatMcp) ? body!.tingkat as TingkatMcp : null
  const tingkat: TingkatMcp = tingkatMinta || (user?.role === 'PUBLIC' ? 'BACA' : 'TULIS')
  let entri: any = null
  await simpanPengaturanMcp((isi) => {
    if (aksi === 'keluarkan') {
      isi.pengguna = isi.pengguna.filter(item => item.username !== username)
      return
    }
    const lama = isi.pengguna.find(item => item.username === username)
    if (lama) {
      lama.aktif = true
      entri = lama
      return
    }
    entri = { username, tingkat, aktif: true, ditambahkanOleh: admin.username, ditambahkanPada: new Date().toISOString() }
    isi.pengguna.push(entri)
  }, admin.username)

  await catatLogMcp({
    jenis: 'ADMIN', username: admin.username, tool: 'pengaturan', aksi: aksi === 'tambah' ? 'tambah-pengguna' : 'keluarkan-pengguna', ip: clientIp(event),
    pesan: aksi === 'tambah' ? `${username} ditambahkan ke MCP (${entri?.tingkat})` : `${username} dikeluarkan dari MCP`
  })
  return { ok: true, aksi, pengguna: entri }
})
