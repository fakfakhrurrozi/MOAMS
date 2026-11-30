<script setup lang="ts">
import { Line } from 'vue-chartjs'
import {
  CategoryScale,
  Chart as ChartJS,
  Filler,
  Legend,
  LineElement,
  LinearScale,
  PointElement,
  Tooltip
} from 'chart.js'

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Filler, Tooltip, Legend)

const props = defineProps<{
  labels: string[]
  values: number[]
  label: string
  unit?: string
  targetLine?: number
  height?: number
}>()

const chartData = computed(() => ({
  labels: props.labels,
  datasets: [{
    label: props.label,
    data: props.values,
    borderColor: '#005bac',
    backgroundColor: 'rgba(0, 91, 172, 0.08)',
    fill: true,
    tension: 0.25,
    pointRadius: 3,
    borderWidth: 2
  }]
}))

const chartOptions = computed(() => ({
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { display: false },
    tooltip: {
      callbacks: {
        label: (context: any) => `${context.formattedValue}${props.unit || ''}`
      }
    }
  },
  scales: {
    x: { grid: { display: false } },
    y: { beginAtZero: true, grid: { color: '#eef1f6' }, ticks: { callback: (value: any) => `${value}${props.unit || ''}` } }
  }
}))
</script>

<template>
  <div :style="{ height: `${height || 320}px` }">
    <Line :data="chartData" :options="chartOptions" />
  </div>
</template>
