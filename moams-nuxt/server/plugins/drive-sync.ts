import { driveEnabled } from '../utils/google-drive'
import { syncDrive } from '../utils/drive-sync'

// Saat server menyala, dokumen yang tertunda (mis. server sempat mati sebelum
// terkirim) langsung dikirim tanpa menunggu jadwal 5 menit berikutnya.
export default defineNitroPlugin(() => {
  if (!driveEnabled()) {
    console.warn('[drive] Google Drive belum dikonfigurasi; dokumen unggahan disimpan di server.')
    return
  }
  setTimeout(() => {
    syncDrive()
      .then((result) => {
        if (!result.ok) console.error(`[drive] [start] ${result.failed} gagal: ${result.errors.at(-1)}`)
        else if (result.uploaded || result.trashed) console.info(`[drive] [start] ${result.uploaded} terkirim, ${result.trashed} dibuang ke Sampah`)
      })
      .catch(error => console.error('[drive] [start] gagal:', error?.message || error))
  }, 8000)
})
