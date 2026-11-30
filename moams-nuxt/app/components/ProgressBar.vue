<script setup lang="ts">
/**
 * Bilah kemajuan. `nilai` 0–100 untuk proses yang terukur (mis. berkas dibuka dari total);
 * tanpa `nilai` bilah berjalan bolak-balik untuk proses yang lamanya tidak diketahui.
 */
const props = withDefaults(defineProps<{ nilai?: number | null, label?: string, keterangan?: string, kecil?: boolean }>(),
  { nilai: null, label: '', keterangan: '', kecil: false })
const pasti = computed(() => typeof props.nilai === 'number' && Number.isFinite(props.nilai))
const persen = computed(() => Math.max(0, Math.min(100, Math.round(props.nilai ?? 0))))
</script>

<template>
  <div class="progres" :class="{ kecil }" role="progressbar" :aria-label="label || 'Sedang memproses'"
    :aria-valuemin="pasti ? 0 : undefined" :aria-valuemax="pasti ? 100 : undefined" :aria-valuenow="pasti ? persen : undefined">
    <div v-if="label || pasti" class="progres-kepala">
      <span class="progres-label"><span class="putar" aria-hidden="true" />{{ label }}</span>
      <strong v-if="pasti">{{ persen }}%</strong>
    </div>
    <div class="progres-rel"><div class="progres-isi" :class="{ berjalan: !pasti }" :style="pasti ? { width: `${persen}%` } : undefined" /></div>
    <small v-if="keterangan" class="progres-ket">{{ keterangan }}</small>
  </div>
</template>
