<script setup lang="ts">
import { AlertTriangle, CheckCircle2, Clock3, Link2, Radio, XCircle } from 'lucide-vue-next'
import { AWS_PARAM_LABELS, AWS_QC_PARAMETERS } from '~~/shared/aws-maritim'
import { BACKDATE_MAX_DAYS, earliestBackdateDate, todayWibDate } from '~~/shared/monitoring-window'

const earliestDate = earliestBackdateDate()
const today = todayWibDate()
// Kosong berarti 24 jam terakhir; berisi tanggal berarti menelusuri satu hari penuh.
const selectedDate = ref('')
const activeParam = ref<string>(AWS_QC_PARAMETERS[0])

const query = computed(() => (selectedDate.value ? { date: selectedDate.value } : {}))
const { data, pending, error, refresh } = useLazyFetch<any>('/api/aws-maritim/performance', { query, server: false })

// Status memuat hanya dipakai setelah terpasang agar render server dan
// peramban tetap sama (lihat MawsPanel).
const terpasang = ref(false)
let pewaktu: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  terpasang.value = true
  pewaktu = setInterval(() => { if (!selectedDate.value) refresh() }, 5 * 60 * 1000)
})
onBeforeUnmount(() => { if (pewaktu) clearInterval(pewaktu) })
const sedangMemuat = computed(() => terpasang.value && pending.value)

const summary = computed(() => data.value?.summary || {})
// Stasiun dengan SLA terendah di atas, seperti tabel Monitoring MAWS.
const stations = computed<any[]>(() => [...(data.value?.stations || [])]
  .sort((a, b) => (a.slaPercent ?? -1) - (b.slaPercent ?? -1) || a.label.localeCompare(b.label, 'id')))
const tanpaKoordinat = computed(() => stations.value.filter(s => s.lat === null))

// ------------------------------------------------------------ format
const zonaWib = { timeZone: 'Asia/Jakarta' }
function tanggalJam(value?: string | number | null) {
  if (!value) return '-'
  return new Intl.DateTimeFormat('id-ID', { ...zonaWib, dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}
function jamSaja(value?: string | number | null) {
  if (!value) return '-'
  return new Intl.DateTimeFormat('id-ID', { ...zonaWib, hour: '2-digit', minute: '2-digit' }).format(new Date(value))
}
function rentangJam(start?: string | null) {
  if (!start) return '-'
  return `${jamSaja(start)}–${jamSaja(Date.parse(start) + 3600 * 1000)} WIB`
}
function umur(menit?: number | null) {
  if (menit === null || menit === undefined) return ''
  if (menit < 60) return `${menit} menit lalu`
  const jam = Math.floor(menit / 60)
  const sisa = menit % 60
  return sisa ? `${jam} jam ${sisa} menit lalu` : `${jam} jam lalu`
}
const satuan = (nilai: any, unit: string, digit = 1) => {
  if (nilai === null || nilai === undefined) return 'N/A'
  const angka = Number(nilai)
  return Number.isFinite(angka) ? `${angka.toFixed(digit)}${unit ? ` ${unit}` : ''}` : 'N/A'
}
const persen = (nilai: any) => (nilai === null || nilai === undefined ? '-' : `${nilai}%`)

// Status selalu tampil dengan ikon dan teks, tidak hanya warna.
const infoStatus: Record<string, { kelas: string; teks: string; ikon: any }> = {
  OK: { kelas: 'monitoring-ok', teks: 'OK', ikon: CheckCircle2 },
  WARNING: { kelas: 'monitoring-warning', teks: 'WARNING', ikon: AlertTriangle },
  'NOT OK': { kelas: 'monitoring-not-ok', teks: 'NOT OK', ikon: XCircle },
  'BELUM ADA LAPORAN': { kelas: 'aws-no-report', teks: 'Belum ada laporan', ikon: Clock3 }
}
const status = (value?: string | null) => (infoStatus[String(value)] || infoStatus['BELUM ADA LAPORAN'])!

// ------------------------------------------------------------ peta
const mapPoints = computed(() => stations.value.map(item => ({
  id: item.site,
  lat: item.lat,
  lon: item.lon,
  status: item.status,
  title: item.site,
  subtitle: `SLA ${persen(item.slaPercent)} · performa ${item.performanceScore ?? '-'}${item.asset ? ` · ${item.asset.code}` : ''}`,
  tooltipRows: [
    { label: 'Angin Maks', value: satuan(item.weather?.windMax, 'm/s') },
    { label: 'Arah Angin', value: item.weather?.windDirection === null || item.weather?.windDirection === undefined ? (item.weather?.windDirectionStatus || 'N/A') : satuan(item.weather.windDirection, '°', 0) },
    { label: 'Suhu Udara', value: satuan(item.weather?.tMean, '°C') },
    { label: 'Kelembapan', value: satuan(item.weather?.rhMean, '%') },
    { label: 'Tekanan', value: satuan(item.weather?.pMean, 'hPa') },
    { label: 'Curah Hujan', value: satuan(item.weather?.rain, 'mm') },
    { label: 'Radiasi', value: satuan(item.weather?.radiation, 'W/m²', 0) },
    { label: 'Suhu Air', value: satuan(item.weather?.wtMean, '°C') },
    { label: 'Tinggi Muka Air', value: satuan(item.weather?.wlMean, 'm', 2) },
    { label: 'Pembaruan', value: tanggalJam(item.updatedAt) }
  ]
})))

// ------------------------------------------------------------ QC
const qcRows = computed(() => stations.value.map(item => item.label))
const qcValues = computed(() => Object.fromEntries(stations.value.map(item => [item.label, item.qc || {}])))
const qcNotes = computed(() => Object.fromEntries(stations.value.map(item => [item.label, item.conditions || {}])))

const qcPerfChart = computed(() => {
  const rows = stations.value
    .map(item => ({ label: item.label, value: item.qcPerformance?.[activeParam.value] }))
    .filter(row => row.value !== null && row.value !== undefined)
    .sort((a, b) => a.value - b.value)
  return { labels: rows.map(row => row.label), values: rows.map(row => row.value) }
})
const avgParamPerf = computed(() => {
  const values = qcPerfChart.value.values
  if (!values.length) return 0
  return Math.round((values.reduce((sum: number, value: number) => sum + value, 0) / values.length) * 10) / 10
})

// ------------------------------------------------------------ tren 30 hari
const trendLabels = computed(() => (data.value?.daily || []).map((day: any) => day.date.slice(5)))
const trendSla = computed(() => (data.value?.daily || []).map((day: any) => day.averageSlaPercent ?? 0))
const trendOk = computed(() => (data.value?.daily || []).map((day: any) => day.ok))

const cakupanKurang = computed(() => stations.value.length > 0 && Math.max(...stations.value.map(s => s.hoursReported)) < (stations.value[0]?.hoursInRange || 0))
const jamDilaporkan = computed(() => Math.max(0, ...stations.value.map(s => s.hoursReported)))
</script>

<template>
  <div class="performance-panel">
    <p v-if="error" class="alert">Data AWS Maritim tidak dapat diambil saat ini: {{ (error.data as any)?.statusMessage || error.message }}</p>

    <div v-if="data && !selectedDate && data.latestReport?.late" class="alert perf-alert-banner">
      <AlertTriangle />
      <span v-if="data.latestReport.hourStart">
        Laporan hourly API terlambat: laporan terakhir untuk jam {{ rentangJam(data.latestReport.hourStart) }},
        {{ umur(data.latestReport.lagMinutes) }} sejak jam itu berakhir.
      </span>
      <span v-else>Belum ada laporan AWS Maritim yang tersimpan dari API monitoring.</span>
    </div>
    <p v-if="data?.storage?.lastError" class="alert">Sinkronisasi terakhir bermasalah: {{ data.storage.lastError }}</p>

    <section class="report-kpi perf-kpi aws-kpi" :class="{ 'kpi-memuat': sedangMemuat && !data }" :aria-busy="sedangMemuat">
      <div><span>Total Station</span><strong>{{ summary.total || 0 }}</strong></div>
      <div><span>OK</span><strong style="color:var(--ok)">{{ summary.ok || 0 }}</strong></div>
      <div><span>Warning</span><strong style="color:var(--warning)">{{ summary.warning || 0 }}</strong></div>
      <div><span>Not OK</span><strong style="color:var(--danger)">{{ summary.notOk || 0 }}</strong></div>
      <div><span>Rata-rata SLA</span><strong>{{ persen(summary.averageSlaPercent) }}</strong></div>
      <div><span>Jam Dinilai</span><strong class="kpi-small">{{ rentangJam(data?.statusHour) }}</strong></div>
    </section>

    <p v-if="cakupanKurang && data" class="muted aws-note">
      <Clock3 /> SLA dihitung dari {{ jamDilaporkan }} jam laporan yang sudah tersimpan (sejak {{ tanggalJam(data.storage?.oldestHour) }}).
      API hanya memberikan laporan jam terakhir, sehingga riwayat terkumpul sejak fitur ini berjalan.
    </p>

    <section class="perf-grid">
      <div class="info-card">
        <div class="panel-heading">
          <h2>Station Status</h2>
          <div class="aws-date">
            <button v-if="selectedDate" type="button" class="button ghost" @click="selectedDate = ''">24 jam terakhir</button>
            <input v-model="selectedDate" type="date" :min="earliestDate" :max="today" :title="`Dapat ditelusuri ${BACKDATE_MAX_DAYS} hari ke belakang, sejak ${earliestDate}`" />
          </div>
        </div>
        <p class="muted aws-range">
          {{ selectedDate ? `Tanggal ${selectedDate}` : '24 jam terakhir' }}<template v-if="data"> · {{ tanggalJam(data.rangeStart) }} – {{ tanggalJam(data.rangeEnd) }}</template>
        </p>
        <div class="table-wrap compact-table-wrap perf-table-wrap">
          <table class="aws-table">
            <thead><tr><th>Station</th><th>SLA</th><th>Performa</th><th>Status</th></tr></thead>
            <tbody>
              <tr v-for="item in stations" :key="item.site">
                <td>
                  {{ item.label }}
                  <small v-if="!item.asset" class="aws-unlinked">belum tertaut ke aset</small>
                </td>
                <td>{{ persen(item.slaPercent) }}</td>
                <td>{{ item.performanceScore ?? '-' }}</td>
                <td>
                  <span class="status-pill aws-status" :class="status(item.status).kelas">
                    <component :is="status(item.status).ikon" />{{ status(item.status).teks }}
                  </span>
                </td>
              </tr>
              <SkeletonBarisTabel v-if="sedangMemuat && !stations.length" :baris="6" :kolom="4" />
              <tr v-else-if="!stations.length"><td colspan="4" class="empty-cell">Tidak ada data.</td></tr>
            </tbody>
          </table>
        </div>
      </div>

      <div class="info-card">
        <div class="panel-heading"><h2>Network Map</h2></div>
        <ClientOnly><PerformanceMap :points="mapPoints" height="520px" /></ClientOnly>
        <p v-if="tanpaKoordinat.length" class="aws-map-note">
          <Link2 />
          <span>
            {{ tanpaKoordinat.length }} stasiun belum tampil di peta karena belum tertaut ke aset MOAMS:
            <strong>{{ tanpaKoordinat.map(s => s.site).join(', ') }}</strong>.
            Tautkan lewat tab Koneksi Monitoring pada aset yang sesuai.
          </span>
        </p>
      </div>
    </section>

    <section class="info-card">
      <div class="panel-heading">
        <h2>Parameter QC Status</h2>
        <div class="aws-qc-legend">
          <span><i class="qc-valid" />Baik</span>
          <span><i class="qc-probably-good" />Kemungkinan baik</span>
          <span><i class="qc-bad" />Kemungkinan buruk</span>
          <span><i class="qc-missing" />Buruk</span>
          <span><i class="qc-none" />Tidak ada data</span>
        </div>
      </div>
      <QcStatusGrid
        row-label="Station" skala="empat" :rows="qcRows" :parameters="[...AWS_QC_PARAMETERS]"
        :param-labels="AWS_PARAM_LABELS" :values="qcValues" :notes="qcNotes"
      />
      <p class="muted aws-caption">Flag QC dari laporan jam terakhir tiap stasiun. Arahkan kursor ke sel untuk melihat kondisi sensornya.</p>
    </section>

    <section class="info-card">
      <div class="panel-heading"><h2><Radio />Parameter QC Performance (%)</h2></div>
      <div class="tab-strip perf-param-tabs" role="tablist">
        <button v-for="param in AWS_QC_PARAMETERS" :key="param" type="button" :class="{ active: activeParam === param }" @click="activeParam = param">
          {{ AWS_PARAM_LABELS[param] }}
        </button>
      </div>
      <p class="muted">Rata-rata skor QC: <strong>{{ avgParamPerf }}%</strong> pada {{ selectedDate || '24 jam terakhir' }}</p>
      <ClientOnly><PerformanceBarChart :labels="qcPerfChart.labels" :values="qcPerfChart.values" satuan="skor QC" /></ClientOnly>
    </section>

    <section class="report-grid">
      <div class="panel report-card wide">
        <div class="panel-heading"><h2>Rata-rata SLA Jaringan ({{ BACKDATE_MAX_DAYS }} Hari)</h2></div>
        <ClientOnly v-if="trendLabels.length"><PerformanceTrendChart :labels="trendLabels" :values="trendSla" label="SLA" unit="%" /></ClientOnly>
        <p v-else class="muted">Belum ada laporan harian yang tersimpan.</p>
      </div>
      <div class="panel report-card wide">
        <div class="panel-heading"><h2>Jumlah Station OK ({{ BACKDATE_MAX_DAYS }} Hari)</h2></div>
        <ClientOnly v-if="trendLabels.length"><PerformanceVerticalBarChart :labels="trendLabels" :values="trendOk" satuan="station OK" /></ClientOnly>
        <p v-else class="muted">Belum ada laporan harian yang tersimpan.</p>
      </div>
    </section>

    <details class="info-card aws-method">
      <summary>Cara membaca halaman ini</summary>
      <div class="aws-method-grid">
        <div>
          <h4>SLA</h4>
          <p>Persentase data yang diterima dibanding yang diharapkan. Untuk rentang 24 jam atau satu tanggal, SLA adalah rata-rata SLA per jam yang sudah dilaporkan.</p>
        </div>
        <div>
          <h4>Status</h4>
          <p>Penilaian API untuk jam terakhir yang sudah selesai: <b>OK</b> bila SLA di atas 90%, <b>WARNING</b> 1–90%, <b>NOT OK</b> bila 0%.</p>
        </div>
        <div>
          <h4>Performa dan QC</h4>
          <p>Skor performa dari API menggabungkan SLA dan hasil QC. Flag QC: 1 baik, 2 kemungkinan baik, 3 kemungkinan buruk, 4 buruk.</p>
        </div>
        <div>
          <h4>Sumber data</h4>
          <p>API monitoring hourly (AWS Center), diperiksa tiap 10 menit dan disimpan {{ BACKDATE_MAX_DAYS }} hari. API menunda laporan satu jam. Posisi di peta diambil dari aset MOAMS yang tertaut.</p>
        </div>
      </div>
    </details>
  </div>
</template>

<style scoped>
.performance-panel { display: grid; gap: 16px; }
.performance-panel > .perf-grid { margin-bottom: 0; }
.kpi-small { font-size: 15px !important; }
@media (min-width: 1081px) { .aws-kpi { grid-template-columns: repeat(6, minmax(0, 1fr)); } }
.aws-note { display: flex; align-items: center; gap: 6px; margin: -4px 0 0; font-size: 13px; color: var(--th-warn-text, #92400e); }
.aws-note svg { width: 15px; height: 15px; flex: none; }
.aws-date { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.aws-range { margin: -4px 0 10px; font-size: 12.5px; }
/* Tabel global memakai lebar minimum 900px; di kolom sempit ini empat kolom
   harus muat tanpa menggulir ke samping agar kolom Status tidak tersembunyi. */
.aws-table { min-width: 0; }
.aws-table th:not(:first-child), .aws-table td:not(:first-child) { white-space: nowrap; }
.aws-table td small.aws-unlinked { display: block; color: var(--th-warn-text, #92400e); font-size: 11px; }
.aws-status { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }
.aws-status svg { width: 13px; height: 13px; }
.status-pill.aws-no-report { background: var(--th-surface-3, #e2e8f0); color: var(--th-text-2, #475569); }
.aws-map-note { display: flex; gap: 8px; align-items: flex-start; margin: 12px 0 0; padding: 10px 12px; border-radius: 8px; background: var(--th-tint-warn, #fffbeb); color: var(--th-warn-text, #78350f); font-size: 13px; line-height: 1.45; }
.aws-map-note svg { width: 16px; height: 16px; flex: none; margin-top: 2px; }
.aws-qc-legend { display: flex; flex-wrap: wrap; gap: 6px 12px; font-size: 12px; color: var(--muted); }
.aws-qc-legend span { display: inline-flex; align-items: center; gap: 5px; }
.aws-qc-legend i { width: 12px; height: 12px; border-radius: 3px; display: inline-block; }
.aws-caption { margin: 8px 0 0; font-size: 12.5px; }
.aws-method summary { cursor: pointer; font-weight: 700; font-size: 15px; }
.aws-method[open] summary { margin-bottom: 12px; }
.aws-method-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 12px 20px; }
.aws-method h4 { margin: 0 0 4px; font-size: 14px; }
.aws-method p { margin: 0; line-height: 1.55; color: var(--th-text-2, #334155); font-size: 13.5px; }
</style>
