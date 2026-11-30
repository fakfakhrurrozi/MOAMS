<script setup lang="ts">
import { Line } from 'vue-chartjs'
import { CategoryScale, Chart as ChartJS, Filler, Legend, LinearScale, LineElement, PointElement, Tooltip } from 'chart.js'
import { formatNilai, formatTanggal, namaBulan, type EntriBulanan, type EntriHarian, type ProdukManifest } from '~~/shared/satelit'

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Filler, Tooltip, Legend)

/** Time series rata-rata wilayah (PRD 07 §4.6, UI-28..33). */
const props = defineProps<{
  produk: ProdukManifest
  mode: 'harian' | 'bulanan'
  harian?: EntriHarian[]
  bulanan?: EntriBulanan[]
  klimatologi?: (number | null)[] | null
  tahun?: number
}>()
const emit = defineEmits<{ pilih: [waktu: string] }>()

const MERAH = '#FF3B30'
const ORANYE = '#FF9F1C'
const BIRU = '#007AFF'
const grafik = ref<any>(null)
defineExpose({ gambar: () => grafik.value?.chart?.toBase64Image('image/png', 1) })

const titik = computed(() => {
  if (props.mode === 'harian') {
    return (props.harian || []).map(d => ({ kunci: d.t, label: formatTanggal(d.t).replace(/ \d{4}$/, ''), v: d.v, klim: d.klim, anom: d.anom, ragu: !!d.ragu }))
  }
  const per = new Map((props.bulanan || []).map(d => [d.b, d]))
  return Array.from({ length: 12 }, (_, i) => {
    const kunci = `${props.tahun}-${String(i + 1).padStart(2, '0')}`
    const d = per.get(kunci)
    return { kunci, label: namaBulan(i + 1, true), v: d?.v ?? null, klim: props.klimatologi?.[i] ?? null, anom: d?.anom ?? null, ragu: d?.status === 'sementara' }
  })
})

const fmt = (v: number | null | undefined, bertanda = props.produk.bertanda) =>
  formatNilai(props.produk, v, { bertanda, satuan: props.produk.satuan })

const data = computed(() => {
  const t = titik.value
  const nilai = t.map(x => x.v)
  const valid = nilai.filter((v): v is number => v !== null)
  const maks = valid.length ? Math.max(...valid) : null
  const min = valid.length ? Math.min(...valid) : null
  const iMaks = nilai.indexOf(maks)
  const iMin = nilai.indexOf(min)
  const sla = props.produk.kode === 'sla'
  const datasets: any[] = [
    {
      label: props.produk.kode.toUpperCase(),
      data: nilai,
      borderColor: sla ? '#1c1c1e' : '#005bac',
      backgroundColor: 'rgba(0, 91, 172, 0.10)',
      fill: sla ? { target: { value: 0 }, above: 'rgba(255, 59, 48, 0.30)', below: 'rgba(0, 122, 255, 0.30)' } : 'start',
      tension: 0.25,
      borderWidth: 2,
      spanGaps: false,
      pointRadius: t.map(x => (x.ragu ? 4 : 2.5)),
      pointBackgroundColor: t.map(x => (x.ragu ? '#fff' : '#005bac')),
      pointBorderColor: '#005bac',
      order: 2
    }
  ]
  if (t.some(x => x.klim !== null)) {
    datasets.push({
      label: 'Klimatologi', data: t.map(x => x.klim), borderColor: '#00aeef', borderDash: [6, 4],
      borderWidth: 1.6, pointRadius: 0, fill: false, order: 3
    })
  }
  if (iMaks >= 0) {
    datasets.push({ label: 'Tertinggi', data: t.map((_, i) => (i === iMaks ? maks : null)), pointRadius: 6, pointBackgroundColor: MERAH, pointBorderColor: '#111', showLine: false, order: 1 })
    datasets.push({ label: 'Terendah', data: t.map((_, i) => (i === iMin ? min : null)), pointRadius: 6, pointBackgroundColor: ORANYE, pointBorderColor: '#111', showLine: false, order: 1 })
  }
  return { labels: t.map(x => x.label), datasets }
})

const opsi = computed(() => ({
  responsive: true,
  maintainAspectRatio: false,
  animation: false,
  interaction: { mode: 'index', intersect: false },
  onClick: (_: any, elemen: any[]) => {
    const i = elemen?.[0]?.index
    const t = i !== undefined ? titik.value[i] : undefined
    if (t && t.v !== null) emit('pilih', t.kunci)
  },
  plugins: {
    legend: { position: 'bottom', labels: { boxWidth: 12, usePointStyle: true } },
    tooltip: {
      filter: (item: any) => item.raw !== null && item.dataset.label !== 'Tertinggi' && item.dataset.label !== 'Terendah',
      callbacks: {
        title: (items: any[]) => {
          const x = titik.value[items[0]?.dataIndex]
          return props.mode === 'harian' ? formatTanggal(x?.kunci) : `${items[0]?.label} ${props.tahun}`
        },
        label: (item: any) => `${item.dataset.label}: ${fmt(item.raw)}`,
        afterBody: (items: any[]) => {
          const x = titik.value[items[0]?.dataIndex]
          const baris = []
          if (x?.anom !== null && x?.anom !== undefined) baris.push(`Dari normal: ${fmt(x.anom, true)}`)
          if (x?.ragu) baris.push(props.mode === 'harian' ? 'Cakupan data rendah' : 'Bulan sementara')
          return baris
        }
      }
    }
  },
  scales: {
    x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkipPadding: 8 } },
    y: { grid: { color: '#eef1f6' }, ticks: { callback: (v: any) => formatNilai(props.produk, Number(v), { bertanda: props.produk.bertanda }) } }
  }
}))
</script>

<template>
  <div class="satelit-grafik">
    <Line ref="grafik" :data="data" :options="opsi as any" />
  </div>
</template>
