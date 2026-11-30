<script setup lang="ts">
// Monitoring X-Band digabung ke halaman Monitoring Radar (tab X-Band di Rincian Lengkap).
await navigateTo({ path: '/performance/radar', query: { ...useRoute().query, tab: 'xband' } }, { replace: true, redirectCode: 301 })
</script>

<template>
  <div />
</template>
