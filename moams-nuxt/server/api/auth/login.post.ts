import { readBody, setResponseHeader } from 'h3'
import { readData } from '../../utils/store'
import { setSession } from '../../utils/auth'
import { verifyPassword } from '../../utils/passwords'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  const body = await readBody<{ username?: string; password?: string }>(event)
  const data = await readData()
  const user = data.users.find((item) => item.username === body.username)

  if (!user || !user.active || !verifyPassword(body.password || '', user.passwordHash, user.password)) {
    throw createError({ statusCode: 401, statusMessage: 'Username atau password tidak sesuai' })
  }

  setSession(event, user.username)
  return {
    username: user.username,
    name: user.name,
    role: user.role
  }
})
