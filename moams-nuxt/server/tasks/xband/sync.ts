import { syncXband } from '../../utils/xband-sync'

export default defineTask({
  meta: {
    name: 'xband:sync',
    description: 'Menyimpan laporan X-Band per jam dan harian dari API monitoring'
  },
  async run() {
    const result = await syncXband({ trigger: 'jadwal' })
    return { result }
  }
})
