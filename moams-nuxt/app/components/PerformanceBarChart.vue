<script setup lang="ts">
import { Bar } from 'vue-chartjs'
import {
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  Tooltip
} from 'chart.js'
import { labelNilaiBatang } from '~/utils/chart-label-nilai'

ChartJS.register(CategoryScale, LinearScale, BarElement, Tooltip, Legend)

const props = defineProps<{
  labels: string[]
  values: number[]
  height?: number
  /** Kata setelah persen di tooltip, mis. "valid" atau "skor QC". */
  satuan?: string
}>()

function colorFor(value: number) {
  if (value >= 80) return '#16a34a'
  if (value >= 40) return '#ca8a04'
  return '#dc2626'
}

function kelas(value: number) {
  if (value >= 80) return 'Baik (≥ 80%)'
  if (value >= 40) return 'Sedang (40–79%)'
  return value > 0 ? 'Buruk (< 40%)' : 'Tidak ada data valid (0%)'
}

const chartData = computed(() => ({
  labels: props.labels,
  datasets: [{
    data: props.values,
    backgroundColor: props.values.map(colorFor),
    borderRadius: 4,
    barThickness: 16,
    // Nilai 0% tetap tampak sebagai batang tipis agar bisa diarahkan kursor.
    minBarLength: 3
  }]
}))

const chartOptions = computed(() => ({
  indexAxis: 'y' as const,
  responsive: true,
  maintainAspectRatio: false,
  layout: { padding: { right: 44 } },
  // Tooltip muncul di sepanjang baris stasiun, termasuk yang nilainya 0%.
  interaction: { mode: 'index' as const, axis: 'y' as const, intersect: false },
  plugins: {
    legend: { display: false },
    tooltip: {
      callbacks: {
        label: (context: any) => `${context.formattedValue}% ${props.satuan || 'valid'}`,
        afterLabel: (context: any) => `Kategori: ${kelas(Number(context.raw) || 0)}`
      }
    }
  },
  scales: {
    x: { min: 0, max: 100, grid: { color: '#eef1f6' }, ticks: { callback: (value: any) => `${value}%` } },
    y: { grid: { display: false } }
  }
}))
</script>

<template>
  <div>
    <div :style="{ height: `${height || Math.max(labels.length * 22, 320)}px` }">
      <Bar :data="chartData" :options="chartOptions" :plugins="[labelNilaiBatang('%')]" />
    </div>
    <p class="bar-legend">
      <span><i style="background:#16a34a" />Baik ≥ 80%</span>
      <span><i style="background:#ca8a04" />Sedang 40–79%</span>
      <span><i style="background:#dc2626" />Buruk &lt; 40% (0% = tidak ada data valid)</span>
      <span class="muted">Arahkan kursor ke baris stasiun untuk melihat rinciannya.</span>
    </p>
  </div>
</template>

<style scoped>
.bar-legend { display: flex; flex-wrap: wrap; gap: 6px 16px; margin: 10px 0 0; font-size: 12.5px; color: var(--th-text-2, #334155); }
.bar-legend span { display: inline-flex; align-items: center; gap: 6px; }
.bar-legend i { width: 12px; height: 12px; border-radius: 3px; display: inline-block; }
</style>
