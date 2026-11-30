<script setup lang="ts">
// Alamat lama halaman admin (/administration?section=...) dialihkan ke panel
// admin terpisah, supaya tautan atau bookmark lama tetap berfungsi.
const route = useRoute()
const target = ({
  users: '/admin/pengguna',
  catalogs: '/admin/master-data',
  templates: '/admin/template-maintenance'
} as Record<string, string>)[String(route.query.section || '')] || '/admin'
await navigateTo(target, { replace: true, redirectCode: 301 })
</script>

<template>
  <div />
</template>
