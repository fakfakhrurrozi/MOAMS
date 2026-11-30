<script setup lang="ts">
import { posisiSkala, warnaGradien, type SkalaManifest } from '~~/shared/satelit'

/** Colorbar dari 256 warna manifest (DF-07), tick linier atau log, penanda nilai kursor (UI-20). */
const props = defineProps<{
  skala: SkalaManifest
  satuan: string
  nilaiKursor?: number | null
  formatTick?: (v: number) => string
}>()

const gradien = computed(() => warnaGradien(props.skala.warna))
const ticks = computed(() => props.skala.ticks.map(v => ({
  v,
  kiri: `${posisiSkala(props.skala, v) * 100}%`,
  teks: props.formatTick ? props.formatTick(v) : new Intl.NumberFormat('id-ID').format(v)
})))
const penanda = computed(() => {
  const v = props.nilaiKursor
  return v === null || v === undefined || !Number.isFinite(v) ? null : `${posisiSkala(props.skala, v) * 100}%`
})
const alt = computed(() => `Skala ${ticks.value[0]?.teks} sampai ${ticks.value.at(-1)?.teks} ${props.satuan}, colormap ${props.skala.cmap}${props.skala.log ? ' (logaritmik)' : ''}`)
</script>

<template>
  <div class="satelit-colorbar" role="img" :aria-label="alt">
    <div class="satelit-colorbar-batang">
      <span class="satelit-colorbar-ujung kiri" :style="{ borderRightColor: skala.warna[0] }" />
      <div class="satelit-colorbar-warna" :style="{ background: gradien }">
        <span v-if="penanda" class="satelit-colorbar-penanda" :style="{ left: penanda }" />
      </div>
      <span class="satelit-colorbar-ujung kanan" :style="{ borderLeftColor: skala.warna.at(-1) }" />
    </div>
    <div class="satelit-colorbar-ticks">
      <span v-for="t in ticks" :key="t.v" :style="{ left: t.kiri }">{{ t.teks }}</span>
    </div>
    <div class="satelit-colorbar-label">
      <small>{{ skala.label_kiri || '' }}</small>
      <strong>{{ satuan }}</strong>
      <small>{{ skala.label_kanan || '' }}</small>
    </div>
  </div>
</template>
