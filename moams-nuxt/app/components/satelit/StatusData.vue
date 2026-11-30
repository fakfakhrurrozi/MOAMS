<script setup lang="ts">
import { formatTanggal, type ProdukManifest } from '~~/shared/satelit'

/** Status kebaruan data (UI-15): hijau terbaru, kuning terlambat, merah gagal. */
const props = defineProps<{ produk?: ProdukManifest | null }>()

const info = computed(() => {
  const p = props.produk
  if (!p) return { kelas: 'satelit-nonaktif', teks: 'Belum ada data' }
  const tanggal = formatTanggal(p.harian.akhir)
  switch (p.status.kondisi) {
    case 'ok': return { kelas: 'satelit-ok', teks: `Data ${tanggal}` }
    case 'peringatan': return { kelas: 'satelit-peringatan', teks: `Data ${tanggal} · sebagian gagal` }
    case 'terlambat': return { kelas: 'satelit-terlambat', teks: `Terlambat — data ${tanggal}` }
    case 'gagal': return { kelas: 'satelit-gagal', teks: p.harian.akhir ? `Gagal diperbarui · data ${tanggal}` : 'Gagal diperbarui' }
    default: return { kelas: 'satelit-nonaktif', teks: 'Belum ada data' }
  }
})
</script>

<template>
  <span class="status-pill" :class="info.kelas" :title="produk?.status.pesan || undefined">{{ info.teks }}</span>
</template>
