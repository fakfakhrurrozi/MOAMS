import { syncAwsMaritim } from '../utils/aws-maritim'
import type { ReportSyncResult } from '../utils/report-sync'
import { syncXband } from '../utils/xband-sync'

// Menyimpan laporan X-Band dan AWS Maritim segera setelah server menyala,
// supaya halamannya tidak kosong sampai jadwal berikutnya.
export default defineNitroPlugin(() => {
  if (String(useRuntimeConfig().reportSyncOnStart) === 'false') return
  const catat = (nama: string) => (result: ReportSyncResult) => {
    if (result.ok) console.info(`[${nama}] [${result.trigger}] laporan jam ${result.hourStart}, ${result.stored} disimpan, ${result.inserted} baru, ${result.pruned} dihapus (${result.durationMs} ms)`)
    else console.error(`[${nama}] gagal: ${result.error}`)
  }
  setTimeout(() => {
    syncXband({ trigger: 'start' }).then(catat('xband')).catch(error => console.error('[xband] gagal:', error))
    syncAwsMaritim({ trigger: 'start' }).then(catat('aws-maritim')).catch(error => console.error('[aws-maritim] gagal:', error))
  }, 6000)
})
