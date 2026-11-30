<script setup lang="ts">
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-vue-next'
import { formatBulan, formatTanggal, namaBulan, type ProdukManifest } from '~~/shared/satelit'
import type { SatelitWaktu } from '~/composables/useSatelit'

/** Pemilih waktu per tab (PRD 07 §4.2), tombol ◄ ► dan putar. Animasi tidak pernah berjalan sendiri (UI-36). */
const props = defineProps<{ w: SatelitWaktu; produk: ProdukManifest }>()
const w = props.w

const label = (v: string) => {
  if (w.tab.value === 'harian') return formatTanggal(v)
  if (w.tab.value === 'klimatologi') return namaBulan(Number(v))
  return formatBulan(v)
}
// Dropdown bulan dikelompokkan per tahun, terbaru di atas.
const grup = computed(() => {
  if (w.tab.value !== 'bulanan' && w.tab.value !== 'anomali') return null
  const per: Record<string, string[]> = {}
  for (const b of w.pilihan.value) (per[b.slice(0, 4)] ||= []).push(b)
  return Object.entries(per).sort((a, b) => b[0].localeCompare(a[0])).map(([tahun, bulan]) => ({ tahun, bulan: [...bulan].reverse() }))
})
const infoBulan = computed(() => {
  if (w.tab.value !== 'bulanan' && w.tab.value !== 'anomali') return null
  const info = props.produk.bulanan.bulan[w.waktu.value]
  if (!info || info.status === 'final') return null
  return info.status === 'sementara'
    ? { kelas: 'satelit-terlambat', teks: `Sementara · ${info.jumlah_hari} dari ${info.hari_dalam_bulan} hari` }
    : { kelas: 'satelit-nonaktif', teks: `Tidak lengkap · ${info.jumlah_hari} dari ${info.hari_dalam_bulan} hari` }
})
const pilihanTerbalik = computed(() => [...w.pilihan.value].reverse())
</script>

<template>
  <div v-if="w.tab.value !== 'tren'" class="satelit-pemilih">
    <button type="button" class="icon-button" aria-label="Sebelumnya" :disabled="!w.bisaMundur.value" @click="w.mundur()">
      <ChevronLeft />
    </button>
    <select
      v-if="w.tab.value === 'harian' || grup" :value="w.waktu.value" aria-label="Pilih waktu"
      @change="w.setWaktu(($event.target as HTMLSelectElement).value)"
    >
      <template v-if="grup">
        <optgroup v-for="g in grup" :key="g.tahun" :label="g.tahun">
          <option v-for="b in g.bulan" :key="b" :value="b">{{ label(b) }}</option>
        </optgroup>
      </template>
      <template v-else>
        <option v-for="t in pilihanTerbalik" :key="t" :value="t">{{ label(t) }}</option>
      </template>
    </select>
    <div v-else class="satelit-segmen" role="group" aria-label="Bulan klimatologi">
      <button
        v-for="b in w.pilihan.value" :key="b" type="button" :class="{ active: b === w.waktu.value }"
        :aria-pressed="b === w.waktu.value" @click="w.setWaktu(b)"
      >{{ namaBulan(Number(b), true) }}</button>
    </div>
    <button type="button" class="icon-button" aria-label="Berikutnya" :disabled="!w.bisaMaju.value" @click="w.maju()">
      <ChevronRight />
    </button>
    <button
      type="button" class="button ghost satelit-putar"
      :aria-label="w.sedangPutar.value ? 'Jeda animasi' : 'Putar animasi'"
      @click="w.sedangPutar.value ? w.jeda() : w.putar()"
    >
      <Pause v-if="w.sedangPutar.value" /><Play v-else />
      {{ w.sedangPutar.value ? 'Jeda' : 'Putar' }}
    </button>
    <span v-if="infoBulan" class="status-pill" :class="infoBulan.kelas">{{ infoBulan.teks }}</span>
  </div>
</template>
