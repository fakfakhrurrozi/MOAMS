<script setup lang="ts">
/** Tabel kerangka mandiri: baris kepala lalu beberapa baris isi dengan lebar sel bervariasi. */
withDefaults(defineProps<{ baris?: number, kolom?: number }>(), { baris: 6, kolom: 5 })
const lebar = (b: number, k: number) => `${[78, 52, 64, 44, 70, 58][(b * 3 + k) % 6]}%`
</script>

<template>
  <div class="skel-tabel" :style="{ '--skel-kolom': kolom }" aria-hidden="true">
    <div class="skel-tabel-baris kepala">
      <SkeletonBlok v-for="k in kolom" :key="k" w="60%" h="10px" />
    </div>
    <div v-for="b in baris" :key="b" class="skel-tabel-baris">
      <SkeletonBlok v-for="k in kolom" :key="k" :w="lebar(b, k)" h="12px" />
    </div>
  </div>
</template>
