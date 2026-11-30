<script setup lang="ts">
// Halaman ini kini bernama Aloptama Terdekat. Tautan lama tetap berfungsi dan
// isian pencariannya ikut dibawa.
const route = useRoute()
await navigateTo({ path: '/performance/terdekat', query: route.query }, { replace: true, redirectCode: 301 })
</script>

<template>
  <div />
</template>
