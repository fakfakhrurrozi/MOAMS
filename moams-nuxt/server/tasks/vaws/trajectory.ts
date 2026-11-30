import { syncVawsTrajectory } from '../../utils/vaws-sync'

export default defineTask({
  meta: {
    name: 'vaws:trajectory',
    description: 'Sinkronisasi trajectory VAWS dari Elasticsearch dan menghapus data di luar masa simpan'
  },
  async run() {
    const result = await syncVawsTrajectory({ trigger: 'jadwal' })
    return { result }
  }
})
