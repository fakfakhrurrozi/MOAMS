<script setup lang="ts">
import { CloudSun, Leaf, Thermometer, Waves } from 'lucide-vue-next'
import { formatNilai, urlBerkas, type ProdukManifest } from '~~/shared/satelit'

const props = defineProps<{ produk: ProdukManifest; base: string }>()
const IKON = { sst: Thermometer, ssh: Waves, sla: Waves, chl: Leaf, olr: CloudSun } as const

const thumbnail = computed(() => {
  const p = props.produk
  if (!p.harian.akhir) return null
  return urlBerkas(props.base, p.kode, 'harian', p.harian.akhir, 'overlay.png', p.status.terakhir_sukses)
})
const nilai = computed(() => formatNilai(props.produk, props.produk.ringkasan?.rata_wilayah, { bertanda: props.produk.bertanda, satuan: props.produk.satuan }))
const anomali = computed(() => {
  const a = props.produk.ringkasan?.anomali
  return a === null || a === undefined ? null : formatNilai(props.produk, a, { bertanda: true, satuan: props.produk.satuan })
})
</script>

<template>
  <NuxtLink :to="`/satelit/${produk.kode}`" class="panel satelit-kartu" :aria-label="`Buka ${produk.nama}`">
    <header>
      <component :is="IKON[produk.kode]" />
      <strong>{{ produk.nama }}</strong>
    </header>
    <div class="satelit-kartu-thumb">
      <img v-if="thumbnail" :src="thumbnail" :alt="`Peta ${produk.nama} terbaru`" loading="lazy" />
      <span v-else>Belum ada data</span>
    </div>
    <div class="satelit-kartu-nilai">
      <strong>{{ nilai }}</strong>
      <span v-if="anomali" class="muted">{{ anomali }} dari normal</span>
      <span v-else class="muted">rata-rata wilayah</span>
    </div>
    <SatelitStatusData :produk="produk" />
  </NuxtLink>
</template>
