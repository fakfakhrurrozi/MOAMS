import { picuJobSatelit } from '../../utils/satelit'

// Hanya memicu; layanan membalas 202 dan bekerja di latar (PL-21).
export default defineTask({
  meta: { name: 'satelit:harian', description: 'Memicu pemrosesan harian produk satelit (layanan-satelit)' },
  async run() {
    return { result: await picuJobSatelit('harian') }
  }
})
