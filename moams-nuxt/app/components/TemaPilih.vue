<script setup lang="ts">
import { Moon, Sun } from 'lucide-vue-next'

// Satu tombol: terang ↔ gelap.
const { pilihan, ganti } = useTema()
const gelap = computed(() => pilihan.value === 'gelap')
const label = computed(() => (gelap.value ? 'Ganti ke tema terang' : 'Ganti ke tema gelap'))
</script>

<template>
  <button class="icon-button" type="button" :title="label" :aria-label="label" :aria-pressed="gelap" @click="ganti">
    <Sun v-if="gelap" />
    <Moon v-else />
  </button>
</template>
