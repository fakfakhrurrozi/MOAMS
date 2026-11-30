<script setup lang="ts">
import { Line } from 'vue-chartjs'
import {
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LineElement,
  LinearScale,
  PointElement,
  Tooltip
} from 'chart.js'

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Legend)

// Satu garis per site. Nilai null (jam tanpa laporan) dibiarkan putus, bukan
// digambar sebagai nol, supaya tidak terbaca sebagai radar yang mati.
const props = defineProps<{
  labels: string[]
  series: Array<{ label: string; values: Array<number | null> }>
  unit?: string
  yTitle?: string
  max?: number
  height?: number
}>()

// Urutan warna kategorikal tetap (lolos uji buta warna). Hijau dan merah tidak
// dipakai karena dicadangkan untuk status. Bentuk penanda yang berbeda per site
// membuat garis tetap terbedakan tanpa bergantung pada warna.
const palet = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4']
const bentuk = ['circle', 'rectRot', 'triangle', 'rect', 'star']

const chartData = computed(() => ({
  labels: props.labels,
  datasets: props.series.map((item, index) => ({
    label: item.label,
    data: item.values,
    borderColor: palet[index % palet.length],
    backgroundColor: palet[index % palet.length],
    tension: 0.2,
    pointStyle: bentuk[index % bentuk.length],
    pointRadius: 4,
    pointHoverRadius: 6,
    borderWidth: 2,
    spanGaps: false
  }))
}))

const chartOptions = computed(() => ({
  responsive: true,
  maintainAspectRatio: false,
  interaction: { mode: 'index' as const, intersect: false },
  plugins: {
    legend: { position: 'top' as const, align: 'end' as const, labels: { usePointStyle: true, boxHeight: 7, padding: 14 } },
    tooltip: {
      callbacks: {
        label: (context: any) => `${context.dataset.label}: ${context.raw === null ? 'belum ada laporan' : `${context.formattedValue}${props.unit || ''}`}`
      }
    }
  },
  scales: {
    x: { grid: { display: false } },
    y: {
      beginAtZero: true,
      ...(props.max ? { max: props.max } : {}),
      title: props.yTitle ? { display: true, text: props.yTitle } : undefined,
      grid: { color: '#eef1f6' }
    }
  }
}))
</script>

<template>
  <div :style="{ height: `${height || 320}px` }">
    <Line :data="chartData" :options="chartOptions" />
  </div>
</template>
