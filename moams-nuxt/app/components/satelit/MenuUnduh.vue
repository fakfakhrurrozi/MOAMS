<script setup lang="ts">
import { Download } from 'lucide-vue-next'

/** Setiap item mengunduh berkas milik tab dan waktu yang sedang dilihat (T-02, AC-08). */
defineProps<{ item: Array<{ label: string; href: string; nama?: string }> }>()
const buka = ref(false)
const akar = ref<HTMLElement | null>(null)
function tutupLuar(e: MouseEvent) {
  if (akar.value && !akar.value.contains(e.target as Node)) buka.value = false
}
onMounted(() => document.addEventListener('click', tutupLuar))
onBeforeUnmount(() => document.removeEventListener('click', tutupLuar))
</script>

<template>
  <div ref="akar" class="satelit-menu-unduh">
    <button type="button" class="button ghost" :aria-expanded="buka" :disabled="!item.length" @click="buka = !buka">
      <Download /> Unduh
    </button>
    <div v-if="buka && item.length" class="satelit-menu-unduh-daftar" role="menu">
      <a
        v-for="i in item" :key="i.href" :href="i.href" :download="i.nama || ''" role="menuitem"
        @click="buka = false"
      >{{ i.label }}</a>
    </div>
  </div>
</template>
