<script setup lang="ts">
useHead({ title: 'Monitoring AWS Maritim - MOAMS' })
</script>

<template>
  <section class="section-header">
    <div>
      <h1>Monitoring AWS Maritim</h1>
      <p>Status, SLA, parameter cuaca, dan mutu data AWS Maritim non MMS per jam dari API monitoring, dengan riwayat 30 hari.</p>
    </div>
  </section>

  <PerformanceAwsMaritimPanel />
</template>
