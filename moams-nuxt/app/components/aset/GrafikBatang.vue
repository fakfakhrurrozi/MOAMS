<script setup lang="ts">
import { Bar } from 'vue-chartjs'
import { BarElement, CategoryScale, Chart as ChartJS, Legend, LinearScale, Tooltip } from 'chart.js'
import { BarChart3, Table2 } from 'lucide-vue-next'
import { labelNilaiBatang } from '~/utils/chart-label-nilai'

ChartJS.register(CategoryScale, LinearScale, BarElement, Tooltip, Legend)

/**
 * Kartu grafik batang untuk dashboard Visualisasi Aset.
 * - satu seri: satu warna, tanpa legenda (judul kartu menamai seri);
 * - beberapa seri: warna kategorikal berurutan tetap, legenda di bawah, bertumpuk;
 * - nilai ditulis di ujung batang (kecuali bertumpuk) dan tersedia tampilan tabel,
 *   sehingga makna tidak bergantung pada warna saja.
 */
export interface SeriGrafik { label: string, values: number[], color?: string }

const props = withDefaults(defineProps<{
  judul: string
  keterangan?: string
  labels: string[]
  series: SeriGrafik[]
  horizontal?: boolean
  /** Warna per batang (seri tunggal), mis. warna status. */
  warnaBatang?: string[]
  satuan?: string
  tinggi?: number
  kosong?: string
  /** Baris lengkap untuk tampilan tabel bila grafiknya diringkas (seri tunggal). */
  tabelLengkap?: Array<{ label: string, value: number }>
}>(), { horizontal: false, satuan: '', kosong: 'Belum ada data.' })

// Urutan kategorikal tetap (tervalidasi: CVD ΔE ≥ 9 antar-tetangga, permukaan putih).
const KATEGORIKAL = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6', '#e34948']
const WARNA_TUNGGAL = '#2a78d6'

const tabel = ref(false)
const bertumpuk = computed(() => props.series.length > 1)
const adaData = computed(() => props.series.some(s => s.values.some(v => v > 0)))
const tinggiPx = computed(() => props.tinggi || (props.horizontal ? Math.max(160, props.labels.length * 30 + 40) : 260))

const chartData = computed(() => ({
  labels: props.labels,
  datasets: props.series.map((s, i) => ({
    label: s.label,
    data: s.values,
    backgroundColor: !bertumpuk.value && props.warnaBatang ? props.warnaBatang : s.color || (bertumpuk.value ? KATEGORIKAL[i % KATEGORIKAL.length] : WARNA_TUNGGAL),
    borderColor: '#ffffff',
    borderWidth: bertumpuk.value ? { top: 2, bottom: 0, left: 0, right: 0 } : 0,
    borderRadius: bertumpuk.value ? 0 : 4,
    borderSkipped: 'start' as const,
    maxBarThickness: props.horizontal ? 18 : 34,
    minBarLength: bertumpuk.value ? 0 : 2
  }))
}))

const chartOptions = computed(() => ({
  indexAxis: props.horizontal ? 'y' as const : 'x' as const,
  responsive: true,
  maintainAspectRatio: false,
  animation: false as const,
  interaction: { mode: 'index' as const, intersect: false, axis: props.horizontal ? 'y' as const : 'x' as const },
  layout: { padding: { right: props.horizontal && !bertumpuk.value ? 34 : 6, top: props.horizontal || bertumpuk.value ? 0 : 16 } },
  plugins: {
    legend: { display: bertumpuk.value, position: 'bottom' as const, labels: { boxWidth: 10, boxHeight: 10, color: '#334155', font: { size: 12 } } },
    tooltip: {
      callbacks: {
        label: (ctx: any) => `${bertumpuk.value ? `${ctx.dataset.label}: ` : ''}${ctx.parsed[props.horizontal ? 'x' : 'y']}${props.satuan ? ` ${props.satuan}` : ''}`,
        footer: (items: any[]) => bertumpuk.value && items.length > 1
          ? `Total: ${items.reduce((t, it) => t + it.parsed[props.horizontal ? 'x' : 'y'], 0)}${props.satuan ? ` ${props.satuan}` : ''}`
          : ''
      }
    }
  },
  scales: {
    x: {
      stacked: bertumpuk.value,
      beginAtZero: true,
      grid: { display: props.horizontal, color: '#eef2f7' },
      border: { display: false },
      ticks: { color: '#64748b', font: { size: 11 }, precision: 0, autoSkip: !props.horizontal && props.labels.length > 14, maxRotation: 0 }
    },
    y: {
      stacked: bertumpuk.value,
      beginAtZero: true,
      grid: { display: !props.horizontal, color: '#eef2f7' },
      border: { display: false },
      ticks: { color: props.horizontal ? '#334155' : '#64748b', font: { size: props.horizontal ? 12 : 11 }, precision: 0, autoSkip: false }
    }
  }
}))

const plugins = computed(() => (bertumpuk.value ? [] : [labelNilaiBatang()]))
const totalPerLabel = computed(() => props.labels.map((_, i) => props.series.reduce((t, s) => t + (s.values[i] || 0), 0)))
</script>

<template>
  <section class="info-card grafik-kartu">
    <header>
      <div>
        <h3>{{ judul }}</h3>
        <p v-if="keterangan">{{ keterangan }}</p>
      </div>
      <button
        v-if="adaData" class="icon-button grafik-tombol" type="button" :aria-pressed="tabel"
        :title="tabel ? 'Tampilkan grafik' : 'Tampilkan sebagai tabel'" @click="tabel = !tabel"
      >
        <component :is="tabel ? BarChart3 : Table2" />
      </button>
    </header>
    <p v-if="!adaData" class="muted grafik-kosong">{{ kosong }}</p>
    <div v-else-if="!tabel" class="grafik-kanvas" :style="{ height: `${tinggiPx}px` }">
      <Bar :data="chartData" :options="chartOptions as any" :plugins="plugins" />
    </div>
    <div v-else class="grafik-tabel tanpa-kartu">
      <table>
        <thead>
          <tr><th /><th v-for="s in series" :key="s.label">{{ series.length > 1 ? s.label : (satuan || 'Jumlah') }}</th><th v-if="series.length > 1">Total</th></tr>
        </thead>
        <tbody v-if="tabelLengkap">
          <tr v-for="baris in tabelLengkap" :key="baris.label"><th scope="row">{{ baris.label }}</th><td>{{ baris.value }}</td></tr>
        </tbody>
        <tbody v-else>
          <tr v-for="(lbl, i) in labels" :key="lbl">
            <th scope="row">{{ lbl }}</th>
            <td v-for="s in series" :key="s.label">{{ s.values[i] }}</td>
            <td v-if="series.length > 1"><b>{{ totalPerLabel[i] }}</b></td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<style scoped>
.grafik-kartu { display: grid; gap: 10px; align-content: start; }
.grafik-kartu header { display: flex; gap: 10px; justify-content: space-between; align-items: flex-start; }
.grafik-kartu h3 { margin: 0; font-size: 15px; }
.grafik-kartu header p { margin: 3px 0 0; color: var(--muted); font-size: 12.5px; }
.grafik-tombol { width: 34px; height: 34px; min-height: 34px; flex: 0 0 auto; }
.grafik-tombol svg { width: 16px; height: 16px; }
.grafik-kanvas { position: relative; min-width: 0; }
.grafik-kosong { margin: 0; padding: 24px 0; text-align: center; }
.grafik-tabel { max-height: 420px; overflow: auto; }
.grafik-tabel table { width: 100%; min-width: 0; font-size: 13px; border-collapse: collapse; }
.grafik-tabel th, .grafik-tabel td { padding: 6px 8px; text-align: right; border-bottom: 1px solid var(--th-line, #eef2f7); }
.grafik-tabel th[scope="row"], .grafik-tabel thead th:first-child { text-align: left; font-weight: 600; }
</style>
