<script setup lang="ts">
/** Satu balok kerangka berkilau. Lebar/tinggi berupa nilai CSS (mis. "60%", "14px"). */
withDefaults(defineProps<{ w?: string, h?: string, r?: string, inline?: boolean }>(), { w: '100%', h: '12px', r: '6px', inline: false })
</script>

<template>
  <span class="skel" :class="{ 'skel-inline': inline }" :style="{ width: w, height: h, borderRadius: r }" aria-hidden="true" />
</template>
