<script setup lang="ts">
import { CloudOff, HardDrive } from 'lucide-vue-next'

/**
 * Lencana lokasi berkas dokumen: sudah di Google Drive, atau belum terkirim
 * (masih disimpan sementara di server dan dikirim ulang otomatis).
 * Dokumen lama dan tautan tidak menampilkan lencana.
 */
defineProps<{ state?: 'drive' | 'pending' | null; error?: string | null }>()
</script>

<template>
  <span v-if="state === 'drive'" class="drive-badge drive-ok" title="Berkas tersimpan di Google Drive (Shared Drive MOAMS)">
    <HardDrive />Google Drive
  </span>
  <span
    v-else-if="state === 'pending'" class="drive-badge drive-pending"
    :title="`Belum terkirim ke Google Drive${error ? ': ' + error : ''}. Berkas disimpan sementara di server dan dikirim ulang otomatis.`"
  >
    <CloudOff />Belum terkirim ke Drive
  </span>
</template>
