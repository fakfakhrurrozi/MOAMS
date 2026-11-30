import { readBody } from 'h3'
import { requireSuperadmin } from '../../utils/auth'
import { hashPassword } from '../../utils/passwords'
import { readData, writeData } from '../../utils/store'
import { peranSah } from '~~/shared/peran'

export default defineEventHandler(async (event) => {
  const currentUser = await requireSuperadmin(event)
  const username = getRouterParam(event, 'username') || ''
  const body = await readBody<{ name?: string; password?: string; role?: string; active?: boolean }>(event)
  const data = await readData()
  const index = data.users.findIndex((user) => user.username === username)
  if (index === -1) throw createError({ statusCode: 404, statusMessage: 'Pengguna tidak ditemukan' })

  const target = data.users[index]!
  const nextRole = body.role === 'MEMBER' ? 'ADMIN' : (body.role || target.role)
  const nextActive = typeof body.active === 'boolean' ? body.active : target.active
  if (!peranSah(nextRole)) {
    throw createError({ statusCode: 400, statusMessage: 'Role tidak valid' })
  }
  if (target.username === currentUser.username && (nextRole !== 'SUPERADMIN' || !nextActive)) {
    throw createError({ statusCode: 400, statusMessage: 'Superadmin tidak dapat menurunkan role atau menonaktifkan akunnya sendiri' })
  }

  const activeSuperadmins = data.users.filter((user) => user.role === 'SUPERADMIN' && user.active).length
  if (target.role === 'SUPERADMIN' && target.active && (nextRole !== 'SUPERADMIN' || !nextActive) && activeSuperadmins <= 1) {
    throw createError({ statusCode: 400, statusMessage: 'Sistem harus memiliki minimal satu Superadmin aktif' })
  }

  const name = body.name?.trim()
  if (name && (name.length < 3 || name.length > 100)) {
    throw createError({ statusCode: 400, statusMessage: 'Nama harus terdiri dari 3-100 karakter' })
  }
  if (body.password != null && body.password.length < 8) {
    throw createError({ statusCode: 400, statusMessage: 'Password minimal 8 karakter' })
  }

  data.users[index] = {
    ...target,
    name: name || target.name,
    role: nextRole,
    active: nextActive,
    passwordHash: body.password ? hashPassword(body.password) : target.passwordHash,
    password: undefined
  }
  await writeData(data)
  const updated = data.users[index]!
  return { username: updated.username, name: updated.name, role: updated.role, active: updated.active, createdAt: updated.createdAt }
})
