<script setup lang="ts">
import { AlertTriangle, CheckCircle2, ChevronDown, Clock3, Info, Radar, XCircle } from 'lucide-vue-next'
import { BACKDATE_MAX_DAYS, earliestBackdateDate, todayWibDate } from '~~/shared/monitoring-window'
import { XBAND_SLOT_MINUTES, XBAND_SLA_TARGET_PERCENT } from '~~/shared/xband-sites'

const earliestDate = earliestBackdateDate()
const today = todayWibDate()
// Kosong berarti 24 jam terakhir; berisi tanggal berarti menelusuri satu hari penuh.
const selectedDate = ref('')
const chartHours = ref(24)

const query = computed(() => (selectedDate.value ? { date: selectedDate.value } : {}))
const { data, pending, error, refresh } = useLazyFetch<any>('/api/xband/performance', { query, server: false })

// Sama seperti halaman MAWS: status memuat hanya dipakai setelah terpasang agar
// hasil render server dan peramban tetap sama.
const terpasang = ref(false)
let pewaktu: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  terpasang.value = true
  // Laporan baru terbit sekali per jam, tetapi disegarkan tiap lima menit agar
  // laporan yang terbit di tengah jam cepat terlihat.
  pewaktu = setInterval(() => { if (!selectedDate.value) refresh() }, 5 * 60 * 1000)
})
onBeforeUnmount(() => { if (pewaktu) clearInterval(pewaktu) })
const sedangMemuat = computed(() => terpasang.value && pending.value)

const sites = computed<any[]>(() => data.value?.sites || [])
const summary = computed(() => data.value?.summary || {})

// ------------------------------------------------------------ format waktu
const zonaWib = { timeZone: 'Asia/Jakarta' }
function tanggalJam(value?: string | number | null) {
  if (!value) return '-'
  return new Intl.DateTimeFormat('id-ID', { ...zonaWib, dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}
function tanggalSaja(value?: string | number | null) {
  if (!value) return '-'
  return new Intl.DateTimeFormat('id-ID', { ...zonaWib, dateStyle: 'medium' }).format(new Date(value))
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

// ------------------------------------------------------------ status
// Status selalu tampil dengan ikon dan teks, tidak hanya warna.
const infoStatus: Record<string, { kelas: string; teks: string; ikon: any }> = {
  OK: { kelas: 'monitoring-ok', teks: 'OK', ikon: CheckCircle2 },
  WARNING: { kelas: 'monitoring-warning', teks: 'WARNING', ikon: AlertTriangle },
  'NOT OK': { kelas: 'monitoring-not-ok', teks: 'NOT OK', ikon: XCircle },
  'BELUM ADA LAPORAN': { kelas: 'xband-no-report', teks: 'Belum ada laporan', ikon: Clock3 }
}
const status = (value?: string | null) => (infoStatus[String(value)] || infoStatus['BELUM ADA LAPORAN'])!

// ------------------------------------------------------------ peta dan grafik
const mapPoints = computed(() => sites.value.map(site => ({
  id: site.site,
  lat: site.lat,
  lon: site.lon,
  status: site.status,
  title: `X-Band ${site.label}`,
  subtitle: site.asset ? `${site.asset.code} · ${site.asset.name}` : 'Belum tertaut ke aset MOAMS',
  tooltipRows: [
    { label: 'Jam dinilai', value: rentangJam(site.statusHour) },
    { label: 'Slot jam itu', value: site.slotsLastHour || '-' },
    { label: 'File jam itu', value: site.filesLastHour ?? '-' },
    { label: 'Availability', value: site.availabilityPercent === null ? '-' : `${site.availabilityPercent}%` },
    { label: 'Data terakhir', value: tanggalJam(site.lastDataAt) }
  ]
})))

// Jam-jam dalam rentang, dipotong sesuai pilihan periode grafik (6/12/24 jam).
const jamGrafik = computed(() => {
  const semua = sites.value[0]?.hours || []
  return selectedDate.value ? semua : semua.slice(-chartHours.value)
})
const labelJam = computed(() => jamGrafik.value.map((hour: any) => jamSaja(hour.start)))
const seriFile = computed(() => sites.value.map((site) => {
  const byStart = new Map(site.hours.map((hour: any) => [hour.start, hour]))
  return {
    label: site.label,
    values: jamGrafik.value.map((hour: any) => (byStart.get(hour.start) as any)?.totalFile ?? null)
  }
}))

const hariLabel = computed(() => (data.value?.daily || []).map((day: any) => day.date.slice(5)))
const seriHarian = computed(() => sites.value.map(site => ({
  label: site.label,
  values: (data.value?.daily || []).map((day: any) => day.sites?.[site.site]?.availabilityPercent ?? null)
})))

// Riwayat tersimpan belum menutup seluruh rentang, misalnya pada hari-hari
// pertama setelah fitur ini dipasang.
const jamDilaporkan = computed(() => Math.max(0, ...sites.value.map(site => site.hoursReported)))
const jamRentang = computed(() => sites.value[0]?.hoursInRange || 0)
const cakupanKurang = computed(() => sites.value.length > 0 && jamDilaporkan.value < jamRentang.value)

// ------------------------------------------------------------ slot yang hilang
const SLOT_MS = XBAND_SLOT_MINUTES * 60 * 1000

interface RentangHilang { site: string; mulai?: number; akhir?: number; slot?: number; teks?: string }

/**
 * API menuliskan slot yang hilang sebagai jam mulai slot dalam UTC ("03:30").
 * Slot itu diubah ke waktu utuh, lalu slot yang bersambung digabung menjadi
 * satu rentang WIB, termasuk yang menyeberang pergantian jam.
 */
const slotHilang = computed(() => {
  const hasil: RentangHilang[] = []
  for (const site of sites.value) {
    const waktu: number[] = []
    for (const item of site.missing) {
      const cocok = String(item.interval ?? '').match(/^(\d{2}):(\d{2})$/)
      if (!cocok) {
        hasil.push({ site: site.label, teks: typeof item.interval === 'string' ? item.interval : JSON.stringify(item.interval) })
        continue
      }
      waktu.push(Date.parse(`${String(item.hour).slice(0, 10)}T${cocok[1]}:${cocok[2]}:00Z`))
    }
    waktu.sort((a, b) => a - b)
    for (const mulai of waktu) {
      const terakhir = hasil[hasil.length - 1]
      if (terakhir && terakhir.site === site.label && terakhir.akhir === mulai) {
        terakhir.akhir = mulai + SLOT_MS
        terakhir.slot = (terakhir.slot || 0) + 1
      } else {
        hasil.push({ site: site.label, mulai, akhir: mulai + SLOT_MS, slot: 1 })
      }
    }
  }
  return hasil
})

function warnaSlot(hour: any) {
  if (!hour.reported) return 'slot-kosong'
  const rasio = hour.expectedSlot ? hour.receivedSlot / hour.expectedSlot : 0
  if (rasio >= 1) return 'slot-penuh'
  if (rasio > 0) return 'slot-sebagian'
  return 'slot-nol'
}
</script>

<template>
  <div class="performance-panel xband-panel">
    <p v-if="error" class="alert">Data X-Band tidak dapat diambil saat ini: {{ (error.data as any)?.statusMessage || error.message }}</p>

    <div v-if="data && !selectedDate && data.latestReport?.late" class="alert perf-alert-banner">
      <AlertTriangle />
      <span v-if="data.latestReport.hourStart">
        Laporan hourly API terlambat: laporan terakhir untuk jam {{ rentangJam(data.latestReport.hourStart) }},
        {{ umur(data.latestReport.lagMinutes) }} sejak jam itu berakhir.
      </span>
      <span v-else>Belum ada laporan X-Band yang tersimpan dari API monitoring.</span>
    </div>
    <p v-if="data?.storage?.lastError" class="alert">Sinkronisasi terakhir bermasalah: {{ data.storage.lastError }}</p>

    <!-- Penjelasan metode di atas halaman; klik untuk membuka/menutup -->
    <details class="info-card xband-method">
      <summary title="Klik untuk menampilkan atau menyembunyikan penjelasan"><span class="xband-method-ikon"><Info /></span>Cara membaca halaman ini<ChevronDown class="xband-method-panah" /></summary>
      <div class="xband-method-grid">
        <div>
          <h4>Availability</h4>
          <p>Satu jam dibagi enam slot {{ XBAND_SLOT_MINUTES }} menit. Sebuah slot dianggap tersedia bila memuat minimal satu file HRC. Availability adalah jumlah slot tersedia dibagi jumlah slot yang diharapkan.</p>
        </div>
        <div>
          <h4>Status</h4>
          <p>Mengikuti penilaian API untuk jam terakhir yang sudah selesai: <b>OK</b> bila SLA di atas 90%, <b>WARNING</b> 1–90%, <b>NOT OK</b> bila 0%. <b>Belum ada laporan</b> berarti API belum mengirim laporan jam itu, bukan berarti radar mati.</p>
        </div>
        <div>
          <h4>Target SLA</h4>
          <p>{{ XBAND_SLA_TARGET_PERCENT }}% untuk availability pada rentang yang dipilih, ditandai garis kecil pada gauge.</p>
        </div>
        <div>
          <h4>Sumber data</h4>
          <p>API monitoring hourly, diperiksa tiap 10 menit dan disimpan {{ BACKDATE_MAX_DAYS }} hari. API menunda laporan satu jam, sehingga data terbaru wajar berumur sekitar satu hingga dua jam.</p>
        </div>
      </div>
    </details>

    <!-- Ringkasan -->
    <section class="report-kpi perf-kpi xband-kpi" :class="{ 'kpi-memuat': sedangMemuat && !data }" :aria-busy="sedangMemuat">
      <div><span>Total Site</span><strong>{{ summary.total || 0 }}</strong></div>
      <div><span>OK</span><strong style="color:var(--ok)">{{ summary.ok || 0 }}</strong></div>
      <div><span>Warning</span><strong style="color:var(--warning)">{{ summary.warning || 0 }}</strong></div>
      <div><span>Not OK</span><strong style="color:var(--danger)">{{ summary.notOk || 0 }}</strong></div>
      <div><span>Rata-rata Availability</span><strong>{{ summary.averageAvailabilityPercent ?? '-' }}{{ summary.averageAvailabilityPercent != null ? '%' : '' }}</strong></div>
      <div>
        <span>Jam Dinilai</span>
        <strong class="kpi-small">{{ rentangJam(sites[0]?.statusHour) }}</strong>
      </div>
    </section>

    <!-- Pilihan rentang -->
    <section class="info-card xband-toolbar">
      <div class="xband-range">
        <strong>{{ selectedDate ? `Tanggal ${selectedDate}` : '24 jam terakhir' }}</strong>
        <span v-if="data" class="muted">{{ tanggalJam(data.rangeStart) }} – {{ tanggalJam(data.rangeEnd) }}</span>
        <small v-if="cakupanKurang" class="xband-coverage">
          <Clock3 /> Berdasarkan {{ jamDilaporkan }} dari {{ jamRentang }} jam laporan. Riwayat tersimpan sejak {{ tanggalJam(data?.storage?.oldestHour) }}.
        </small>
      </div>
      <div class="xband-toolbar-controls">
        <button v-if="selectedDate" type="button" class="button ghost" @click="selectedDate = ''">24 jam terakhir</button>
        <label>
          <span>Telusuri tanggal</span>
          <input v-model="selectedDate" type="date" :min="earliestDate" :max="today" :title="`Dapat ditelusuri ${BACKDATE_MAX_DAYS} hari ke belakang, sejak ${earliestDate}`" />
        </label>
      </div>
    </section>

    <!-- Kartu per site: gauge dan fakta pentingnya -->
    <section class="xband-cards">
      <article v-for="site in sites" :key="site.site" class="info-card xband-card" :class="`status-${status(site.status).kelas}`">
        <header>
          <div>
            <h3><Radar /> {{ site.label }}</h3>
            <NuxtLink v-if="site.asset" :to="`/assets/${site.asset.id}`" class="xband-asset" :title="site.asset.name">
              {{ site.asset.code }}
            </NuxtLink>
            <span v-else class="xband-asset muted">Belum tertaut ke aset</span>
          </div>
          <span class="status-pill xband-status" :class="status(site.status).kelas">
            <component :is="status(site.status).ikon" />{{ status(site.status).teks }}
          </span>
        </header>

        <XbandGauge :value="site.availabilityPercent" :target="XBAND_SLA_TARGET_PERCENT" :size="210" />

        <div class="xband-sla-row">
          <span v-if="site.slaStatus" class="xband-sla" :class="site.slaStatus === 'MEMENUHI SLA' ? 'lulus' : 'gagal'">
            <component :is="site.slaStatus === 'MEMENUHI SLA' ? CheckCircle2 : XCircle" />
            {{ site.slaStatus === 'MEMENUHI SLA' ? 'Memenuhi SLA' : 'Di bawah SLA' }}
          </span>
          <span class="muted">{{ site.receivedSlot }} dari {{ site.expectedSlot }} slot terisi</span>
        </div>

        <dl class="xband-facts">
          <div><dt>Jam dinilai</dt><dd>{{ rentangJam(site.statusHour) }}</dd></div>
          <div><dt>Slot jam itu</dt><dd>{{ site.slotsLastHour || '-' }}</dd></div>
          <div><dt>File jam itu</dt><dd>{{ site.filesLastHour ?? '-' }}</dd></div>
          <div><dt>Total file</dt><dd>{{ site.totalFile.toLocaleString('id-ID') }}</dd></div>
        </dl>

        <footer>
          <span>Data terakhir</span>
          <strong>{{ tanggalJam(site.lastDataAt) }}</strong>
          <small v-if="site.ageMinutes != null">{{ umur(site.ageMinutes) }}</small>
        </footer>
      </article>
      <SkeletonTabel v-if="sedangMemuat && !sites.length" :baris="3" :kolom="6" />
      <p v-else-if="!sites.length" class="muted">Belum ada data.</p>
    </section>

    <!-- Peta dan grafik file per jam -->
    <section class="xband-row xband-top">
      <div class="info-card">
        <div class="panel-heading"><h2>Peta Site</h2></div>
        <ClientOnly><PerformanceMap :points="mapPoints" height="330px" /></ClientOnly>
      </div>
      <div class="info-card">
        <div class="panel-heading">
          <h2>File HRC per Jam</h2>
          <div v-if="!selectedDate" class="tab-strip xband-period" role="tablist">
            <button v-for="jam in [6, 12, 24]" :key="jam" type="button" :class="{ active: chartHours === jam }" @click="chartHours = jam">{{ jam }} jam</button>
          </div>
        </div>
        <ClientOnly><XbandLineChart :labels="labelJam" :series="seriFile" y-title="File per jam" :height="300" /></ClientOnly>
        <p class="muted xband-caption">Jumlah file adalah hasil pengamatan, bukan target: tiap site membuat HRC dengan selang yang berbeda.</p>
      </div>
    </section>

    <!-- Grid slot -->
    <section class="info-card">
      <div class="panel-heading">
        <h2>Slot {{ XBAND_SLOT_MINUTES }} Menit per Jam</h2>
        <div class="xband-legend">
          <span><i class="slot-penuh" />Lengkap</span>
          <span><i class="slot-sebagian" />Sebagian</span>
          <span><i class="slot-nol" />Tanpa data</span>
          <span><i class="slot-kosong" />Belum ada laporan</span>
        </div>
      </div>
      <div class="table-wrap xband-slot-wrap">
        <table class="xband-slot-table">
          <thead>
            <tr><th>Site</th><th v-for="hour in (sites[0]?.hours || [])" :key="hour.start">{{ jamSaja(hour.start).slice(0, 2) }}</th></tr>
          </thead>
          <tbody>
            <tr v-for="site in sites" :key="site.site">
              <th>{{ site.label }}</th>
              <td
                v-for="hour in site.hours" :key="hour.start" :class="warnaSlot(hour)"
                :title="hour.reported ? `${rentangJam(hour.start)}: ${hour.receivedSlot}/${hour.expectedSlot} slot, ${hour.totalFile} file` : `${rentangJam(hour.start)}: belum ada laporan`"
              >{{ hour.reported ? hour.receivedSlot : '' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="muted xband-caption">Angka di tiap kotak adalah jumlah slot yang terisi dari 6 slot per jam (kolom = jam WIB). Arahkan kursor ke kotak untuk melihat jumlah file.</p>
    </section>

    <!-- Riwayat harian dan slot yang hilang -->
    <section class="xband-row xband-bottom">
      <div class="info-card">
        <div class="panel-heading"><h2>Availability Harian ({{ BACKDATE_MAX_DAYS }} Hari)</h2></div>
        <ClientOnly v-if="hariLabel.length"><XbandLineChart :labels="hariLabel" :series="seriHarian" unit="%" :max="100" y-title="Availability (%)" :height="260" /></ClientOnly>
        <p v-else class="muted">Belum ada laporan harian yang tersimpan.</p>
        <p class="muted xband-caption">Dari laporan harian API; satu titik ditambahkan setiap hari untuk tanggal kemarin.</p>
      </div>
      <div class="info-card">
        <div class="panel-heading"><h2>Slot yang Hilang</h2><strong v-if="slotHilang.length" class="xband-count">{{ slotHilang.length }}</strong></div>
        <ul v-if="slotHilang.length" class="xband-missing">
          <li v-for="(item, index) in slotHilang" :key="index">
            <strong>{{ item.site }}</strong>
            <span v-if="item.mulai !== undefined">{{ tanggalSaja(item.mulai) }}, {{ jamSaja(item.mulai) }}–{{ jamSaja(item.akhir) }} WIB</span>
            <span v-else>{{ item.teks }}</span>
            <small v-if="item.slot">{{ item.slot }} slot · {{ item.slot * XBAND_SLOT_MINUTES }} menit</small>
          </li>
        </ul>
        <p v-else class="xband-missing-empty"><CheckCircle2 /> Tidak ada slot yang hilang pada rentang ini.</p>
      </div>
    </section>

  </div>
</template>

<style scoped>
.performance-panel { display: grid; gap: 16px; }
.kpi-small { font-size: 15px !important; }
/* Enam KPI dalam satu baris di layar lebar; mengikuti aturan bawaan di layar sempit. */
@media (min-width: 1081px) { .xband-kpi { grid-template-columns: repeat(6, minmax(0, 1fr)); } }

/* Pilihan rentang */
.xband-toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px 20px; }
.xband-range { display: grid; gap: 3px; }
.xband-range strong { font-size: 16px; }
.xband-coverage { display: flex; align-items: center; gap: 6px; color: var(--th-warn-text, #92400e); font-size: 12.5px; }
.xband-coverage svg { width: 14px; height: 14px; flex: none; }
.xband-toolbar-controls { display: flex; flex-wrap: wrap; align-items: end; gap: 10px; }
.xband-toolbar-controls label { display: grid; gap: 4px; font-size: 12px; font-weight: 600; color: var(--muted); }

/* Kartu site */
.xband-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 16px; }
.xband-card { display: grid; gap: 12px; align-content: start; border-top: 4px solid var(--th-line, #cbd5e1); }
.xband-card.status-monitoring-ok { border-top-color: var(--ok); }
.xband-card.status-monitoring-warning { border-top-color: #d97706; }
.xband-card.status-monitoring-not-ok { border-top-color: var(--danger); }
.xband-card header { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; }
.xband-card h3 { margin: 0; display: flex; align-items: center; gap: 7px; font-size: 18px; }
.xband-card h3 svg { width: 19px; height: 19px; color: var(--primary); }
.xband-asset { display: inline-block; margin-top: 3px; font-size: 12.5px; font-weight: 600; }
.xband-status { display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; }
.xband-status svg { width: 14px; height: 14px; }
.status-pill.xband-no-report { background: var(--th-surface-3, #e2e8f0); color: var(--th-text-2, #475569); }
.xband-sla-row { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 6px 10px; margin-top: -6px; font-size: 12.5px; }
.xband-sla { display: inline-flex; align-items: center; gap: 5px; padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; }
.xband-sla svg { width: 14px; height: 14px; }
.xband-sla.lulus { background: var(--th-tint-ok, #dcfce7); color: var(--th-ok-text, #166534); }
.xband-sla.gagal { background: var(--th-tint-danger, #fee2e2); color: var(--th-danger-text, #991b1b); }
.xband-facts { margin: 0; display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.xband-facts > div { background: var(--th-surface-2, #f8fafc); border: 1px solid var(--th-line, #eef2f7); border-radius: 8px; padding: 8px 10px; display: grid; gap: 2px; }
.xband-facts dt { color: var(--muted); font-size: 11.5px; }
.xband-facts dd { margin: 0; font-weight: 700; font-size: 14px; }
.xband-card footer { display: grid; gap: 1px; padding-top: 10px; border-top: 1px solid var(--line); }
.xband-card footer span { color: var(--muted); font-size: 11.5px; }
.xband-card footer strong { font-size: 14px; }
.xband-card footer small { color: var(--muted); font-size: 12px; }

/* Baris dua kolom */
.xband-row { display: grid; gap: 16px; }
.xband-top { grid-template-columns: minmax(0, 1fr) minmax(0, 2fr); }
.xband-bottom { grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); }
@media (max-width: 1080px) { .xband-top, .xband-bottom { grid-template-columns: minmax(0, 1fr); } }
.xband-caption { margin: 8px 0 0; font-size: 12.5px; }
.xband-period button { padding: 4px 10px; }

/* Grid slot */
.xband-legend { display: flex; flex-wrap: wrap; gap: 6px 14px; font-size: 12px; color: var(--muted); }
.xband-legend span { display: inline-flex; align-items: center; gap: 5px; }
.xband-legend i { width: 12px; height: 12px; border-radius: 3px; display: inline-block; }
.xband-slot-wrap { overflow-x: auto; }
.xband-slot-table { border-collapse: separate; border-spacing: 3px; min-width: 760px; width: 100%; }
.xband-slot-table th, .xband-slot-table td { text-align: center; padding: 7px 2px; font-size: 12px; }
.xband-slot-table thead th { color: var(--muted); font-weight: 600; }
.xband-slot-table tbody th { text-align: left; white-space: nowrap; padding-right: 10px; }
.xband-slot-table td { border-radius: 4px; font-weight: 700; }
.slot-penuh { background: var(--th-tint-ok, #dcfce7); color: var(--th-ok-text, #166534); }
.slot-sebagian { background: var(--th-tint-warn, #fef3c7); color: var(--th-warn-text, #92400e); }
.slot-nol { background: var(--th-tint-danger, #fee2e2); color: var(--th-danger-text, #991b1b); }
.slot-kosong { background: var(--th-surface-3, #f1f5f9); color: var(--th-muted, #94a3b8); }

/* Slot yang hilang */
.xband-count { background: var(--th-tint-danger, #fee2e2); color: var(--th-danger-text, #991b1b); border-radius: 999px; padding: 2px 10px; font-size: 13px; }
.xband-missing { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; max-height: 300px; overflow-y: auto; }
.xband-missing li { display: grid; grid-template-columns: auto 1fr; gap: 1px 10px; padding: 9px 12px; border-radius: 8px; background: var(--th-tint-danger, #fef2f2); border-left: 3px solid var(--danger); }
.xband-missing li strong { grid-row: span 2; align-self: center; min-width: 64px; }
.xband-missing li small { color: var(--muted); }
.xband-missing-empty { display: flex; align-items: center; gap: 8px; margin: 0; color: var(--th-ok-text, #166534); background: var(--th-tint-ok, #f0fdf4); padding: 12px; border-radius: 8px; }
.xband-missing-empty svg { width: 18px; height: 18px; }

/* Penjelasan metode */
.xband-method { padding-block: 12px; }
.xband-method summary { display: flex; align-items: center; gap: 10px; cursor: pointer; font-weight: 700; font-size: 15px; list-style: none; user-select: none; }
.xband-method summary::-webkit-details-marker { display: none; }
.xband-method-ikon { display: inline-grid; place-items: center; width: 28px; height: 28px; border-radius: 50%; background: var(--th-tint-info, #e0efff); color: #005bac; flex: none; transition: background .15s, color .15s; }
.xband-method-ikon svg { width: 18px; height: 18px; }
.xband-method summary:hover .xband-method-ikon, .xband-method[open] .xband-method-ikon { background: #005bac; color: #fff; }
.xband-method-panah { width: 18px; height: 18px; margin-left: auto; color: var(--th-muted, #64748b); transition: transform .2s; }
.xband-method[open] .xband-method-panah { transform: rotate(180deg); }
.xband-method[open] summary { margin-bottom: 12px; }
.xband-method-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 12px 20px; }
.xband-method h4 { margin: 0 0 4px; font-size: 14px; }
.xband-method p { margin: 0; line-height: 1.55; color: var(--th-text-2, #334155); font-size: 13.5px; }
</style>
