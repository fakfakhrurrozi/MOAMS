<script setup lang="ts">
import { Line } from 'vue-chartjs'
import { Chart as ChartJS, Legend, LineElement, LinearScale, PointElement, Tooltip } from 'chart.js'
import { formatWaktu } from '~~/shared/insiden'

ChartJS.register(LinearScale, PointElement, LineElement, Tooltip, Legend)

/**
 * Time series satu variabel, satu seri per stasiun/kapal. Sumbu X adalah
 * waktu (ms) yang diberi label pada zona tampilan. Nilai null memutus garis,
 * sehingga celah data tidak tampak seperti pengamatan.
 */
const props = defineProps<{
  seri: Array<{ label: string; titik: Array<{ x: number; y: number | null }> }>
  zona: string
  kejadianMs: number
  xMin: number
  xMax: number
  yLabel: string
  unit: string
  arah?: boolean
  /** Titik tanpa garis, untuk sampel yang tidak berurutan (satelit). */
  titikSaja?: boolean
}>()

const palet = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#8e5cd9', '#e87ba4', '#3fb6c9', '#7a7a7a']
const bentuk = ['circle', 'rect', 'triangle', 'rectRot', 'crossRot', 'star', 'rectRounded', 'cross']

const data = computed(() => ({
  datasets: props.seri.map((s, i) => ({
    label: s.label,
    data: s.titik,
    borderColor: palet[i % palet.length],
    backgroundColor: palet[i % palet.length],
    pointStyle: bentuk[i % bentuk.length],
    pointRadius: props.arah || props.titikSaja ? 2.5 : 1.6,
    // Ketebalan garis juga dipakai penanda silang/bintang; tanpa ini penandanya tak terlihat.
    borderWidth: 1.6,
    showLine: !props.arah && !props.titikSaja,
    spanGaps: false,
    tension: 0
  }))
}))

// Garis vertikal waktu kejadian digambar plugin kecil, tanpa pustaka anotasi.
// Array plugin dibuat sekali, tidak setiap render.
const garisKejadian = {
  id: 'garisKejadian',
  afterDatasetsDraw(chart: any) {
    const x = chart.scales.x.getPixelForValue(props.kejadianMs)
    const { top, bottom } = chart.chartArea
    const ctx = chart.ctx
    ctx.save()
    ctx.strokeStyle = '#dc2626'
    ctx.setLineDash([5, 4])
    ctx.lineWidth = 1.4
    ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, bottom); ctx.stroke()
    ctx.setLineDash([])
    ctx.fillStyle = '#dc2626'
    ctx.font = '700 11px sans-serif'
    ctx.fillText('Kejadian', x + 4, top + 12)
    ctx.restore()
  }
}

const plugins = [garisKejadian]

const options = computed(() => ({
  responsive: true,
  maintainAspectRatio: false,
  animation: false as const,
  interaction: { mode: 'nearest' as const, intersect: false },
  plugins: {
    legend: { position: 'top' as const, align: 'end' as const, labels: { usePointStyle: true, boxHeight: 6, padding: 12, font: { size: 11 } } },
    tooltip: {
      callbacks: {
        title: (items: any[]) => items.length ? formatWaktu(items[0].parsed.x, props.zona) : '',
        label: (c: any) => `${c.dataset.label}: ${c.parsed.y?.toLocaleString('id-ID', { maximumFractionDigits: props.arah ? 0 : 2 })} ${props.unit}`
      }
    }
  },
  scales: {
    x: {
      type: 'linear' as const,
      min: props.xMin,
      max: props.xMax,
      // Tanda sumbu pada jam bulat (zona Indonesia berselisih jam bulat dari UTC),
      // dengan langkah 1/2/3/6/12 jam agar tidak lebih dari ~9 tanda.
      afterBuildTicks: (axis: any) => {
        const jam = 3600_000
        const langkah = [1, 2, 3, 6, 12, 24].find(j => (props.xMax - props.xMin) / (j * jam) <= 9) || 24
        const mulai = Math.ceil(props.xMin / (langkah * jam)) * langkah * jam
        const ticks = []
        for (let t = mulai; t <= props.xMax; t += langkah * jam) ticks.push({ value: t })
        axis.ticks = ticks
      },
      ticks: {
        callback: (v: number | string) => {
          const [tanggal, jam] = formatWaktu(Number(v), props.zona, { tanpaZona: true }).split(' ')
          return jam === '00:00' ? tanggal!.slice(0, 5) : jam
        }
      },
      grid: { color: '#f1f4f8' }
    },
    y: {
      title: { display: true, text: props.yLabel },
      ...(props.arah ? { min: 0, max: 360, ticks: { stepSize: 90, callback: (v: number | string) => ({ 0: '0 U', 90: '90 T', 180: '180 S', 270: '270 B', 360: '360 U' } as any)[v] ?? v } } : {}),
      grid: { color: '#eef1f6' }
    }
  }
}))
</script>

<template>
  <div class="insiden-chart">
    <Line :data="data" :options="options" :plugins="plugins" />
  </div>
</template>

<style scoped>
/* Chart.js butuh wadah relatif khusus yang boleh menyusut; tanpa min-width: 0 canvas
   tidak ikut mengecil saat lebar halaman berubah dan menumpuk ke kartu sebelahnya. */
.insiden-chart { position: relative; height: 280px; width: 100%; min-width: 0; }
</style>
