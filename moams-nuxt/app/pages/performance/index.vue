<script setup lang="ts">
// Halaman Performance kini terbagi menjadi beberapa halaman. Tautan lama yang memakai ?tab=
// diarahkan ke halaman yang sesuai agar tetap berfungsi.
const route = useRoute()
const tujuan: Record<string, string> = {
  terdekat: '/performance/terdekat',
  vaws: '/performance/vaws',
  maws: '/performance/maws',
  'aws-maritim': '/performance/aws-maritim',
  xband: '/performance/xband'
}
const { tab, ...sisa } = route.query
await navigateTo(
  { path: tujuan[String(tab || '')] || '/performance/terdekat', query: sisa },
  { replace: true }
)
</script>

<template>
  <p class="muted">Mengalihkan ke halaman Performance...</p>
</template>
