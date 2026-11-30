import { bacaHari, periksaRadar, tanggalUtc } from '../../utils/radar-monitoring'

export default defineTask({
  meta: {
    name: 'radar:periksa',
    description: 'Memeriksa ketersediaan dan isi berkas HF Radar dan X-Band (hari ini, dan kemarin bila belum tuntas)'
  },
  async run() {
    const hasil: Record<string, string> = {}
    const kemarin = tanggalUtc(-1)
    const lama = await bacaHari(kemarin)
    // Berkas kemarin masih bisa menyusul sampai sekitar 1 jam setelah tengah malam UTC.
    const jamUtc = new Date().getUTCHours()
    const tanggal = [tanggalUtc(), ...(!lama || !lama.selesai || jamUtc < 3 ? [kemarin] : [])]
    for (const t of tanggal) {
      try {
        const r = await periksaRadar(t)
        hasil[t] = `${r.statistik?.dibuka ?? 0} dibuka, ${r.statistik?.antre ?? 0} antre`
      } catch (error: any) {
        hasil[t] = `gagal: ${error?.statusMessage || error?.message}`
      }
    }
    return { result: hasil }
  }
})
