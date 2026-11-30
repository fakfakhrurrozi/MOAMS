<script setup lang="ts">
/**
 * Menampilkan teks bebas yang diketik pengguna, dengan URL di dalamnya diubah
 * menjadi tautan yang dapat diklik.
 *
 * Teks dipecah menjadi potongan biasa dan potongan tautan, lalu dirender sebagai
 * simpul Vue. Cara ini sengaja dipilih daripada v-html: isi kolom deskripsi
 * berasal dari pengguna, dan v-html akan menjadikannya celah penyisipan HTML.
 */
const props = withDefaults(defineProps<{
  text?: string | null
  /** Panjang maksimal teks tautan yang ditampilkan agar tabel tidak melebar. */
  maxLinkLength?: number
}>(), {
  text: '',
  maxLinkLength: 60
})

const POLA_URL = /(https?:\/\/[^\s<>"']+|www\.[^\s<>"']+)/gi

interface Potongan { jenis: 'teks' | 'tautan'; isi: string; href?: string }

const potongan = computed<Potongan[]>(() => {
  const teks = String(props.text ?? '')
  if (!teks) return []
  const hasil: Potongan[] = []
  let posisi = 0
  for (const cocok of teks.matchAll(POLA_URL)) {
    const mulai = cocok.index ?? 0
    if (mulai > posisi) hasil.push({ jenis: 'teks', isi: teks.slice(posisi, mulai) })

    // Tanda baca di ujung kalimat kerap ikut terbaca sebagai bagian URL.
    let url = cocok[0]
    let ekor = ''
    while (url.length > 1 && '.,;:!?)]}'.includes(url.at(-1) ?? '')) {
      ekor = url.at(-1) + ekor
      url = url.slice(0, -1)
    }

    hasil.push({
      jenis: 'tautan',
      isi: url.length > props.maxLinkLength ? `${url.slice(0, props.maxLinkLength)}...` : url,
      href: url.toLowerCase().startsWith('www.') ? `https://${url}` : url
    })
    if (ekor) hasil.push({ jenis: 'teks', isi: ekor })
    posisi = mulai + cocok[0].length
  }
  if (posisi < teks.length) hasil.push({ jenis: 'teks', isi: teks.slice(posisi) })
  return hasil
})
</script>

<template>
  <span class="linked-text">
    <template v-for="(bagian, index) in potongan" :key="index">
      <a
        v-if="bagian.jenis === 'tautan'" :href="bagian.href" :title="bagian.href"
        target="_blank" rel="noreferrer noopener" @click.stop
      >{{ bagian.isi }}</a>
      <template v-else>{{ bagian.isi }}</template>
    </template>
  </span>
</template>

<style scoped>
.linked-text { overflow-wrap: anywhere; }
.linked-text a { text-decoration: underline; }
</style>
