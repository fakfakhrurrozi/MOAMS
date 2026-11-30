<script setup lang="ts">
/** Baris <tr> kerangka untuk dipasang di dalam <tbody> tabel yang sudah ada. */
withDefaults(defineProps<{ baris?: number, kolom?: number }>(), { baris: 5, kolom: 4 })
const lebar = (b: number, k: number) => `${[80, 55, 66, 45, 72, 60][(b * 3 + k) % 6]}%`
</script>

<template>
  <tr v-for="b in baris" :key="b" class="skel-tr" aria-hidden="true">
    <td v-for="k in kolom" :key="k"><SkeletonBlok :w="lebar(b, k)" h="12px" /></td>
  </tr>
</template>
