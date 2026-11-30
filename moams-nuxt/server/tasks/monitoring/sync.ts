import { dailySyncDue } from '../../../shared/monitoring-schedule'
import { syncMonitoringSnapshot } from '../../utils/monitoring'
import { readData } from '../../utils/store'

export default defineTask({
  meta: {
    name: 'monitoring:sync',
    description: 'Sinkronisasi status aloptama dari BMKG Monitoring API'
  },
  async run() {
    const data = await readData()
    if (!dailySyncDue(data.monitoring?.syncedAt)) {
      return { result: { skipped: true, syncedAt: data.monitoring?.syncedAt } }
    }
    const snapshot = await syncMonitoringSnapshot()
    return { result: { syncedAt: snapshot.syncedAt, stations: snapshot.stations.length, issues: snapshot.topIssues.length } }
  }
})
