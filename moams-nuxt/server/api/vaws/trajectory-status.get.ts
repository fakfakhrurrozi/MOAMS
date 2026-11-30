import { requireUser } from '../../utils/auth'
import { trajectorySyncRunning } from '../../utils/vaws-sync'
import { readTrajectorySyncState, trajectoryRetentionDays, trajectoryStats } from '../../utils/vaws-trajectory'

export default defineEventHandler(async (event) => {
  await requireUser(event)
  const [stats, state] = await Promise.all([trajectoryStats(), readTrajectorySyncState()])
  return {
    retentionDays: trajectoryRetentionDays(),
    running: trajectorySyncRunning(),
    ...stats,
    sync: state
  }
})
