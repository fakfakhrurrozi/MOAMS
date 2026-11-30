import { picuJobSatelit } from '../../utils/satelit'

// Hanya memicu; layanan membalas 202 dan bekerja di latar (PL-21).
export default defineTask({
  meta: { name: 'satelit:retensi', description: 'Memicu pembersihan data satelit lama' },
  async run() {
    return { result: await picuJobSatelit('retensi') }
  }
})
