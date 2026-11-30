<script setup lang="ts">
import { Download, History, Radio, RefreshCw, Ship, TableProperties } from 'lucide-vue-next'
import { BACKDATE_MAX_DAYS, earliestBackdateDate } from '~~/shared/monitoring-window'
import { VAWS_PARAM_LABELS, VAWS_QC_PARAMETERS, VAWS_VESSEL_MAP } from '~~/shared/vaws-vessels'

const props = defineProps<{
  focus?: Record<string, any> | null
}>()

const HOUR = 3600 * 1000
const WIB_OFFSET = 7 * HOUR
const MS_TO_KNOTS = 1.943844
const REFRESH_INTERVAL = 5 * 60 * 1000
const { user } = useAuthSession()

const todayWib = () => new Date(Date.now() + WIB_OFFSET).toISOString().slice(0, 10)
const toWibInput = (time: number) => new Date(time + WIB_OFFSET).toISOString().slice(0, 16)
const fromWibInput = (value: string) => Date.parse(`${value}:00+07:00`)
const wibDateTime = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
const wibHour = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' })
const formatWib = (iso?: string | null) => iso ? `${wibDateTime.format(new Date(iso))} WIB` : '-'

// Umur relatif, supaya pengguna langsung tahu seberapa baru angka yang dilihat
// tanpa harus membandingkan jam sendiri.
const sekarang = ref(Date.now())
const umur = (iso?: string | null) => {
  if (!iso) return ''
  const menit = Math.max(0, Math.round((sekarang.value - Date.parse(iso)) / 60000))
  if (menit < 1) return 'baru saja'
  if (menit < 60) return `${menit} menit lalu`
  const jam = Math.floor(menit / 60)
  return jam < 24 ? `${jam} jam lalu` : `${Math.floor(jam / 24)} hari lalu`
}
const knots = (sog: number | null | undefined) => sog === null || sog === undefined ? null : Math.round(sog * MS_TO_KNOTS * 10) / 10
const formatNumber = (value: any, digits = 1) =>
  value === null || value === undefined ? '-' : Number(value).toLocaleString('id-ID', { minimumFractionDigits: digits, maximumFractionDigits: digits })

// ---------------------------------------------------------------- penyimpanan trajectory
const storage = ref<any>(null)
const syncing = ref(false)
const syncMessage = ref('')

async function loadStorage() {
  storage.value = await $fetch('/api/vaws/trajectory-status').catch(() => null)
}

async function runSync() {
  syncing.value = true
  syncMessage.value = ''
  try {
    const result: any = await $fetch('/api/vaws/trajectory-sync', { method: 'POST' })
    syncMessage.value = `Sinkronisasi selesai: ${result.fetched.toLocaleString('id-ID')} laporan diperiksa, ${result.inserted.toLocaleString('id-ID')} titik baru.`
    await Promise.all([loadStorage(), loadPerformance()])
  } catch (error: any) {
    syncMessage.value = error?.data?.statusMessage || 'Sinkronisasi gagal.'
  } finally {
    syncing.value = false
  }
}

// ---------------------------------------------------------------- performance
const perfDate = ref(todayWib())
const perf = ref<any>(null)
const perfLoading = ref(false)
const perfError = ref('')

const minPerfDate = computed(() => {
  const days = Math.min(storage.value?.retentionDays || BACKDATE_MAX_DAYS, BACKDATE_MAX_DAYS)
  return new Date(Date.now() + WIB_OFFSET - (days - 1) * 24 * HOUR).toISOString().slice(0, 10)
})

// Batas untuk input datetime-local trajectory, supaya rentang di luar masa
// simpan tidak bisa dipilih dari antarmuka.
const minTrajectoryInput = computed(() => `${earliestBackdateDate()}T00:00`)
// Memakai jam acuan `sekarang` agar nilainya sama antara render server dan peramban.
const maxTrajectoryInput = computed(() => toWibInput(sekarang.value))

async function loadPerformance() {
  perfLoading.value = true
  perfError.value = ''
  try {
    perf.value = await $fetch('/api/vaws/performance', { query: { date: perfDate.value } })
  } catch (error: any) {
    perfError.value = error?.data?.statusMessage || 'Performance VAWS gagal dimuat.'
  } finally {
    perfLoading.value = false
  }
}

const fleetRows = computed(() => [...(perf.value?.vessels || [])].sort((a: any, b: any) =>
  a.currentStatus === b.currentStatus
    ? a.performance24.percent - b.performance24.percent
    : a.currentStatus === 'ALERT' ? -1 : 1))

const heatRows = computed(() => [...(perf.value?.vessels || [])].sort((a: any, b: any) => (a.vesselNumber ?? 999) - (b.vesselNumber ?? 999)))

function cellClass(cell: any) {
  if (cell.state === 'FUTURE') return 'cell-future'
  if (cell.count > 0) return 'cell-data'
  return cell.state === 'RUNNING' ? 'cell-running' : 'cell-alert'
}

function cellTitle(row: any, cell: any) {
  const hour = `${wibHour.format(new Date(cell.hour))} WIB`
  if (cell.state === 'FUTURE') return `${row.vessel} · ${hour} · belum berjalan`
  if (cell.count > 0) return `${row.vessel} · ${hour} · ${cell.count} laporan · NORMAL`
  return `${row.vessel} · ${hour} · ${cell.state === 'RUNNING' ? 'jam berjalan, belum ada laporan' : 'tidak ada laporan · ALERT'}`
}

// Nilai kosong ditulis N/A, bukan tanda hubung, agar sejajar dengan dasbor monitoring.
const nilaiSatuan = (nilai: any, unit: string, digit = 1) => {
  if (nilai === null || nilai === undefined) return 'N/A'
  const angka = Number(nilai)
  if (!Number.isFinite(angka)) return 'N/A'
  return unit ? `${angka.toFixed(digit)} ${unit}` : angka.toFixed(digit)
}

const mapPoints = computed(() => (perf.value?.vessels || [])
  .filter((vessel: any) => vessel.lastPosition)
  .map((vessel: any) => ({
    id: vessel.imei,
    lat: vessel.lastPosition.lat,
    lon: vessel.lastPosition.lon,
    status: vessel.currentStatus,
    title: vessel.vessel,
    subtitle: `Performance 24 jam ${vessel.performance24.hours}/24 (${formatNumber(vessel.performance24.percent)}%)`,
    tooltipRows: [
      { label: 'Angin', value: nilaiSatuan(vessel.lastPosition.windSpeed, 'm/s') },
      { label: 'Arah Angin', value: nilaiSatuan(vessel.lastPosition.windDirection, '°', 0) },
      { label: 'Suhu Udara', value: nilaiSatuan(vessel.lastPosition.airTemperature, '°C') },
      { label: 'Suhu Laut', value: nilaiSatuan(vessel.lastPosition.seaTemperature, '°C') },
      { label: 'Kelembapan', value: nilaiSatuan(vessel.lastPosition.humidity, '%') },
      { label: 'Tekanan', value: nilaiSatuan(vessel.lastPosition.pressure, 'hPa') },
      { label: 'Kecepatan', value: vessel.lastPosition.sog === null ? 'N/A' : `${formatNumber(knots(vessel.lastPosition.sog))} knot` },
      { label: 'Haluan', value: nilaiSatuan(vessel.lastPosition.cog, '°', 0) },
      { label: 'Laporan Terakhir', value: formatWib(vessel.lastReport) }
    ]
  })))

// ---------------------------------------------------------------- trajectory
const vesselOptions = Object.entries(VAWS_VESSEL_MAP)
  .map(([imei, label]) => ({ imei, label }))
  .sort((a, b) => a.label.localeCompare(b.label, 'id', { numeric: true }))

const trajectoryForm = reactive({ imei: '', from: toWibInput(Date.now() - 24 * HOUR), to: toWibInput(Date.now()) })
const trajectory = ref<any>(null)
const trajectoryLoading = ref(false)
const trajectoryError = ref('')
const incidentContext = ref<Record<string, any> | null>(null)
const showPointTable = ref(false)
const trajectorySection = ref<HTMLElement | null>(null)

const trajectoryPoints = computed(() => (trajectory.value?.points || []).map((point: any) => ({ ...point, speedKnots: knots(point.sog) })))
const incidentForMap = computed(() => incidentContext.value?.imei === trajectory.value?.imei ? incidentContext.value?.incident : null)
const estimatedForMap = computed(() => incidentContext.value?.imei === trajectory.value?.imei ? incidentContext.value?.estimated : null)

async function loadTrajectory() {
  trajectoryError.value = ''
  if (!trajectoryForm.imei) {
    trajectoryError.value = 'Pilih kapal terlebih dahulu.'
    return
  }
  const from = fromWibInput(trajectoryForm.from)
  const to = fromWibInput(trajectoryForm.to)
  if (!Number.isFinite(from) || !Number.isFinite(to) || from >= to) {
    trajectoryError.value = 'Rentang waktu tidak valid.'
    return
  }
  trajectoryLoading.value = true
  try {
    trajectory.value = await $fetch('/api/vaws/trajectory', {
      query: { imei: trajectoryForm.imei, from: new Date(from).toISOString(), to: new Date(to).toISOString() }
    })
  } catch (error: any) {
    trajectory.value = null
    trajectoryError.value = error?.data?.statusMessage || 'Trajectory gagal dimuat.'
  } finally {
    trajectoryLoading.value = false
  }
}

function scrollToTrajectory() {
  nextTick(() => trajectorySection.value?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
}

function quickRange(hours: number) {
  incidentContext.value = null
  const to = Date.now()
  trajectoryForm.to = toWibInput(to)
  trajectoryForm.from = toWibInput(to - hours * HOUR)
  loadTrajectory()
}

function openVessel(imei: string) {
  incidentContext.value = null
  trajectoryForm.imei = imei
  loadTrajectory()
  scrollToTrajectory()
}

watch(() => props.focus, async (focus) => {
  if (!focus?.imei) return
  trajectoryForm.imei = focus.imei
  trajectoryForm.from = toWibInput(Date.parse(focus.from))
  trajectoryForm.to = toWibInput(Date.parse(focus.to))
  incidentContext.value = focus
  await loadTrajectory()
  scrollToTrajectory()
}, { immediate: true })

function incidentTimeText(focus: Record<string, any>) {
  const text = new Intl.DateTimeFormat('id-ID', {
    timeZone: focus.zone?.timeZone || 'Asia/Jakarta', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit'
  }).format(new Date(focus.incidentTime))
  return `${text} ${focus.zone?.value || 'WIB'}`
}

function exportCsv() {
  if (!trajectory.value?.points?.length) return
  const header = ['Waktu (WIB)', 'Lintang', 'Bujur', 'Kecepatan (knot)', 'Haluan (derajat)', 'Angin (m/s)', 'Arah Angin (derajat)', 'Tekanan (hPa)', 'Suhu Udara (C)', 'Suhu Laut (C)', 'Kelembapan (%)']
  const rows = trajectoryPoints.value.map((point: any) => [
    formatWib(point.messageDate), point.lat, point.lon, point.speedKnots ?? '', point.cog ?? '', point.windSpeed ?? '',
    point.windDirection ?? '', point.pressure ?? '', point.airTemperature ?? '', point.seaTemperature ?? '', point.humidity ?? ''
  ])
  const csv = [header, ...rows].map(row => row.map((value: unknown) => `"${String(value).replaceAll('"', '""')}"`).join(',')).join('\n')
  const url = URL.createObjectURL(new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `trajectory-${trajectory.value.vessel.replace(/[^\w]+/g, '-')}-${trajectoryForm.from.slice(0, 10)}.csv`
  link.click()
  URL.revokeObjectURL(url)
}

// ---------------------------------------------------------------- QC
const qcParam = ref<string>(VAWS_QC_PARAMETERS[0])
const qcPerformance = ref<any>(null)
const latest = ref<any>(null)

async function loadQc() {
  const start = new Date(Date.parse(`${perfDate.value}T00:00:00+07:00`)).toISOString()
  const end = new Date(Math.min(Date.parse(`${perfDate.value}T23:59:59+07:00`), Date.now())).toISOString()
  const [performance, latestData] = await Promise.all([
    $fetch('/api/vaws/qc-performance', { query: { start, end } }).catch(() => null),
    $fetch('/api/vaws/latest').catch(() => null)
  ])
  qcPerformance.value = performance
  latest.value = latestData
}

const qcRows = Object.values(VAWS_VESSEL_MAP)
const qcSnapshot = computed(() => {
  const result: Record<string, Record<string, number | null>> = {}
  for (const item of latest.value?.vessels || []) result[item.vessel] = item.qc || {}
  return result
})
const qcChart = computed(() => {
  const rows = [...(qcPerformance.value?.vessels || [])].sort((a: any, b: any) => (a[qcParam.value] || 0) - (b[qcParam.value] || 0))
  return { labels: rows.map((row: any) => row.vessel), values: rows.map((row: any) => row[qcParam.value] || 0) }
})

// ---------------------------------------------------------------- siklus hidup
let refreshTimer: ReturnType<typeof setInterval> | undefined

function refreshRealtime() {
  // Jam acuan ikut disegarkan, kalau tidak teks "x menit lalu" akan membeku
  // pada saat halaman dibuka dan justru menyesatkan.
  sekarang.value = Date.now()
  loadStorage()
  if (perfDate.value === todayWib()) loadPerformance()
}

function startTimer() {
  clearInterval(refreshTimer)
  refreshTimer = setInterval(refreshRealtime, REFRESH_INTERVAL)
}

watch(perfDate, () => {
  loadPerformance()
  loadQc()
})

onMounted(() => {
  loadStorage()
  loadPerformance()
  loadQc()
  startTimer()
})
// Tab disimpan (KeepAlive): hentikan pembaruan berkala saat tab tidak terlihat.
onActivated(() => {
  refreshRealtime()
  startTimer()
})
onDeactivated(() => clearInterval(refreshTimer))
onBeforeUnmount(() => clearInterval(refreshTimer))
</script>

<template>
  <div class="performance-panel">
    <section class="report-kpi perf-kpi" :class="{ 'kpi-memuat': perfLoading && !perf }" :aria-busy="perfLoading">
      <div><span>Kapal VAWS</span><strong>{{ perf?.summary.total ?? '-' }}</strong></div>
      <div><span>NORMAL jam terakhir</span><strong style="color:var(--ok)">{{ perf?.summary.normal ?? '-' }}</strong></div>
      <div><span>ALERT jam terakhir</span><strong style="color:var(--danger)">{{ perf?.summary.alert ?? '-' }}</strong></div>
      <div><span>Rata-rata Performance 24 Jam</span><strong>{{ perf ? `${formatNumber(perf.summary.averagePerformance24)}%` : '-' }}</strong></div>
      <div>
        <span>Trajectory Tersimpan</span>
        <strong class="kpi-small">{{ storage ? `${storage.points.toLocaleString('id-ID')} titik` : '-' }}</strong>
        <small v-if="storage" class="muted">{{ storage.vessels }} kapal · {{ storage.retentionDays }} hari</small>
      </div>
    </section>

    <div class="storage-bar info-card">
      <div>
        <strong>Penyimpanan trajectory</strong>
        <span v-if="storage">
          {{ storage.backend === 'postgresql' ? 'PostgreSQL' : 'Berkas lokal' }}
          · data {{ formatWib(storage.oldest) }} s/d {{ formatWib(storage.newest) }}
          <strong v-if="storage.newest">({{ umur(storage.newest) }})</strong>
          · sinkron terakhir {{ formatWib(storage.sync?.lastSuccessAt) }}
          <span v-if="storage.sync?.lastSuccessAt" class="muted">({{ umur(storage.sync.lastSuccessAt) }})</span>
          <template v-if="storage.running"> · <em>sedang sinkronisasi...</em></template>
        </span>
        <span v-else class="muted"><SkeletonBlok inline w="320px" h="12px" /><span class="skel-label">Memuat status penyimpanan</span></span>
        <span v-if="storage?.sync?.lastError" class="storage-error">Sinkronisasi terakhir gagal: {{ storage.sync.lastError }}</span>
        <span v-if="syncMessage">{{ syncMessage }}</span>
      </div>
      <button v-if="user?.role === 'SUPERADMIN'" class="button ghost" type="button" :disabled="syncing" @click="runSync">
        <RefreshCw :class="{ spinning: syncing }" /><span v-if="syncing" class="putar" aria-hidden="true" />{{ syncing ? 'Menyinkronkan...' : 'Sinkronkan Sekarang' }}
      </button>
    </div>

    <p v-if="perfError" class="alert">{{ perfError }}</p>

    <section class="perf-grid">
      <div class="info-card">
        <div class="panel-heading">
          <h2><Ship />Status Kapal</h2>
          <small class="muted">
            Status jam {{ perf?.statusHour ? wibHour.format(new Date(perf.statusHour)) : '-' }} WIB
            <span class="muted">(jam terakhir yang sudah selesai)</span>
          </small>
        </div>
        <div class="table-wrap compact-table-wrap perf-table-wrap">
          <table>
            <thead><tr><th>Kapal</th><th>Status</th><th>Performance 24 Jam</th><th>Laporan Terakhir</th></tr></thead>
            <tbody>
              <tr v-for="vessel in fleetRows" :key="vessel.imei">
                <td><button class="link-button" type="button" title="Lihat trajectory" @click="openVessel(vessel.imei)">{{ vessel.vessel }}</button></td>
                <td><span class="status-pill" :class="vessel.currentStatus === 'NORMAL' ? 'monitoring-ok' : 'monitoring-not-ok'">{{ vessel.currentStatus }}</span></td>
                <td>{{ vessel.performance24.hours }}/24 <small class="muted">({{ formatNumber(vessel.performance24.percent) }}%)</small></td>
                <td class="nowrap">{{ formatWib(vessel.lastReport) }}</td>
              </tr>
              <SkeletonBarisTabel v-if="perfLoading && !fleetRows.length" :baris="6" :kolom="4" />
              <tr v-else-if="!fleetRows.length"><td colspan="4" class="empty-cell">Belum ada data trajectory.</td></tr>
            </tbody>
          </table>
        </div>
      </div>
      <div class="info-card">
        <div class="panel-heading"><h2>Posisi Terakhir Armada</h2></div>
        <ClientOnly><PerformanceMap :points="mapPoints" height="520px" /></ClientOnly>
      </div>
    </section>

    <section class="info-card">
      <div class="panel-heading">
        <h2><TableProperties />Monitoring per Jam</h2>
        <input v-model="perfDate" type="date" :min="minPerfDate" :max="todayWib()" />
      </div>
      <p class="muted section-note">
        NORMAL bila dalam satu jam (WIB) ada minimal satu laporan, ALERT bila tidak ada. Performance harian adalah jumlah jam
        berlaporan dibanding jam yang sudah selesai. Angka di dalam kotak adalah jumlah laporan pada jam tersebut.
      </p>
      <div class="hour-legend">
        <span><i class="cell-data" />Ada laporan</span>
        <span><i class="cell-alert" />Tidak ada laporan</span>
        <span><i class="cell-running" />Jam berjalan</span>
        <span><i class="cell-future" />Belum berjalan</span>
      </div>
      <div class="hour-grid-wrap">
        <table class="hour-grid">
          <thead>
            <tr>
              <th class="sticky-col">Kapal</th>
              <th v-for="hour in 24" :key="hour">{{ String(hour - 1).padStart(2, '0') }}</th>
              <th>Harian</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="vessel in heatRows" :key="vessel.imei">
              <td class="sticky-col"><button class="link-button" type="button" @click="openVessel(vessel.imei)">{{ vessel.vessel }}</button></td>
              <td v-for="cell in vessel.hourly" :key="cell.hour">
                <span class="hour-cell" :class="cellClass(cell)" :title="cellTitle(vessel, cell)">{{ cell.count || '' }}</span>
              </td>
              <td class="day-perf">
                {{ vessel.day.expectedHours ? `${vessel.day.hoursWithData}/${vessel.day.expectedHours}` : '-' }}
                <small>{{ vessel.day.percent === null ? '-' : `${formatNumber(vessel.day.percent)}%` }}</small>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section ref="trajectorySection" class="info-card">
      <div class="panel-heading"><h2><History />Trajectory Kapal</h2></div>

      <div v-if="incidentContext && incidentContext.imei === trajectoryForm.imei" class="incident-banner">
        <strong>Dari pencarian terdekat{{ incidentContext.incidentLabel ? `: ${incidentContext.incidentLabel}` : '' }}</strong>
        <span>
          Kejadian {{ incidentTimeText(incidentContext) }}. {{ incidentContext.vessel }} diperkirakan berada
          {{ formatNumber(incidentContext.distanceKm) }} km dari titik kejadian (lingkaran oranye pada peta).
        </span>
      </div>

      <form class="trajectory-controls" @submit.prevent="loadTrajectory">
        <label>
          <span>Kapal</span>
          <select v-model="trajectoryForm.imei">
            <option value="" disabled>Pilih kapal</option>
            <option v-for="option in vesselOptions" :key="option.imei" :value="option.imei">{{ option.label }}</option>
          </select>
        </label>
        <label><span>Dari (WIB)</span><input v-model="trajectoryForm.from" type="datetime-local" :min="minTrajectoryInput" :max="maxTrajectoryInput" /></label>
        <label><span>Sampai (WIB)</span><input v-model="trajectoryForm.to" type="datetime-local" :min="minTrajectoryInput" :max="maxTrajectoryInput" /></label>
        <button class="button primary" type="submit" :disabled="trajectoryLoading"><span v-if="trajectoryLoading" class="putar" aria-hidden="true" />{{ trajectoryLoading ? 'Memuat lintasan...' : 'Tampilkan' }}</button>
      </form>
      <div class="quick-ranges">
        <span class="muted">Rentang cepat:</span>
        <button v-for="hours in [6, 24, 72, 168]" :key="hours" class="button ghost compact-button" type="button" :disabled="!trajectoryForm.imei" @click="quickRange(hours)">
          {{ hours < 24 ? `${hours} jam` : `${hours / 24} hari` }}
        </button>
        <span class="muted">· data tersimpan {{ Math.min(storage?.retentionDays || BACKDATE_MAX_DAYS, BACKDATE_MAX_DAYS) }} hari terakhir</span>
      </div>

      <p v-if="trajectoryError" class="alert">{{ trajectoryError }}</p>

      <template v-if="trajectory">
        <div class="trajectory-summary">
          <div><span>Kapal</span><strong>{{ trajectory.vessel }}</strong><small>{{ trajectory.assetCode || `IMEI ${trajectory.imei}` }}</small></div>
          <div><span>Titik laporan</span><strong>{{ trajectory.summary.points.toLocaleString('id-ID') }}</strong></div>
          <div><span>Jarak tempuh</span><strong>{{ formatNumber(trajectory.summary.travelledKm) }} km</strong></div>
          <div><span>Jeda terlama</span><strong>{{ trajectory.summary.maxGapMinutes }} menit</strong></div>
          <div><span>Sumber</span><strong>{{ trajectory.source === 'TRAJECTORY' ? 'Tersimpan' : 'Elasticsearch' }}</strong></div>
        </div>
        <p v-if="!trajectory.points.length" class="muted">Tidak ada laporan kapal ini pada rentang waktu tersebut.</p>
        <ClientOnly>
          <VawsTrajectoryMap :points="trajectoryPoints" :incident="incidentForMap" :estimated="estimatedForMap" />
        </ClientOnly>
        <div v-if="trajectory.points.length" class="trajectory-actions">
          <button class="button ghost" type="button" @click="showPointTable = !showPointTable">
            <TableProperties />{{ showPointTable ? 'Sembunyikan Tabel' : 'Tampilkan Tabel Titik' }}
          </button>
          <button class="button ghost" type="button" @click="exportCsv"><Download />Unduh CSV</button>
        </div>
        <div v-if="showPointTable && trajectory.points.length" class="table-wrap compact-table-wrap point-table-wrap">
          <table>
            <thead>
              <tr><th>Waktu (WIB)</th><th>Posisi</th><th>Kecepatan</th><th>Haluan</th><th>Angin</th><th>Tekanan</th><th>Suhu Udara</th><th>Suhu Laut</th></tr>
            </thead>
            <tbody>
              <tr v-for="point in trajectoryPoints" :key="point.messageDate">
                <td class="nowrap">{{ formatWib(point.messageDate) }}</td>
                <td class="nowrap">{{ point.lat.toFixed(4) }}, {{ point.lon.toFixed(4) }}</td>
                <td>{{ formatNumber(point.speedKnots) }} knot</td>
                <td>{{ formatNumber(point.cog, 0) }}°</td>
                <td>{{ formatNumber(point.windSpeed) }} m/s · {{ formatNumber(point.windDirection, 0) }}°</td>
                <td>{{ formatNumber(point.pressure) }} hPa</td>
                <td>{{ formatNumber(point.airTemperature) }} °C</td>
                <td>{{ formatNumber(point.seaTemperature) }} °C</td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
      <div v-else-if="trajectoryLoading" class="skel-halaman" role="status" aria-label="Memuat lintasan kapal">
        <SkeletonBlok h="320px" r="8px" />
        <SkeletonTabel :baris="4" :kolom="6" />
      </div>
      <p v-else-if="!trajectoryError" class="muted">
        Pilih kapal lalu klik Tampilkan, atau klik nama kapal pada tabel di atas.
      </p>
    </section>

    <section class="info-card">
      <div class="panel-heading"><h2>Parameter QC Status</h2><small class="muted">Laporan terakhir tiap kapal</small></div>
      <QcStatusGrid row-label="Kapal" :rows="qcRows" :parameters="[...VAWS_QC_PARAMETERS]" :param-labels="VAWS_PARAM_LABELS" :values="qcSnapshot" />
    </section>

    <section class="info-card">
      <div class="panel-heading"><h2><Radio />Parameter QC Performance (%)</h2><small class="muted">{{ perfDate }}</small></div>
      <div class="tab-strip perf-param-tabs" role="tablist">
        <button v-for="param in VAWS_QC_PARAMETERS" :key="param" type="button" :class="{ active: qcParam === param }" @click="qcParam = param">
          {{ VAWS_PARAM_LABELS[param] }}
        </button>
      </div>
      <ClientOnly><PerformanceBarChart :labels="qcChart.labels" :values="qcChart.values" /></ClientOnly>
    </section>
  </div>
</template>

<style scoped>
.performance-panel { display: grid; gap: 16px; }
.performance-panel > .perf-grid { margin-bottom: 0; }
.panel-heading h2 { display: inline-flex; gap: 8px; align-items: center; }
.panel-heading h2 svg { width: 18px; height: 18px; color: var(--primary); }
.kpi-small { font-size: 18px !important; }
.report-kpi small { display: block; margin-top: 2px; font-size: 11px; }
.storage-bar { display: flex; gap: 12px; align-items: center; justify-content: space-between; padding: 12px 14px; }
.storage-bar > div { display: grid; gap: 3px; font-size: 13px; }
.storage-error { color: var(--danger); }
.spinning { animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
.link-button { padding: 0; color: var(--primary); font: inherit; font-weight: 700; text-align: left; background: none; border: 0; cursor: pointer; }
.link-button:hover { text-decoration: underline; }
.nowrap { white-space: nowrap; }
.section-note { margin: 0 0 8px; font-size: 13px; }
.panel-heading input[type="date"] { width: auto; min-width: 160px; }
.hour-legend { display: flex; margin-bottom: 10px; gap: 14px; flex-wrap: wrap; font-size: 12px; color: var(--muted); }
.hour-legend span { display: inline-flex; gap: 6px; align-items: center; }
.hour-legend i { display: inline-block; width: 14px; height: 14px; border-radius: 3px; }
.hour-grid-wrap { max-height: 620px; overflow: auto; border: 1px solid var(--line); border-radius: 8px; }
.hour-grid { width: 100%; border-collapse: collapse; font-size: 11px; }
.hour-grid th, .hour-grid td { padding: 3px 2px; text-align: center; border-bottom: 1px solid var(--th-line, #eef1f6); }
.hour-grid thead th { position: sticky; z-index: 2; top: 0; background: var(--th-surface-2, #f8fafc); }
.hour-grid .sticky-col { position: sticky; z-index: 1; left: 0; min-width: 190px; padding: 3px 10px; text-align: left; white-space: nowrap; background: var(--th-surface, #fff); }
.hour-grid thead .sticky-col { z-index: 3; background: var(--th-surface-2, #f8fafc); }
.hour-cell { display: grid; width: 24px; height: 22px; margin: 0 auto; place-items: center; font-size: 10px; font-weight: 800; border-radius: 4px; }
.cell-data { color: var(--th-ok-text, #14532d); background: var(--th-tint-ok, #bbf7d0); }
.cell-alert { background: var(--th-tint-danger, #fecaca); }
.cell-running { background: var(--th-tint-warn, #fef3c7); outline: 2px dashed #f59e0b; outline-offset: -2px; }
.cell-future { background: var(--th-surface-3, #f1f5f9); }
.day-perf { min-width: 70px; font-weight: 800; white-space: nowrap; }
.day-perf small { display: block; color: var(--muted); font-weight: 600; }
.incident-banner { display: grid; margin-bottom: 12px; padding: 10px 12px; gap: 3px; font-size: 13px; background: var(--th-tint-warn, #fff7ed); border: 1px solid var(--th-tint-warn-line, #fed7aa); border-radius: 8px; }
.trajectory-controls { display: grid; gap: 10px; align-items: end; grid-template-columns: minmax(220px, 1.6fr) 1fr 1fr auto; }
.trajectory-controls label { display: grid; gap: 4px; font-size: 12px; font-weight: 700; color: var(--muted); }
.quick-ranges { display: flex; margin: 10px 0; gap: 8px; align-items: center; flex-wrap: wrap; font-size: 12px; }
.compact-button { min-height: 30px; padding: 4px 10px; font-size: 12px; }
.trajectory-summary { display: grid; margin-bottom: 12px; gap: 10px; grid-template-columns: repeat(5, minmax(0, 1fr)); }
.trajectory-summary > div { display: grid; padding: 10px 12px; gap: 2px; background: var(--th-surface-2, #f8fafc); border: 1px solid var(--line); border-radius: 8px; }
.trajectory-summary span, .trajectory-summary small { color: var(--muted); font-size: 12px; }
.trajectory-actions { display: flex; margin-top: 12px; gap: 8px; }
.point-table-wrap { max-height: 420px; margin-top: 10px; overflow: auto; }
@media (max-width: 1100px) {
  .trajectory-controls, .trajectory-summary { grid-template-columns: 1fr 1fr; }
  .storage-bar { flex-direction: column; align-items: stretch; }
}
@media (max-width: 720px) {
  .trajectory-controls, .trajectory-summary { grid-template-columns: minmax(0, 1fr); }
  .trajectory-controls input, .trajectory-controls select { min-width: 0; width: 100%; }
}
</style>
