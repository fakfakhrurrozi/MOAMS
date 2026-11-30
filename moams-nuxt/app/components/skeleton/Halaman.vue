<script setup lang="ts">
/**
 * Kerangka satu halaman saat data sedang dimuat. Bentuknya mengikuti jenis halaman tujuan
 * supaya pengguna langsung mengenali apa yang akan tampil:
 * - daftar: judul, bilah filter, tabel
 * - kartu: judul, bilah filter, grid kartu bergambar
 * - detail: judul + tombol, kartu ringkasan, dua panel isi
 * - dasbor: kartu KPI, dua panel grafik, tabel
 * - monitor: bilah alat, kartu KPI, panel peta/grafik, tabel
 * - form: judul, panel formulir dua kolom
 * - peta: judul, peta besar, panel samping
 */
const props = withDefaults(defineProps<{ jenis?: 'daftar' | 'kartu' | 'detail' | 'dasbor' | 'monitor' | 'form' | 'peta', label?: string }>(),
  { jenis: 'daftar', label: 'Memuat halaman' })
const adaFilter = computed(() => props.jenis === 'daftar' || props.jenis === 'kartu' || props.jenis === 'monitor')
</script>

<template>
  <div class="skel-halaman" :class="`skel-${jenis}`" role="status" aria-live="polite" :aria-label="label">
    <span class="skel-label">{{ label }}…</span>

    <div class="skel-kepala">
      <div class="skel-judul">
        <SkeletonBlok w="260px" h="24px" r="8px" />
        <SkeletonBlok w="420px" h="12px" />
      </div>
      <div class="skel-tombol">
        <SkeletonBlok w="110px" h="36px" r="10px" />
        <SkeletonBlok v-if="jenis !== 'dasbor'" w="130px" h="36px" r="10px" />
      </div>
    </div>

    <div v-if="adaFilter" class="skel-panel skel-filter">
      <SkeletonBlok v-for="n in (jenis === 'monitor' ? 3 : 4)" :key="n" h="36px" r="8px" />
    </div>

    <div v-if="jenis === 'daftar'" class="skel-panel"><SkeletonTabel :baris="8" :kolom="6" /></div>

    <div v-else-if="jenis === 'kartu'" class="skel-grid-kartu">
      <div v-for="n in 8" :key="n" class="skel-panel">
        <SkeletonBlok h="120px" r="8px" />
        <SkeletonBlok w="70%" h="14px" />
        <SkeletonBlok w="45%" h="10px" />
      </div>
    </div>

    <template v-else-if="jenis === 'detail'">
      <SkeletonKpi :jumlah="4" />
      <div class="skel-dua">
        <div class="skel-panel skel-isi">
          <SkeletonBlok w="35%" h="16px" />
          <SkeletonBlok v-for="w in ['92%', '76%', '84%', '68%', '88%', '60%']" :key="w" :w="w" />
        </div>
        <div class="skel-panel skel-isi">
          <SkeletonBlok w="40%" h="16px" />
          <SkeletonBlok h="180px" r="8px" />
        </div>
      </div>
    </template>

    <template v-else-if="jenis === 'dasbor'">
      <SkeletonKpi :jumlah="4" />
      <div class="skel-dua">
        <div class="skel-panel skel-isi"><SkeletonBlok w="40%" h="16px" /><SkeletonBlok h="220px" r="8px" /></div>
        <div class="skel-panel skel-isi"><SkeletonBlok w="40%" h="16px" /><SkeletonBlok h="220px" r="8px" /></div>
      </div>
      <div class="skel-panel"><SkeletonTabel :baris="4" :kolom="5" /></div>
    </template>

    <template v-else-if="jenis === 'monitor'">
      <SkeletonKpi :jumlah="5" />
      <div class="skel-panel skel-isi"><SkeletonBlok w="30%" h="16px" /><SkeletonBlok h="260px" r="8px" /></div>
      <div class="skel-panel"><SkeletonTabel :baris="6" :kolom="5" /></div>
    </template>

    <div v-else-if="jenis === 'form'" class="skel-panel skel-form">
      <div v-for="n in 8" :key="n" class="skel-field">
        <SkeletonBlok w="35%" h="10px" />
        <SkeletonBlok h="38px" r="8px" />
      </div>
    </div>

    <div v-else-if="jenis === 'peta'" class="skel-peta">
      <div class="skel-panel"><SkeletonBlok h="460px" r="8px" /></div>
      <div class="skel-panel skel-isi">
        <SkeletonBlok w="50%" h="16px" />
        <SkeletonBlok v-for="w in ['90%', '70%', '80%', '60%', '85%', '65%', '75%']" :key="w" :w="w" />
      </div>
    </div>
  </div>
</template>
