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
  threshold?: number
  height?: number
  /** Keterangan nilai di tooltip, mis. "station online". */
  satuan?: string
}>()

const chartData = computed(() => ({
  labels: props.labels,
  datasets: [{
    data: props.values,
    backgroundColor: props.values.map(value =>
      props.threshold != null && value < props.threshold ? '#dc2626' : '#005bac'),
    borderRadius: 4,
    // Nilai 0 tetap tampak sebagai batang tipis agar bisa diarahkan kursor.
    minBarLength: 3
  }]
}))

const chartOptions = computed(() => ({
  responsive: true,
  maintainAspectRatio: false,
  layout: { padding: { top: 18 } },
  // Tooltip muncul di sepanjang kolom tanggal, termasuk yang nilainya 0.
  interaction: { mode: 'index' as const, axis: 'x' as const, intersect: false },
  plugins: {
    legend: { display: false },
    tooltip: {
      callbacks: {
        label: (context: any) => `${context.formattedValue} ${props.satuan || ''}`.trim(),
        afterLabel: (context: any) => props.threshold != null && Number(context.raw) < props.threshold
          ? `Di bawah ambang minimum ${props.threshold}` : ''
      }
    }
  },
  scales: {
    x: { grid: { display: false } },
    y: { beginAtZero: true, grid: { color: '#eef1f6' } }
  }
}))
</script>

<template>
  <div>
    <div :style="{ height: `${height || 300}px` }">
      <Bar :data="chartData" :options="chartOptions" :plugins="[labelNilaiBatang()]" />
    </div>
    <p v-if="threshold != null" class="bar-legend">
      <span><i style="background:#005bac" />Memenuhi ambang ({{ threshold }} atau lebih)</span>
      <span><i style="background:#dc2626" />Di bawah ambang {{ threshold }}</span>
    </p>
  </div>
</template>

<style scoped>
.bar-legend { display: flex; flex-wrap: wrap; gap: 6px 16px; margin: 10px 0 0; font-size: 12.5px; color: var(--th-text-2, #334155); }
.bar-legend span { display: inline-flex; align-items: center; gap: 6px; }
.bar-legend i { width: 12px; height: 12px; border-radius: 3px; display: inline-block; }
</style>
