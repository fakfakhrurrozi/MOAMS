import { syncDrive } from '../../utils/drive-sync'

export default defineTask({
  meta: {
    name: 'drive:sync',
    description: 'Kirim ulang dokumen yang belum terkirim ke Google Drive dan buang berkas yatim ke Sampah'
  },
  async run() {
    const result = await syncDrive()
    if (result.uploaded || result.failed || result.trashed) {
      const ringkas = `${result.uploaded} terkirim, ${result.failed} gagal, ${result.trashed} dibuang ke Sampah`
      if (result.ok) console.info(`[drive] ${ringkas}`)
      else console.error(`[drive] ${ringkas}: ${result.errors.at(-1)}`)
    }
    return { result }
  }
})
