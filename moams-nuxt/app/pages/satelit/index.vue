<script setup lang="ts">
import { formatWaktuProses, KODE_PRODUK, type ProdukManifest } from '~~/shared/satelit'

useHead({ title: 'Produk Satelit - MOAMS' })

const { data: manifest, error, pending, base } = useSatelitManifest()
const produk = computed(() => KODE_PRODUK.map(k => manifest.value?.produk[k]).filter((p): p is ProdukManifest => Boolean(p)))
</script>

<template>
  <section class="section-header">
    <div>
      <h1>Produk Satelit Maritim</h1>
      <p>Produk turunan satelit wilayah Indonesia. Diperbarui otomatis setiap hari.</p>
    </div>
    <small v-if="manifest" class="muted satelit-diperbarui">Diperbarui {{ formatWaktuProses(manifest.dibuat) }}</small>
  </section>

  <p v-if="manifest?.sintetis" class="alert satelit-sintetis" role="note">
    Mode uji: semua produk di halaman ini memakai DATA SINTETIS, bukan data observasi satelit.
  </p>
  <p v-if="error" class="alert" role="alert">Produk satelit sedang tidak tersedia. Coba beberapa saat lagi.</p>

  <div class="satelit-kartu-grid" :aria-busy="pending">
    <template v-if="pending && !manifest">
      <div v-for="n in 5" :key="n" class="panel satelit-kartu satelit-kerangka" aria-hidden="true" />
    </template>
    <SatelitProdukKartu v-for="p in produk" :key="p.kode" :produk="p" :base="base" />
  </div>
</template>
