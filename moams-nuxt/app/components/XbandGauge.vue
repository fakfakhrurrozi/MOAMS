<script setup lang="ts">
/**
 * Gauge availability X-Band berbentuk busur 240 derajat.
 *
 * Isian membawa tingkat keparahan (hijau memenuhi target SLA, kuning di bawah
 * target, merah di bawah 75%), dan lintasannya memakai nada muda dari warna
 * yang sama sehingga keadaannya terbaca dari seluruh busur. Target SLA
 * ditandai garis kecil berlabel. Warna tidak berdiri sendiri: status SLA
 * dituliskan di bawah gauge beserta ikonnya.
 */
const props = defineProps<{ value: number | null; target: number; size?: number }>()

const CX = 100
const CY = 96
const R = 76
const AWAL = 210 // derajat, diukur berlawanan jarum jam dari arah kanan
const SAPUAN = 240

function titik(persen: number, jari = R) {
  const sudut = ((AWAL - (SAPUAN * Math.min(100, Math.max(0, persen))) / 100) * Math.PI) / 180
  return { x: CX + jari * Math.cos(sudut), y: CY - jari * Math.sin(sudut) }
}

// Satu busur penuh dengan pathLength 100, sehingga isian cukup diatur lewat
// stroke-dasharray dan dapat dianimasikan.
const busurPenuh = (() => {
  const a = titik(0)
  const b = titik(100)
  return `M ${a.x.toFixed(2)} ${a.y.toFixed(2)} A ${R} ${R} 0 1 1 ${b.x.toFixed(2)} ${b.y.toFixed(2)}`
})()

const nilai = computed(() => (props.value === null || !Number.isFinite(props.value) ? null : Math.min(100, Math.max(0, props.value))))

const tingkat = computed(() => {
  if (nilai.value === null) return 'kosong'
  if (nilai.value >= props.target) return 'baik'
  if (nilai.value >= 75) return 'waspada'
  return 'kritis'
})

const penandaTarget = computed(() => {
  const dalam = titik(props.target, R - 13)
  const luar = titik(props.target, R + 13)
  const label = titik(props.target, R + 25)
  return { dalam, luar, label }
})

const teksNilai = computed(() => {
  if (nilai.value === null) return '–'
  return Number.isInteger(nilai.value) ? `${nilai.value}` : nilai.value.toFixed(nilai.value >= 99.95 ? 2 : 1)
})
</script>

<template>
  <svg
    class="xband-gauge" :class="`tingkat-${tingkat}`" viewBox="0 0 200 160"
    :style="{ maxWidth: `${size || 220}px` }" role="img"
    :aria-label="nilai === null ? 'Availability belum tersedia' : `Availability ${teksNilai} persen, target ${target} persen`"
  >
    <path :d="busurPenuh" pathLength="100" class="lintasan" />
    <path
      v-if="nilai !== null && nilai > 0" :d="busurPenuh" pathLength="100" class="isian"
      :style="{ strokeDasharray: `${nilai} 100` }"
    />
    <line :x1="penandaTarget.dalam.x" :y1="penandaTarget.dalam.y" :x2="penandaTarget.luar.x" :y2="penandaTarget.luar.y" class="target" />
    <text :x="penandaTarget.label.x" :y="penandaTarget.label.y + 3" text-anchor="middle" class="target-label">{{ target }}%</text>
    <text x="100" y="98" text-anchor="middle" class="angka">{{ teksNilai }}<tspan v-if="nilai !== null" class="persen" dx="2">%</tspan></text>
    <text x="100" y="120" text-anchor="middle" class="keterangan">availability</text>
  </svg>
</template>

<style scoped>
.xband-gauge { width: 100%; height: auto; display: block; margin: 0 auto; overflow: visible; }
.lintasan, .isian { fill: none; stroke-width: 14; stroke-linecap: round; }
.isian { transition: stroke-dasharray 0.8s ease; }
.tingkat-baik .lintasan { stroke: #dcfce7; }
.tingkat-baik .isian { stroke: #16a34a; }
.tingkat-waspada .lintasan { stroke: #fef3c7; }
.tingkat-waspada .isian { stroke: #d97706; }
.tingkat-kritis .lintasan { stroke: #fee2e2; }
.tingkat-kritis .isian { stroke: #dc2626; }
.tingkat-kosong .lintasan { stroke: var(--th-line, #e2e8f0); }
.target { stroke: var(--text); stroke-width: 2.5; stroke-linecap: round; }
.target-label { font-size: 10px; font-weight: 700; fill: var(--muted); }
.angka { font-size: 34px; font-weight: 700; fill: var(--text); }
.persen { font-size: 18px; font-weight: 600; fill: var(--muted); }
.keterangan { font-size: 11px; fill: var(--muted); letter-spacing: 0.04em; }
</style>
