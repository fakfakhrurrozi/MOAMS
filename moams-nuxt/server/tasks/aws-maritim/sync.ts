import { syncAwsMaritim } from '../../utils/aws-maritim'

export default defineTask({
  meta: {
    name: 'aws-maritim:sync',
    description: 'Menyimpan laporan AWS Maritim per jam dan harian dari API monitoring'
  },
  async run() {
    const result = await syncAwsMaritim({ trigger: 'jadwal' })
    return { result }
  }
})
