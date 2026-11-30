<script setup lang="ts">
// Monitoring HF Radar digabung ke halaman Monitoring Radar (tab Ketersediaan per site).
await navigateTo({ path: '/performance/radar', query: { ...useRoute().query, tab: 'ketersediaan' } }, { replace: true, redirectCode: 301 })
</script>

<template>
  <div />
</template>
