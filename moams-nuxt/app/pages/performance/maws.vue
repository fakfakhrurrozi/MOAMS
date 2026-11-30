<script setup lang="ts">
useHead({ title: 'Monitoring MAWS - MOAMS' })
</script>

<template>
  <section class="section-header">
    <div>
      <h1>Monitoring MAWS</h1>
      <p>Status stasiun MAWS, kelengkapan data harian, dan mutu tiap parameter.</p>
    </div>
  </section>

  <PerformanceMawsPanel />
</template>
