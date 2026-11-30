<script setup lang="ts">
useHead({ title: 'Monitoring X-Band - MOAMS' })
</script>

<template>
  <section class="section-header">
    <div>
      <h1>Monitoring X-Band</h1>
      <p>Availability data HRC radar X-Band per slot 10 menit, status per jam, dan riwayat 30 hari dari API monitoring.</p>
    </div>
  </section>

  <PerformanceXbandPanel />
</template>
