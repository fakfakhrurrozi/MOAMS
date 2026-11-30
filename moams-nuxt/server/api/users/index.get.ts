import { requireSuperadmin } from '../../utils/auth'
import { readData } from '../../utils/store'

export default defineEventHandler(async (event) => {
  await requireSuperadmin(event)
  const data = await readData()
  return data.users
    .map(({ username, name, role, active, createdAt }) => ({ username, name, role, active, createdAt }))
    .sort((a, b) => a.name.localeCompare(b.name, 'id'))
})

