import { dailySyncDue } from '~~/shared/monitoring-schedule'
import { WIB_OFFSET_MS } from '~~/shared/monitoring-window'
import { ALERT_THRESHOLDS as T, type SourceHealth, type SystemAlert, type SystemAlertsResponse } from '~~/shared/system-alerts'
import { awsMaritimStore } from './aws-maritim'
import { driveSyncHealth, pendingDriveSummary } from './drive-sync'
import { esCredentialsConfigured, esSearchMaws } from './es-performance'
import { driveEnabled } from './google-drive'
import { monitoringSyncStatus } from './monitoring'
import type { ReportSyncState } from './report-store'
import { bacaManifest, pemicuSatelit, satelitAktif } from './satelit'
import { readData } from './store'
import { readTrajectorySyncState } from './vaws-trajectory'
import { xbandStore } from './xband-store'

/**
 * Evaluasi kesehatan setiap sumber data monitoring untuk alert pop-up dan suara.
 * Hasil di-cache 45 detik (peramban memeriksa tiap menit); pemeriksaan MAWS ke
 * Elasticsearch di-cache 5 menit.
 */

const age = (iso: string | null | undefined, now: number) => {
  const time = Date.parse(String(iso || '').replace(' ', 'T'))
  return Number.isFinite(time) ? now - time : Number.POSITIVE_INFINITY
}

const durasi = (ms: number) => {
  if (!Number.isFinite(ms)) return 'belum pernah'
  const menit = Math.round(ms / 60000)
  if (menit < 60) return `${menit} menit`
  const jam = Math.floor(menit / 60)
  if (jam < 48) return `${jam} jam ${menit % 60} menit`
  return `${Math.floor(jam / 24)} hari`
}

const host = (url: unknown) => {
  try { return new URL(String(url)).host } catch { return String(url || '-') }
}

const ringkasGalat = (message?: string | null) => {
  const text = String(message || '').replace(/\s+/g, ' ').trim()
  if (/401|unauthori/i.test(text)) return `${text.slice(0, 160)} (kredensial ditolak)`
  if (/fetch failed|ECONNREFUSED|ENOTFOUND|ETIMEDOUT|timeout|aborted|<no response>/i.test(text)) return `${text.slice(0, 160)} (server tidak merespons)`
  return text.slice(0, 200)
}

// ---------------------------------------------------------------- Monitoring API harian
async function checkMonitoring(now: number, alerts: SystemAlert[], sources: SourceHealth[]) {
  const config = useRuntimeConfig()
  const data = await readData()
  const snapshot = data.monitoring
  const status = monitoringSyncStatus()
  const wibHour = new Date(now + WIB_OFFSET_MS).getUTCHours()
  const lewatJadwal = dailySyncDue(snapshot?.syncedAt, now) && wibHour >= T.dailyGraceHourWib
  const terlaluLama = age(snapshot?.syncedAt, now) > T.dailyMaxAgeMs
  const api = host(config.monitoringApiUrl)
  let ok = true
  if (lewatJadwal || terlaluLama) {
    ok = false
    alerts.push({
      id: 'monitoring:daily',
      source: 'Monitoring API',
      severity: 'critical',
      title: 'Laporan harian Monitoring API belum masuk',
      message: `Laporan harian (status OK/NOT OK seluruh aloptama) terakhir masuk ${durasi(age(snapshot?.syncedAt, now))} lalu. `
        + (status.lastError ? `Tarikan terakhir gagal: ${ringkasGalat(status.lastError)}.` : 'MOAMS mencoba lagi tiap jam sampai 23.00 WIB.'),
      since: snapshot?.syncedAt || null,
      checks: [
        `Pastikan layanan API monitoring di ${api} hidup dan endpoint /daily/all-equipment/report merespons.`,
        'Periksa koneksi jaringan dari server MOAMS ke server API monitoring.',
        'Bila API hidup tetapi laporan H-1 belum terbit, periksa proses pembuat laporan harian di server monitoring.'
      ]
    })
  } else if (snapshot && !snapshot.stations?.length) {
    ok = false
    alerts.push({
      id: 'monitoring:empty',
      source: 'Monitoring API',
      severity: 'critical',
      title: 'Laporan harian Monitoring API kosong',
      message: 'Laporan harian terakhir masuk tetapi tidak berisi satu pun stasiun.',
      since: snapshot.syncedAt,
      checks: [`Buka ${api}/daily/all-equipment/report dan periksa apakah daftar equipment kosong.`, 'Periksa sumber data laporan harian di server monitoring.']
    })
  }
  sources.push({
    source: 'monitoring',
    label: 'Monitoring API (laporan harian)',
    ok,
    lastDataAt: snapshot?.syncedAt || null,
    lastSuccessAt: snapshot?.syncedAt || null,
    note: snapshot ? `Laporan ${snapshot.reportDate}, ${snapshot.stations?.length || 0} stasiun` : 'Belum ada snapshot'
  })
}

// ---------------------------------------------------------------- Laporan per jam (X-Band, AWS Maritim)
async function checkHourly(options: {
  key: string
  label: string
  endpoint: string
  readState: () => Promise<ReportSyncState>
  latestHour: (start: string) => Promise<{ total: number; withData: number }>
}, now: number, alerts: SystemAlert[], sources: SourceHealth[]) {
  const config = useRuntimeConfig()
  const api = host(config.monitoringApiUrl)
  const state = await options.readState()
  let ok = true
  let note = ''
  if (age(state.lastSuccessAt, now) > T.hourlySyncMs) {
    ok = false
    alerts.push({
      id: `${options.key}:sync`,
      source: options.label,
      severity: 'critical',
      title: `Sinkronisasi ${options.label} gagal`,
      message: `MOAMS tidak berhasil mengambil laporan ${options.label} selama ${durasi(age(state.lastSuccessAt, now))}.`
        + (state.lastError ? ` Galat terakhir: ${ringkasGalat(state.lastError)}.` : ''),
      since: state.lastSuccessAt,
      checks: [
        `Pastikan endpoint ${options.endpoint} di ${api} merespons.`,
        'Periksa koneksi jaringan dari server MOAMS ke server API monitoring.',
        'Lihat log layanan MOAMS (journalctl -u moams) untuk detail galat.'
      ]
    })
  } else if (age(state.lastHourStart, now) > T.hourlyReportMs) {
    ok = false
    alerts.push({
      id: `${options.key}:stale`,
      source: options.label,
      severity: 'critical',
      title: `Laporan ${options.label} tidak masuk lagi`,
      message: `Laporan per jam terbaru masih jam ${state.lastHourStart ? new Date(state.lastHourStart).toISOString().slice(11, 16) + ' UTC' : '-'} (${durasi(age(state.lastHourStart, now))} lalu); laporan jam berikutnya tidak terbit.`
        + (state.lastError ? ` Galat sinkron terakhir: ${ringkasGalat(state.lastError)}.` : ''),
      since: state.lastHourStart,
      checks: [
        `Periksa proses pembuat laporan per jam ${options.label} di server monitoring.`,
        'Periksa apakah data dari alat masih diterima server pusat (penerima data/FTP).'
      ]
    })
  } else if (state.lastHourStart) {
    const { total, withData } = await options.latestHour(state.lastHourStart)
    note = `Jam terakhir: ${withData}/${total} stasiun ada data`
    if (total > 0 && withData === 0) {
      ok = false
      alerts.push({
        id: `${options.key}:empty`,
        source: options.label,
        severity: 'critical',
        title: `Seluruh ${options.label} tidak mengirim data`,
        message: `Laporan jam ${new Date(state.lastHourStart).toISOString().slice(11, 16)} UTC masuk, tetapi ${total} stasiun semuanya 0 data.`,
        since: state.lastHourStart,
        checks: [
          'Kemungkinan pengiriman data dari alat ke server pusat terhenti serentak: periksa server penerima data dan jaringannya.',
          `Bandingkan dengan halaman Performance ${options.label} untuk melihat sejak jam berapa data berhenti.`
        ]
      })
    }
  }
  sources.push({
    source: options.key,
    label: `${options.label} (laporan per jam)`,
    ok,
    lastDataAt: state.lastHourStart,
    lastSuccessAt: state.lastSuccessAt,
    note: note || (state.lastError ? ringkasGalat(state.lastError) : '')
  })
}

// ---------------------------------------------------------------- VAWS dan MAWS (Elasticsearch)
const esChecks = [
  'Periksa apakah Elasticsearch (NUXT_ES_PERFORMANCE_URL) dapat diakses dari server MOAMS.',
  'Bila galatnya 401, kredensial NUXT_ES_PERFORMANCE_USERNAME/PASSWORD di .env.moams sudah tidak berlaku.'
]

async function checkVaws(now: number, alerts: SystemAlert[], sources: SourceHealth[]) {
  if (!esCredentialsConfigured()) {
    alerts.push({ id: 'es:credentials', source: 'Elasticsearch', severity: 'critical', title: 'Kredensial Elasticsearch belum diisi', message: 'Data VAWS dan MAWS tidak dapat diambil sama sekali.', since: null, checks: ['Isi NUXT_ES_PERFORMANCE_USERNAME dan NUXT_ES_PERFORMANCE_PASSWORD di .env.moams, lalu restart layanan.'] })
    sources.push({ source: 'vaws', label: 'VAWS (Elasticsearch)', ok: false, lastDataAt: null, lastSuccessAt: null, note: 'Kredensial belum diisi' })
    return
  }
  const state = await readTrajectorySyncState()
  let ok = true
  if (age(state.lastSuccessAt, now) > T.vawsSyncMs) {
    ok = false
    alerts.push({
      id: 'vaws:sync',
      source: 'VAWS',
      severity: 'critical',
      title: 'Sinkronisasi data VAWS gagal',
      message: `Data kapal VAWS tidak berhasil diambil dari Elasticsearch selama ${durasi(age(state.lastSuccessAt, now))}.`
        + (state.lastError ? ` Galat terakhir: ${ringkasGalat(state.lastError)}.` : ''),
      since: state.lastSuccessAt,
      checks: esChecks
    })
  } else if (age(state.lastMessageDate, now) > T.vawsDataMs) {
    ok = false
    alerts.push({
      id: 'vaws:stale',
      source: 'VAWS',
      severity: 'critical',
      title: 'Data VAWS tidak masuk lagi',
      message: `Elasticsearch dapat diakses, tetapi tidak ada laporan kapal baru sejak ${durasi(age(state.lastMessageDate, now))} lalu.`,
      since: state.lastMessageDate,
      checks: [
        'Periksa alur pengiriman Iridium dari kapal ke server penerima.',
        'Periksa proses ingest ke index mms-vaws-sterela di Elasticsearch.'
      ]
    })
  }
  sources.push({ source: 'vaws', label: 'VAWS (Elasticsearch)', ok, lastDataAt: state.lastMessageDate, lastSuccessAt: state.lastSuccessAt, note: state.lastError ? ringkasGalat(state.lastError) : '' })
}

let mawsCache: { at: number; result: { latest: string | null; stations: number; error: string | null } } | null = null
const MAWS_CACHE_MS = 5 * 60 * 1000

async function mawsStatus() {
  if (mawsCache && Date.now() - mawsCache.at < MAWS_CACHE_MS) return mawsCache.result
  let result: { latest: string | null; stations: number; error: string | null }
  try {
    const response = await esSearchMaws({
      size: 0,
      // Batas atas menyingkirkan data bertanggal masa depan (jam alat salah).
      query: { range: { MESSAGEDATE: { gte: 'now-30d', lte: 'now+10m' } } },
      aggs: {
        latest: { max: { field: 'MESSAGEDATE' } },
        recent: { filter: { range: { MESSAGEDATE: { gte: `now-${Math.round(T.mawsDataMs / 60000)}m` } } }, aggs: { stations: { cardinality: { field: 'station_name' } } } }
      }
    })
    const latest = response?.aggregations?.latest?.value_as_string || (response?.aggregations?.latest?.value ? new Date(response.aggregations.latest.value).toISOString() : null)
    result = { latest, stations: response?.aggregations?.recent?.stations?.value || 0, error: null }
  } catch (error: any) {
    result = { latest: mawsCache?.result.latest || null, stations: 0, error: String(error?.data?.statusMessage || error?.message || error) }
  }
  mawsCache = { at: Date.now(), result }
  return result
}

async function checkMaws(now: number, alerts: SystemAlert[], sources: SourceHealth[]) {
  if (!esCredentialsConfigured()) {
    sources.push({ source: 'maws', label: 'MAWS (Elasticsearch)', ok: false, lastDataAt: null, lastSuccessAt: null, note: 'Kredensial belum diisi' })
    return
  }
  const status = await mawsStatus()
  let ok = true
  if (status.error) {
    ok = false
    alerts.push({ id: 'maws:sync', source: 'MAWS', severity: 'critical', title: 'Data MAWS tidak dapat diambil', message: `Elasticsearch untuk MAWS tidak dapat diakses: ${ringkasGalat(status.error)}.`, since: status.latest, checks: esChecks })
  } else if (age(status.latest, now) > T.mawsDataMs) {
    ok = false
    alerts.push({
      id: 'maws:stale',
      source: 'MAWS',
      severity: 'critical',
      title: 'Data MAWS tidak masuk lagi',
      message: `Tidak ada data dari stasiun MAWS mana pun sejak ${durasi(age(status.latest, now))} lalu.`,
      since: status.latest,
      checks: [
        'Periksa server penerima data MAWS (modem Iridium/GSM ke server pusat).',
        'Periksa proses ingest ke index mms-maws-ott di Elasticsearch.'
      ]
    })
  }
  sources.push({ source: 'maws', label: 'MAWS (Elasticsearch)', ok, lastDataAt: status.latest, lastSuccessAt: status.error ? null : new Date(mawsCache!.at).toISOString(), note: status.error ? ringkasGalat(status.error) : `${status.stations} stasiun mengirim data dalam ${Math.round(T.mawsDataMs / 3600000)} jam terakhir` })
}

// ---------------------------------------------------------------- Google Drive (dokumen unggahan)
const DRIVE_PENDING_MS = 20 * 60 * 1000

async function checkDrive(now: number, alerts: SystemAlert[], sources: SourceHealth[]) {
  if (!driveEnabled()) {
    sources.push({ source: 'drive', label: 'Google Drive (dokumen unggahan)', ok: true, lastDataAt: null, lastSuccessAt: null, note: 'Belum dikonfigurasi; dokumen disimpan di server' })
    return
  }
  const summary = await pendingDriveSummary(await readData())
  const health = driveSyncHealth()
  const terlambat = summary.count > 0 && age(summary.oldest, now) > DRIVE_PENDING_MS
  if (terlambat) {
    alerts.push({
      id: 'drive:pending',
      source: 'Google Drive',
      severity: 'critical',
      title: 'Dokumen belum terkirim ke Google Drive',
      message: `${summary.count} berkas dokumen tertahan di server sejak ${durasi(age(summary.oldest, now))} lalu.`
        + (summary.lastError ? ` Galat terakhir: ${ringkasGalat(summary.lastError)}.` : ''),
      since: summary.oldest,
      checks: [
        'Pastikan service account drive-moams masih anggota Shared Drive dengan peran Content manager.',
        'Pastikan Google Drive API aktif di project Google Cloud dan kunci service account (NUXT_GDRIVE_CREDENTIALS_FILE) masih berlaku.',
        'Pastikan folder induk (NUXT_GDRIVE_ROOT_FOLDER_ID) tidak terhapus atau dipindah.',
        'Berkas tetap aman di server dan dikirim ulang otomatis tiap 5 menit setelah masalahnya beres.'
      ]
    })
  }
  sources.push({
    source: 'drive',
    label: 'Google Drive (dokumen unggahan)',
    ok: !terlambat,
    lastDataAt: null,
    lastSuccessAt: health.lastSuccessAt,
    note: summary.count ? `${summary.count} berkas menunggu dikirim` : 'Semua dokumen terkirim'
  })
}

// ---------------------------------------------------------------- Produk satelit (layanan-satelit)
const SATELIT_TERLAMBAT_MS = 24 * 60 * 60 * 1000

async function checkSatelit(now: number, alerts: SystemAlert[], sources: SourceHealth[]) {
  if (!satelitAktif() || !String(useRuntimeConfig().satelitServiceUrl || '')) return
  const cekLayanan = [
    'Periksa container: docker compose ps dan docker compose logs --tail 100 di /home/bmkg_obs/apps/layanan-satelit.',
    'Pastikan layanan menjawab: curl -s http://127.0.0.1:8096/kesehatan.'
  ]
  if (pemicuSatelit.gagalBerturut >= 3) {
    alerts.push({
      id: 'satelit:layanan', source: 'Produk Satelit', severity: 'critical',
      title: 'Layanan pemrosesan satelit tidak merespons',
      message: `Pemicu terjadwal gagal ${pemicuSatelit.gagalBerturut} kali berturut-turut: ${ringkasGalat(pemicuSatelit.galat)}.`,
      since: pemicuSatelit.sejak, checks: cekLayanan
    })
  }
  const manifest = await bacaManifest()
  if (!manifest) {
    sources.push({ source: 'satelit', label: 'Produk Satelit', ok: false, lastDataAt: null, lastSuccessAt: null, note: 'manifest.json belum ada' })
    return
  }
  let ok = pemicuSatelit.gagalBerturut < 3
  for (const p of Object.values(manifest.produk)) {
    if (!p) continue
    const { kondisi, pesan, terakhir_sukses: sukses } = p.status
    const lamaGagal = age(sukses, now) > SATELIT_TERLAMBAT_MS
    if (kondisi === 'gagal' || (kondisi === 'terlambat' && lamaGagal)) {
      ok = false
      const kredensial = /kredensial|lisensi/i.test(pesan || '')
      alerts.push({
        id: `satelit:${p.kode}`, source: 'Produk Satelit',
        severity: kondisi === 'gagal' && (kredensial || lamaGagal) ? 'critical' : 'warning',
        title: kondisi === 'gagal' ? `Produk ${p.kode.toUpperCase()} gagal diperbarui` : `Produk ${p.kode.toUpperCase()} terlambat`,
        message: `${pesan || 'Tanpa pesan'}. Data terakhir ${p.harian.akhir || 'belum ada'}.`,
        since: sukses,
        checks: kredensial
          ? ['Perbarui kredensial di /home/bmkg_obs/apps/layanan-satelit/.env lalu docker compose up -d.', 'Jalankan ulang dari Panel Admin → Pipeline Satelit.']
          : ['Buka Panel Admin → Pipeline Satelit untuk riwayat run.', ...cekLayanan, 'Untuk OLR, keterlambatan beberapa hari bisa karena antrean CDS.']
      })
    }
  }
  const sukses = Object.values(manifest.produk).map(p => p?.status.terakhir_sukses).filter(Boolean).sort().pop() || null
  sources.push({
    source: 'satelit', label: 'Produk Satelit', ok, lastDataAt: null, lastSuccessAt: sukses,
    note: `${Object.keys(manifest.produk).length} produk; manifest ${manifest.dibuat}`
  })
}

// ---------------------------------------------------------------- Gabungan
let cache: { at: number; value: SystemAlertsResponse } | null = null
let inFlight: Promise<SystemAlertsResponse> | null = null
const CACHE_MS = 45 * 1000

async function evaluate(): Promise<SystemAlertsResponse> {
  const now = Date.now()
  const alerts: SystemAlert[] = []
  const sources: SourceHealth[] = []
  const latestHour = <R>(store: { query: (period: 'hour', from: Date, to: Date) => Promise<R[]> }, hasData: (report: R) => boolean) =>
    async (start: string) => {
      const from = new Date(start)
      const reports = await store.query('hour', from, new Date(from.getTime() + 1000))
      return { total: reports.length, withData: reports.filter(hasData).length }
    }
  // Satu pemeriksaan yang gagal tidak boleh membuat seluruh alert hilang.
  const jaga = async (label: string, work: () => Promise<void>) => {
    try { await work() } catch (error: any) {
      alerts.push({ id: `${label}:check`, source: label, severity: 'warning', title: `Status ${label} tidak dapat diperiksa`, message: ringkasGalat(error?.message || String(error)), since: null, checks: ['Lihat log layanan MOAMS (journalctl -u moams).'] })
    }
  }
  await jaga('Monitoring API', () => checkMonitoring(now, alerts, sources))
  await jaga('AWS Maritim', () => checkHourly({
    key: 'aws-maritim', label: 'AWS Maritim', endpoint: '/hourly/aws-center/report', readState: awsMaritimStore.readState,
    latestHour: latestHour(awsMaritimStore, report => Number(report.totalData) > 0 || Number(report.slaPercent) > 0)
  }, now, alerts, sources))
  await jaga('X-Band', () => checkHourly({
    key: 'xband', label: 'Radar X-Band', endpoint: '/hourly/xband/report', readState: xbandStore.readState,
    latestHour: latestHour(xbandStore, report => Number(report.receivedSlot) > 0 || Number(report.availabilityPercent) > 0)
  }, now, alerts, sources))
  await jaga('VAWS', () => checkVaws(now, alerts, sources))
  await jaga('MAWS', () => checkMaws(now, alerts, sources))
  await jaga('Google Drive', () => checkDrive(now, alerts, sources))
  await jaga('Produk Satelit', () => checkSatelit(now, alerts, sources))
  return { checkedAt: new Date(now).toISOString(), alerts, sources }
}

export function systemAlerts(): Promise<SystemAlertsResponse> {
  if (cache && Date.now() - cache.at < CACHE_MS) return Promise.resolve(cache.value)
  if (!inFlight) {
    inFlight = evaluate()
      .then((value) => { cache = { at: Date.now(), value }; return value })
      .finally(() => { inFlight = null })
  }
  return inFlight
}
