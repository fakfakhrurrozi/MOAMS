import { readBody } from 'h3'
import { requireSuperadmin } from '../../utils/auth'
import { hashPassword } from '../../utils/passwords'
import { readData, writeData } from '../../utils/store'
import { peranSah } from '~~/shared/peran'
import type { UserCredential } from '../../utils/types'

export default defineEventHandler(async (event) => {
  await requireSuperadmin(event)
  const body = await readBody<{ username?: string; name?: string; password?: string; role?: string }>(event)
  const username = body.username?.trim().toLowerCase() || ''
  const name = body.name?.trim() || ''
  const password = body.password || ''
  const role = body.role === 'MEMBER' ? 'ADMIN' : (body.role || 'TEKNISI')

  if (!/^[a-z0-9._-]{3,40}$/.test(username)) {
    throw createError({ statusCode: 400, statusMessage: 'Username harus 3-40 karakter dan hanya boleh berisi huruf kecil, angka, titik, garis bawah, atau tanda hubung' })
  }
  if (name.length < 3 || name.length > 100) {
    throw createError({ statusCode: 400, statusMessage: 'Nama harus terdiri dari 3-100 karakter' })
  }
  if (password.length < 8) {
    throw createError({ statusCode: 400, statusMessage: 'Password minimal 8 karakter' })
  }
  if (!peranSah(role)) {
    throw createError({ statusCode: 400, statusMessage: 'Role tidak valid' })
  }

  const data = await readData()
  if (data.users.some((user) => user.username.toLowerCase() === username)) {
    throw createError({ statusCode: 409, statusMessage: 'Username sudah digunakan' })
  }

  const user: UserCredential = {
    username,
    name,
    role,
    active: true,
    createdAt: new Date().toISOString(),
    passwordHash: hashPassword(password)
  }
  data.users.push(user)
  await writeData(data)
  return { username, name, role, active: true, createdAt: user.createdAt }
})
