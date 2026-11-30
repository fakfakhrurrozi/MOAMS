// Hapus akun pengguna (khusus Superadmin). Catatan yang pernah dibuat pengguna ini tetap ada;
// hanya akun dan akses MCP-nya yang dihapus.
import { requireSuperadmin } from '../../utils/auth'
import { bacaPengaturanMcp, simpanPengaturanMcp } from '../../utils/mcp/pengaturan'
import { readData, writeData } from '../../utils/store'

export default defineEventHandler(async (event) => {
  const currentUser = await requireSuperadmin(event)
  const username = getRouterParam(event, 'username') || ''
  const data = await readData()
  const target = data.users.find(user => user.username === username)
  if (!target) throw createError({ statusCode: 404, statusMessage: 'Pengguna tidak ditemukan' })
  if (target.username === currentUser.username) {
    throw createError({ statusCode: 400, statusMessage: 'Superadmin tidak dapat menghapus akunnya sendiri' })
  }
  if (target.role === 'SUPERADMIN' && data.users.filter(user => user.role === 'SUPERADMIN' && user.active && user.username !== username).length === 0) {
    throw createError({ statusCode: 400, statusMessage: 'Sistem harus memiliki minimal satu Superadmin aktif' })
  }

  data.users = data.users.filter(user => user.username !== username)
  await writeData(data)

  const mcp = await bacaPengaturanMcp().catch(() => null)
  if (mcp?.pengguna.some(item => item.username === username)) {
    await simpanPengaturanMcp(isi => { isi.pengguna = isi.pengguna.filter(item => item.username !== username) }, currentUser.username).catch(() => undefined)
  }
  console.info(`[pengguna] ${username} dihapus oleh ${currentUser.username}`)
  return { ok: true, username }
})
