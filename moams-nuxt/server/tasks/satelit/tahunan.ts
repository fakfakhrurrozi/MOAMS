import { picuJobSatelit } from '../../utils/satelit'

// Hanya memicu; layanan membalas 202 dan bekerja di latar (PL-21).
export default defineTask({
  meta: { name: 'satelit:tahunan', description: 'Memicu rata-rata tahunan dan tren SST' },
  async run() {
    return { result: await picuJobSatelit('tahunan') }
  }
})
