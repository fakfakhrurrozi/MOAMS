<script setup lang="ts">
import { AlertTriangle, Radio } from 'lucide-vue-next'
import { MAWS_PARAM_LABELS, MAWS_QC_PARAMETERS } from '~~/shared/maws-coordinates'
import { BACKDATE_MAX_DAYS, earliestBackdateDate } from '~~/shared/monitoring-window'

const today = new Date().toISOString().slice(0, 10)
// Monitoring MAWS hanya menyimpan 30 hari terakhir, jadi tanggal yang lebih tua
// tidak ditawarkan sama sekali alih-alih dibiarkan dipilih lalu ditolak.
const earliestDate = earliestBackdateDate()
const selectedDate = ref(today)
const activeParam = ref<string>(MAWS_QC_PARAMETERS[0])
const dayStart = computed(() => `${selectedDate.value}T00:00:00.000Z`)
// Waktu "sekarang" dicatat sekali, bukan dihitung di dalam computed: saat
// render server, computed tidak di-cache, sehingga new Date() di dalamnya
// menghasilkan kunci useFetch yang berbeda di setiap pembacaan dan Nuxt gagal
// dengan "Cannot set properties of undefined (setting '_initialCachedData')".
const akhirHariIni = ref(new Date().toISOString())
watch(selectedDate, (tanggal) => {
  if (tanggal === today) akhirHariIni.value = new Date().toISOString()
})
const dayEnd = computed(() => selectedDate.value === today ? akhirHariIni.value : `${selectedDate.value}T23:59:59.000Z`)

// Diambil di sisi peramban agar pemuatan halaman tidak tertahan Elasticsearch.
const { data: stationData, pending: stationsPending, error: stationsError } = useLazyFetch<any>('/api/maws/stations', {
  query: { date: selectedDate }, server: false
})
const { data: qcPerfData } = useLazyFetch<any>('/api/maws/qc-performance', {
  query: { start: dayStart, end: dayEnd }, server: false
})
const { data: trendData } = useLazyFetch<any>('/api/maws/trend', { server: false })

// Data MAWS sengaja diambil di peramban agar halaman tidak tertahan Elasticsearch.
// Akibatnya status "sedang memuat" hanya benar setelah komponen terpasang; bila
// dipakai langsung, server merender "Tidak ada data." sementara peramban
// merender "Memuat...", dan hasil hidrasinya tidak cocok.
const terpasang = ref(false)
onMounted(() => { terpasang.value = true })
const sedangMemuat = computed(() => terpasang.value && stationsPending.value)

const stations = computed(() => [...(stationData.value?.stations || [])].sort((a, b) => a.akurasi - b.akurasi))
const onlineCount = computed(() => stationData.value?.online || 0)
const totalStation = computed(() => stationData.value?.totalStation || 0)
const alertThreshold = 20
const showAlert = computed(() => totalStation.value > 0 && onlineCount.value < alertThreshold)

// Sumber MAWS mengirim suhu dalam Kelvin dan tekanan dalam Pascal. Nilai itu
// dikonversi sebelum ditampilkan; dasbor lain menampilkannya mentah sehingga
// suhu udara terbaca 306 °C dan tekanan 100927 hPa.
const suhu = (nilai: any) => {
  if (nilai === null || nilai === undefined) return 'N/A'
  const angka = Number(nilai)
  if (!Number.isFinite(angka)) return 'N/A'
  return `${(angka > 150 ? angka - 273.15 : angka).toFixed(1)} °C`
}
const tekanan = (nilai: any) => {
  if (nilai === null || nilai === undefined) return 'N/A'
  const angka = Number(nilai)
  if (!Number.isFinite(angka)) return 'N/A'
  return `${(angka > 10000 ? angka / 100 : angka).toFixed(1)} hPa`
}
const satuan = (nilai: any, unit: string, digit = 1) => {
  if (nilai === null || nilai === undefined) return 'N/A'
  const angka = Number(nilai)
  return Number.isFinite(angka) ? `${angka.toFixed(digit)} ${unit}` : 'N/A'
}

const mapPoints = computed(() => stations.value.map((item: any) => ({
  id: item.station,
  lat: item.lat,
  lon: item.lon,
  status: item.status,
  title: item.station,
  subtitle: `${item.jumlahData} observasi · akurasi ${item.akurasi}%`,
  tooltipRows: [
    { label: 'Angin', value: satuan(item.raw?.wind_force, 'm/s') },
    { label: 'Arah Angin', value: satuan(item.raw?.wind_direction, '°') },
    { label: 'Suhu Udara', value: suhu(item.raw?.temperature) },
    { label: 'Suhu Laut', value: suhu(item.raw?.sea_temperature) },
    { label: 'Kelembapan', value: satuan(item.raw?.avg_relative_humidity, '%') },
    { label: 'Tekanan', value: tekanan(item.raw?.pressure) },
    { label: 'Curah Hujan', value: satuan(item.raw?.rr, 'mm') },
    { label: 'pH Air Laut', value: satuan(item.raw?.ph_sea, '', 2) },
    { label: 'Pembaruan', value: formatDateTime(item.messageDate) }
  ]
})))

const qcGridValues = computed(() => {
  const result: Record<string, Record<string, number | null>> = {}
  for (const item of stations.value) result[item.station] = item.qc || {}
  return result
})

const qcPerfChart = computed(() => {
  const rows = [...(qcPerfData.value?.stations || [])].sort((a: any, b: any) => (a[activeParam.value] || 0) - (b[activeParam.value] || 0))
  return { labels: rows.map((row: any) => row.station), values: rows.map((row: any) => row[activeParam.value] || 0) }
})

const avgParamPerf = computed(() => {
  const values = qcPerfChart.value.values
  if (!values.length) return 0
  return Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 10) / 10
})

const trendLabels = computed(() => (trendData.value?.days || []).map((day: any) => day.date?.slice(5)))
const trendAkurasi = computed(() => (trendData.value?.days || []).map((day: any) => day.avgAkurasi))
const trendOnline = computed(() => (trendData.value?.days || []).map((day: any) => day.onlineStation))

function formatDateTime(value?: string | null) {
  if (!value) return '-'
  return new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' }).format(new Date(value))
}
</script>

<template>
  <div class="performance-panel">
    <p v-if="stationsError" class="alert">Data MAWS tidak dapat diambil saat ini: {{ (stationsError.data as any)?.statusMessage || stationsError.message }}</p>

    <div v-if="showAlert" class="alert perf-alert-banner">
      <AlertTriangle />
      <span>Hanya {{ onlineCount }} dari {{ totalStation }} station online ({{ stationData?.onlinePercent }}%) &mdash; di bawah ambang minimum {{ alertThreshold }} station.</span>
    </div>

    <section class="report-kpi perf-kpi" :class="{ 'kpi-memuat': sedangMemuat && !stations.length }" :aria-busy="sedangMemuat">
      <div><span>Total Station</span><strong>{{ totalStation }}</strong></div>
      <div><span>Online</span><strong style="color:var(--ok)">{{ onlineCount }}</strong></div>
      <div><span>Offline</span><strong style="color:var(--danger)">{{ stationData?.offline || 0 }}</strong></div>
      <div><span>Availability</span><strong>{{ stationData?.onlinePercent || 0 }}%</strong></div>
      <div><span>Last Update</span><strong class="kpi-small">{{ formatDateTime(stationData?.lastUpdate) }}</strong></div>
    </section>

    <section class="perf-grid">
      <div class="info-card">
        <div class="panel-heading">
          <h2>Station Status</h2>
          <input v-model="selectedDate" type="date" :min="earliestDate" :max="today" :title="`Dapat ditelusuri ${BACKDATE_MAX_DAYS} hari ke belakang, sejak ${earliestDate}`" />
        </div>
        <div class="table-wrap compact-table-wrap perf-table-wrap">
          <table>
            <thead><tr><th>Station</th><th>Data</th><th>Akurasi</th><th>Status</th></tr></thead>
            <tbody>
              <tr v-for="item in stations" :key="item.station">
                <td>{{ item.station }}</td>
                <td>{{ item.jumlahData }}</td>
                <td>{{ item.akurasi }}%</td>
                <td><span class="status-pill" :class="item.status === 'ON' ? 'monitoring-ok' : 'monitoring-not-ok'">{{ item.status }}</span></td>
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
      </div>
    </section>

    <section class="info-card">
      <div class="panel-heading"><h2>Parameter QC Status</h2></div>
      <QcStatusGrid row-label="Station" :rows="stations.map((item) => item.station)" :parameters="[...MAWS_QC_PARAMETERS]" :param-labels="MAWS_PARAM_LABELS" :values="qcGridValues" />
    </section>

    <section class="info-card">
      <div class="panel-heading"><h2><Radio />Parameter QC Performance (%)</h2></div>
      <div class="tab-strip perf-param-tabs" role="tablist">
        <button v-for="param in MAWS_QC_PARAMETERS" :key="param" type="button" :class="{ active: activeParam === param }" @click="activeParam = param">
          {{ MAWS_PARAM_LABELS[param] }}
        </button>
      </div>
      <p class="muted">Rata-rata: <strong>{{ avgParamPerf }}%</strong> valid pada {{ selectedDate }}</p>
      <ClientOnly><PerformanceBarChart :labels="qcPerfChart.labels" :values="qcPerfChart.values" /></ClientOnly>
    </section>

    <section class="report-grid">
      <div class="panel report-card wide">
        <div class="panel-heading"><h2>Rata-rata Akurasi Jaringan (30 Hari)</h2></div>
        <ClientOnly><PerformanceTrendChart :labels="trendLabels" :values="trendAkurasi" label="Akurasi" unit="%" /></ClientOnly>
      </div>
      <div class="panel report-card wide">
        <div class="panel-heading"><h2>Jumlah Station Online (30 Hari)</h2></div>
        <ClientOnly><PerformanceVerticalBarChart :labels="trendLabels" :values="trendOnline" :threshold="alertThreshold" satuan="station online" /></ClientOnly>
      </div>
    </section>
  </div>
</template>

<style scoped>
.performance-panel { display: grid; gap: 16px; }
.performance-panel > .perf-grid { margin-bottom: 0; }
.kpi-small { font-size: 16px !important; }
</style>
