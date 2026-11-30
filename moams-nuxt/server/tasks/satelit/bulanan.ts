import { picuJobSatelit } from '../../utils/satelit'

// Hanya memicu; layanan membalas 202 dan bekerja di latar (PL-21).
export default defineTask({
  meta: { name: 'satelit:bulanan', description: 'Memicu finalisasi bulanan produk satelit' },
  async run() {
    return { result: await picuJobSatelit('bulanan') }
  }
})
