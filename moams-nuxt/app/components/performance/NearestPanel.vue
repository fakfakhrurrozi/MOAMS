<script setup lang="ts">
import { AlertTriangle, Crosshair, FileText, History, LocateFixed, RotateCcw, Search, Ship } from 'lucide-vue-next'
import { CoordinateParseError, formatDms, parseCoordinate } from '~~/shared/coordinate-parser'
import { BACKDATE_MAX_DAYS, isWithinBackdate } from '~~/shared/monitoring-window'

const emit = defineEmits<{
  'show-trajectory': [focus: Record<string, any>]
}>()

const ZONES = [
  { value: 'WIB', label: 'WIB (UTC+7)', offset: 7, timeZone: 'Asia/Jakarta' },
  { value: 'WITA', label: 'WITA (UTC+8)', offset: 8, timeZone: 'Asia/Makassar' },
  { value: 'WIT', label: 'WIT (UTC+9)', offset: 9, timeZone: 'Asia/Jayapura' }
]
const WINDOW_OPTIONS = [1, 3, 6, 12]
const RESULT_LIMIT = 10
const HOUR = 3600 * 1000

const route = useRoute()
const router = useRouter()
const queryText = (key: string) => typeof route.query[key] === 'string' ? String(route.query[key]) : ''

// Isian disimpan pada URL supaya hasil pencarian kejadian bisa dibagikan lewat tautan.
const form = reactive({
  label: queryText('label'),
  coordinate: queryText('coord'),
  date: queryText('date'),
  time: queryText('time'),
  zone: ZONES.some(zone => zone.value === queryText('tz')) ? queryText('tz') : 'WIB',
  windowHours: WINDOW_OPTIONS.includes(Number(queryText('window'))) ? Number(queryText('window')) : 3
})

const parsed = computed(() => {
  if (!form.coordinate.trim()) return null
  try {
    return { ok: true as const, ...parseCoordinate(form.coordinate) }
  } catch (error) {
    return { ok: false as const, error: error instanceof CoordinateParseError ? error.message : 'Koordinat tidak dapat dibaca.' }
  }
})

const mapTarget = computed(() => parsed.value?.ok ? { lat: parsed.value.latitude, lon: parsed.value.longitude } : null)
const selectedZone = computed(() => ZONES.find(zone => zone.value === form.zone) || ZONES[0]!)

const incidentUtc = computed(() => {
  if (!form.date || !form.time) return ''
  const [year = NaN, month = NaN, day = NaN] = form.date.split('-').map(Number)
  const [hour = NaN, minute = NaN] = form.time.split(':').map(Number)
  if (![year, month, day, hour, minute].every(Number.isFinite)) return ''
  return new Date(Date.UTC(year, month - 1, day, hour - selectedZone.value.offset, minute)).toISOString()
})

// Kecelakaan kerap dilaporkan terlambat, jadi kejadian yang lebih tua dari masa
// simpan MOAMS tetap dicari langsung ke Elasticsearch. Yang tidak tersedia untuk
// kejadian selama itu hanyalah trajectory, karena titiknya sudah dihapus.
const beyondStorage = computed(() => Boolean(incidentUtc.value) && !isWithinBackdate(Date.parse(incidentUtc.value)))

const loading = ref(false)
const errorMessage = ref('')
const result = ref<any>(null)
const searched = reactive({ label: '', zone: ZONES[0]! })

async function search() {
  errorMessage.value = ''
  if (!parsed.value) {
    errorMessage.value = 'Isi koordinat kejadian terlebih dahulu.'
    return
  }
  if (!parsed.value.ok) {
    errorMessage.value = parsed.value.error
    return
  }
  if (Boolean(form.date) !== Boolean(form.time)) {
    errorMessage.value = 'Lengkapi tanggal dan jam kejadian, atau kosongkan keduanya.'
    return
  }

  loading.value = true
  try {
    result.value = await $fetch('/api/nearest', {
      query: {
        lat: parsed.value.latitude,
        lon: parsed.value.longitude,
        time: incidentUtc.value || undefined,
        windowHours: form.windowHours,
        limit: RESULT_LIMIT
      }
    })
    searched.label = form.label.trim()
    searched.zone = selectedZone.value
    await router.replace({
      query: {
        coord: form.coordinate.trim(),
        ...(form.label.trim() ? { label: form.label.trim() } : {}),
        ...(form.date ? { date: form.date } : {}),
        ...(form.time ? { time: form.time } : {}),
        tz: form.zone,
        window: String(form.windowHours)
      }
    })
  } catch (error: any) {
    errorMessage.value = error?.data?.statusMessage || 'Pencarian gagal. Coba lagi.'
  } finally {
    loading.value = false
  }
}

function resetForm() {
  Object.assign(form, { label: '', coordinate: '', date: '', time: '', zone: 'WIB', windowHours: 3 })
  result.value = null
  errorMessage.value = ''
  router.replace({ query: {} })
}

// Mode menandai dimatikan secara bawaan supaya klik pada peta — misalnya saat
// hendak menekan marker aloptama — tidak ikut memindahkan titik kejadian.
const pickEnabled = ref(false)

function pickFromMap(lat: number, lon: number) {
  form.coordinate = `${lat.toFixed(5)}, ${lon.toFixed(5)}`
}

function openTrajectory(item: any) {
  const time = Date.parse(result.value.vaws.time)
  const span = Math.max(result.value.vaws.windowHours, 3) * HOUR
  emit('show-trajectory', {
    imei: item.imei,
    vessel: item.vessel,
    from: new Date(time - span).toISOString(),
    to: new Date(time + span).toISOString(),
    incidentTime: result.value.vaws.time,
    incidentLabel: searched.label,
    incident: { lat: result.value.target.latitude, lon: result.value.target.longitude },
    estimated: { lat: item.latitude, lon: item.longitude },
    distanceKm: item.distanceKm,
    zone: { value: searched.zone.value, timeZone: searched.zone.timeZone }
  })
}

onMounted(() => {
  if (parsed.value?.ok) search()
})

const kmFormat = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const formatKm = (value: number) => `${kmFormat.format(value)} km`
const formatNumber = (value: number | null | undefined, digits = 1) =>
  value === null || value === undefined ? '-' : Number(value).toLocaleString('id-ID', { minimumFractionDigits: digits, maximumFractionDigits: digits })

function formatZoneTime(iso?: string | null, withDate = true) {
  if (!iso) return '-'
  const text = new Intl.DateTimeFormat('id-ID', {
    timeZone: searched.zone.timeZone,
    ...(withDate ? { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' } : {}),
    hour: '2-digit',
    minute: '2-digit'
  }).format(new Date(iso))
  return `${text} ${searched.zone.value}`
}

function formatGap(minutes: number) {
  if (!minutes) return 'tepat pada jam kejadian'
  const absolute = Math.abs(minutes)
  const text = absolute >= 60
    ? `${Math.floor(absolute / 60)} jam${absolute % 60 ? ` ${absolute % 60} mnt` : ''}`
    : `${absolute} mnt`
  return minutes > 0 ? `${text} setelah kejadian` : `${text} sebelum kejadian`
}

function statusClass(status?: string) {
  if (status === 'NORMAL') return 'monitoring-ok'
  if (status === 'WARNING') return 'monitoring-warning'
  return 'monitoring-not-ok'
}

function statusText(item: any) {
  if (item.monitoringStatus === 'NORMAL') return 'OK'
  if (item.monitoringStatus === 'WARNING') return 'WARNING'
  return 'NOT OK'
}

function positionBasis(item: any) {
  if (item.basis === 'INTERPOLASI') {
    return `Estimasi antara laporan ${formatZoneTime(item.reportBefore, false)} dan ${formatZoneTime(item.reportAfter, false)}`
  }
  if (item.basis === 'LAPORAN') return `Laporan ${formatZoneTime(item.reportTime, false)}, tepat pada jam kejadian`
  return `Laporan ${formatZoneTime(item.reportTime, false)} (${formatGap(item.gapMinutes)})`
}

function weatherText(item: any) {
  const weather = item.weather
  if (!weather) return '-'
  const parts = []
  if (weather.windSpeed !== null) parts.push(`Angin ${formatNumber(weather.windSpeed)} m/s${weather.windDirection !== null ? ` dari ${formatNumber(weather.windDirection, 0)}°` : ''}`)
  if (weather.pressure !== null) parts.push(`${formatNumber(weather.pressure)} hPa`)
  return parts.join(' · ') || '-'
}
</script>

<template>
  <div class="performance-panel">
    <div class="nearest-layout">
      <form class="form-panel nearest-form" @submit.prevent="search">
        <div class="panel-heading"><h2><Crosshair />Lokasi dan Waktu Kejadian</h2></div>

        <div class="form-grid single-column">
          <label>
            <span>Nama Kejadian</span>
            <input v-model="form.label" maxlength="120" placeholder="Nama kejadian atau kapal" />
          </label>

          <label>
            <span>Koordinat Kejadian</span>
            <textarea v-model="form.coordinate" rows="2" spellcheck="false" placeholder="4°59'12,96&quot;S 121°21'9.24&quot;E" />
            <small>Derajat-menit-detik, derajat-menit, atau desimal. Boleh ditempel langsung dari laporan, digeser pada peta, atau ditaruh lewat tombol "Tandai titik di peta".</small>
          </label>

          <div v-if="parsed" class="coordinate-readout" :class="{ invalid: !parsed.ok }">
            <template v-if="parsed.ok">
              <strong>Terbaca sebagai</strong>
              <span>{{ formatDms(parsed.latitude, 'lat') }} &middot; {{ formatDms(parsed.longitude, 'lon') }}</span>
              <code>{{ parsed.latitude.toFixed(5) }}, {{ parsed.longitude.toFixed(5) }}</code>
              <p v-for="warning in parsed.warnings" :key="warning" class="coordinate-warning"><AlertTriangle />{{ warning }}</p>
            </template>
            <template v-else>
              <strong>Belum dapat dibaca</strong>
              <span>{{ parsed.error }}</span>
            </template>
          </div>

          <div class="nearest-time-grid">
            <label><span>Tanggal</span><input v-model="form.date" type="date" /></label>
            <label><span>Jam</span><input v-model="form.time" type="time" /></label>
            <label>
              <span>Zona</span>
              <select v-model="form.zone"><option v-for="zone in ZONES" :key="zone.value" :value="zone.value">{{ zone.label }}</option></select>
            </label>
          </div>

          <label>
            <span>Toleransi Waktu VAWS</span>
            <select v-model.number="form.windowHours">
              <option v-for="hours in WINDOW_OPTIONS" :key="hours" :value="hours">± {{ hours }} jam dari kejadian</option>
            </select>
            <small>VAWS memerlukan waktu kejadian karena kapal terus bergerak. Tanpa waktu, hanya aloptama tetap yang dicari.</small>
          </label>

          <p v-if="beyondStorage" class="muted backdate-note">
            Kejadian ini lebih tua dari {{ BACKDATE_MAX_DAYS }} hari. Pencarian tetap dijalankan langsung ke Elasticsearch,
            tetapi jalur kapal (trajectory) tidak tersedia karena penyimpanan MOAMS hanya {{ BACKDATE_MAX_DAYS }} hari terakhir.
          </p>
        </div>

        <p v-if="errorMessage" class="alert">{{ errorMessage }}</p>
        <div class="form-actions">
          <button class="button primary" type="submit" :disabled="loading"><span v-if="loading" class="putar" aria-hidden="true" /><Search v-else />{{ loading ? 'Mencari...' : 'Cari Aloptama Terdekat' }}</button>
          <button class="button ghost" type="button" @click="resetForm"><RotateCcw />Reset</button>
          <NuxtLink
            v-if="result && parsed?.ok && form.date && form.time" class="button ghost"
            :to="{ path: '/reports/kecelakaan-kapal', query: { coord: form.coordinate.trim(), label: form.label.trim() || undefined, date: form.date, time: form.time, tz: form.zone } }"
            title="Buat kasus laporan kecelakaan kapal dengan lokasi dan waktu ini"
          ><FileText />Buat Laporan Kecelakaan</NuxtLink>
        </div>
      </form>

      <div class="info-card nearest-map-card">
        <ClientOnly>
          <NearestMap
            :target="mapTarget" :fixed="result?.fixed || []" :vaws="result?.vaws?.vessels || []"
            :pick-enabled="pickEnabled" @pick="pickFromMap" @toggle-pick="pickEnabled = !pickEnabled"
          />
        </ClientOnly>
      </div>
    </div>

    <template v-if="result">
      <div class="info-card">
        <div class="panel-heading">
          <h2><LocateFixed />{{ result.fixed.length }} Aloptama Tetap Terdekat</h2>
          <span class="muted">dari {{ result.fixedTotal }} aloptama berkoordinat</span>
        </div>
        <p class="muted nearest-note">
          <strong>{{ searched.label || 'Titik kejadian' }}</strong>
          &middot; {{ formatDms(result.target.latitude, 'lat') }} {{ formatDms(result.target.longitude, 'lon') }}.
          Arah dihitung dari titik kejadian menuju aloptama. Status dan performance adalah ringkasan harian terbaru
          (laporan {{ result.monitoring.reportDate || '-' }}), bukan kondisi pada jam kejadian.
        </p>
        <div class="table-wrap">
          <table class="nearest-table">
            <thead>
              <tr><th>#</th><th>Jarak</th><th>Arah</th><th>Aloptama</th><th>Kategori</th><th>Lokasi</th><th>Status</th><th>Performance</th></tr>
            </thead>
            <tbody>
              <tr v-for="(item, index) in result.fixed" :key="item.id">
                <td><span class="rank-badge">{{ Number(index) + 1 }}</span></td>
                <td class="distance-cell">{{ formatKm(item.distanceKm) }}</td>
                <td class="nowrap-cell">{{ item.direction }}<small>{{ item.bearing }}°</small></td>
                <td><NuxtLink :to="`/assets/${item.id}`"><strong>{{ item.code }}</strong></NuxtLink><small class="cell-sub">{{ item.name }}</small></td>
                <td>{{ item.categoryLabel }}</td>
                <td>{{ item.regencyLabel }}, {{ item.provinceLabel }}</td>
                <td>
                  <span class="status-pill" :class="statusClass(item.monitoringStatus)" :title="item.monitoringSystem ? item.monitoringStatus : 'Belum terhubung ke monitoring'">{{ statusText(item) }}</span>
                </td>
                <td>{{ item.availabilityPercent == null ? '-' : `${item.availabilityPercent}%` }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div class="info-card">
        <div class="panel-heading">
          <h2><Ship />VAWS Terdekat pada Waktu Kejadian</h2>
          <span v-if="result.vaws && !result.vaws.error" class="muted">
            {{ result.vaws.vesselsInWindow }} dari {{ result.vaws.vesselsTotal }} kapal melapor dalam ± {{ result.vaws.windowHours }} jam
          </span>
        </div>

        <p v-if="!result.vaws" class="muted">
          Isi tanggal dan jam kejadian lalu cari ulang untuk menampilkan VAWS yang berada paling dekat pada saat kejadian.
        </p>
        <p v-else-if="result.vaws.error" class="alert">{{ result.vaws.error }}</p>
        <p v-else-if="!result.vaws.vessels.length" class="muted">
          Tidak ada VAWS yang melapor dalam ± {{ result.vaws.windowHours }} jam dari {{ formatZoneTime(result.vaws.time) }}.
          Coba perbesar toleransi waktu.
        </p>
        <template v-else>
          <p class="muted nearest-note">
            Waktu kejadian <strong>{{ formatZoneTime(result.vaws.time) }}</strong>.
            Posisi kapal diestimasi di antara laporan sebelum dan sesudah kejadian; hasil uji terhadap kapal yang melapor
            tiap 15 menit menunjukkan galat median sekitar 1,7 km.
            Sumber: <strong>{{ result.vaws.source === 'TRAJECTORY' ? 'trajectory tersimpan MOAMS' : 'Elasticsearch (di luar masa simpan trajectory)' }}</strong>.
          </p>
          <div class="table-wrap">
            <table class="nearest-table">
              <thead>
                <tr><th>#</th><th>Jarak</th><th>Arah</th><th>Kapal</th><th>Posisi Estimasi</th><th>Gerak Kapal</th><th>Cuaca di Kapal</th><th>Dasar Posisi</th><th></th></tr>
              </thead>
              <tbody>
                <tr v-for="(item, index) in result.vaws.vessels" :key="item.imei">
                  <td><span class="rank-badge vaws">V{{ Number(index) + 1 }}</span></td>
                  <td class="distance-cell">{{ formatKm(item.distanceKm) }}</td>
                  <td class="nowrap-cell">{{ item.direction }}<small>{{ item.bearing }}°</small></td>
                  <td>
                    <NuxtLink v-if="item.assetId" :to="`/assets/${item.assetId}`"><strong>{{ item.vessel }}</strong></NuxtLink>
                    <strong v-else>{{ item.vessel }}</strong>
                    <small class="cell-sub">{{ item.assetCode || `IMEI ${item.imei}` }}</small>
                  </td>
                  <td class="nowrap-cell">{{ formatDms(item.latitude, 'lat') }}<small>{{ formatDms(item.longitude, 'lon') }}</small></td>
                  <td class="nowrap-cell">{{ formatNumber(item.speedKnots) }} knot<small>haluan {{ formatNumber(item.courseDegrees, 0) }}°</small></td>
                  <td>{{ weatherText(item) }}</td>
                  <td>{{ positionBasis(item) }}</td>
                  <td>
                    <button
                      class="button ghost compact-button" type="button" :disabled="beyondStorage"
                      :title="beyondStorage ? `Trajectory hanya tersimpan ${BACKDATE_MAX_DAYS} hari terakhir` : 'Lihat jalur kapal di sekitar waktu kejadian'"
                      @click="openTrajectory(item)"
                    ><History />Trajectory</button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
      </div>
    </template>
  </div>
</template>

<style scoped>
.performance-panel { display: grid; gap: 16px; }
.nearest-layout { display: grid; gap: 16px; align-items: stretch; grid-template-columns: minmax(320px, 420px) minmax(0, 1fr); }
.nearest-form { margin: 0; }
.panel-heading h2 { display: inline-flex; gap: 8px; align-items: center; }
.panel-heading h2 svg { width: 18px; height: 18px; color: var(--primary); }
.nearest-map-card { min-height: 520px; padding: 0; overflow: hidden; }
.nearest-time-grid { display: grid; gap: 10px; grid-template-columns: 1.3fr 1fr 1.25fr; }
.coordinate-readout { display: grid; padding: 10px 12px; gap: 3px; font-size: 13px; background: var(--th-tint-ok, #f0fdf4); border: 1px solid var(--th-tint-ok-line, #bbf7d0); border-radius: 8px; }
.coordinate-readout.invalid { background: var(--th-tint-danger, #fef2f2); border-color: var(--th-tint-danger-line, #fecaca); }
.coordinate-readout code { color: var(--muted); font-size: 12px; }
.coordinate-warning { display: flex; margin: 4px 0 0; gap: 6px; align-items: flex-start; color: var(--th-warn-text, #b45309); }
.backdate-note { margin: 0; padding: 8px 10px; border-left: 3px solid #f59e0b; border-radius: 4px; background: var(--th-tint-warn, #fffbeb); color: var(--th-warn-text, #92400e); }
.coordinate-warning svg { width: 15px; height: 15px; margin-top: 2px; flex: 0 0 auto; }
.nearest-note { margin: 0 0 12px; font-size: 13px; line-height: 1.5; }
.rank-badge { display: inline-grid; width: 28px; height: 28px; place-items: center; color: #fff; font-size: 12px; font-weight: 800; background: var(--primary); border-radius: 999px; }
.rank-badge.vaws { background: #16a34a; border-radius: 7px; }
.distance-cell { font-weight: 800; white-space: nowrap; }
.nowrap-cell { white-space: nowrap; }
.nowrap-cell small, .cell-sub { display: block; color: var(--muted); font-size: 12px; }
.compact-button { min-height: 32px; padding: 5px 10px; font-size: 12px; white-space: nowrap; }
.compact-button svg { width: 14px; height: 14px; }
@media (max-width: 1100px) {
  .nearest-layout { grid-template-columns: minmax(0, 1fr); }
  .nearest-map-card { min-height: 380px; }
}
@media (max-width: 720px) {
  /* Tanggal dan jam berdampingan, zona waktu di baris sendiri. */
  .nearest-time-grid { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
  .nearest-time-grid > :last-child { grid-column: 1 / -1; }
  .nearest-time-grid input, .nearest-time-grid select { min-width: 0; width: 100%; }
}
</style>
