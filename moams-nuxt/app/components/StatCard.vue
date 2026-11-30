<script setup lang="ts">
defineProps<{
  label: string
  value: string | number
  icon?: any
  tone?: 'default' | 'health'
}>()
</script>

<template>
  <div class="metric-card" :class="{ 'health-card': tone === 'health' }">
    <component :is="icon" v-if="icon" />
    <span>{{ label }}</span>
    <strong>{{ value }}</strong>
  </div>
</template>
