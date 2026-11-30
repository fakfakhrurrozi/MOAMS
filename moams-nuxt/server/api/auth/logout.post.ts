import { clearMoamsSession } from '../../utils/auth'

export default defineEventHandler((event) => {
  clearMoamsSession(event)
  return { ok: true }
})
