import { requireUser } from '../../../../utils/auth'
import { ambilNarasi } from '../../../../utils/insiden-laporan'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  return await ambilNarasi(getRouterParam(event, 'runId') || '', user.name || user.username)
})
