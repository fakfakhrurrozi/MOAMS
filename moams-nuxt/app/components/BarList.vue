<script setup lang="ts">
defineProps<{
  items: Array<{ key: string | number; total: number }>
  max?: number
}>()
</script>

<template>
  <div class="bar-list">
    <div v-for="item in items" :key="item.key">
      <span>{{ item.key }}</span>
      <meter min="0" :max="max || Math.max(...items.map((entry) => entry.total), 1)" :value="item.total" />
      <strong>{{ item.total }}</strong>
    </div>
  </div>
</template>
