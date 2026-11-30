<script setup lang="ts">
/** Deret kartu KPI kerangka (label, angka besar, keterangan). */
withDefaults(defineProps<{ jumlah?: number }>(), { jumlah: 4 })
</script>

<template>
  <div class="skel-kpi" :style="{ '--skel-kolom': jumlah }" aria-hidden="true">
    <div v-for="n in jumlah" :key="n" class="skel-kartu">
      <SkeletonBlok w="55%" h="10px" />
      <SkeletonBlok w="40%" h="26px" r="8px" />
      <SkeletonBlok w="75%" h="10px" />
    </div>
  </div>
</template>
