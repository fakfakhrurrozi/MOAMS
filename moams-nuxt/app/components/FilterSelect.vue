<script setup lang="ts">
/**
 * Pemilih untuk filter dan formulir yang daftarnya panjang.
 *
 * Bila pilihannya sedikit, komponen ini tetap memakai <select> bawaan peramban:
 * menambah kotak pencarian pada tiga pilihan justru memperlambat. Begitu
 * pilihannya melewati ambang, tampilannya berubah menjadi daftar yang dapat
 * dicari — inilah yang menolong pada daftar panjang seperti aset (ratusan)
 * atau kabupaten/kota (lebih dari 500).
 */
import { Check, ChevronDown, Search, X } from 'lucide-vue-next'

interface Pilihan { value: string; label: string; hint?: string }

const props = withDefaults(defineProps<{
  modelValue: string
  options: Pilihan[]
  placeholder?: string
  /** Teks untuk pilihan kosong; bila null, pilihan kosong tidak ditawarkan. */
  emptyLabel?: string | null
  searchThreshold?: number
  disabled?: boolean
  required?: boolean
}>(), {
  placeholder: 'Pilih',
  emptyLabel: null,
  searchThreshold: 8,
  disabled: false,
  required: false
})

const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

// Memakai v-model, bukan :value, supaya nilai select diisi lewat properti DOM
// seperti select biasa. Ikatan atribut membuat Vue membandingkannya saat hidrasi
// dan mengeluhkan beda nilai ketika daftar pilihan baru termuat di peramban.
const nilaiTerpilih = computed({
  get: () => props.modelValue,
  set: (value: string) => emit('update:modelValue', value)
})

const terbuka = ref(false)
const cari = ref('')
const sorotan = ref(0)
const akar = ref<HTMLElement | null>(null)
const kotakCari = ref<HTMLInputElement | null>(null)

// Begitu sebuah filter pernah tampil sebagai pencarian, bentuknya dipertahankan.
// Tanpa ini kontrolnya berubah wujud di tengah pemakaian: menerapkan satu filter
// dapat menyusutkan pilihan filter lain hingga di bawah ambang, lalu kotak
// pencarian yang sedang dipakai mendadak berganti menjadi select biasa.
const pernahPanjang = ref(props.options.length > props.searchThreshold)
watch(() => props.options.length, (jumlah) => {
  if (jumlah > props.searchThreshold) pernahPanjang.value = true
})

// Peningkatan ke bentuk pencarian sengaja ditunda sampai komponen terpasang.
// Saat render di server, daftar pilihan kerap belum termuat sehingga bentuknya
// akan berbeda dengan yang dirender peramban, dan Vue menolak hasil hidrasinya.
// Dengan menunggu, bentuk awal di kedua sisi selalu sama.
const terpasang = ref(false)
onMounted(() => { terpasang.value = true })

const dapatDicari = computed(() =>
  terpasang.value && (pernahPanjang.value || props.options.length > props.searchThreshold))

const semua = computed<Pilihan[]>(() => props.emptyLabel === null
  ? props.options
  : [{ value: '', label: props.emptyLabel }, ...props.options])

const tersaring = computed(() => {
  const kata = cari.value.trim().toLowerCase()
  if (!kata) return semua.value
  return semua.value.filter(item =>
    `${item.label} ${item.hint || ''} ${item.value}`.toLowerCase().includes(kata))
})

const terpilih = computed(() => semua.value.find(item => item.value === props.modelValue))
const teksTombol = computed(() => terpilih.value?.label || props.placeholder)

function pilih(value: string) {
  emit('update:modelValue', value)
  tutup()
}

function tutup() {
  terbuka.value = false
  cari.value = ''
  sorotan.value = 0
}

async function buka() {
  if (props.disabled) return
  terbuka.value = true
  await nextTick()
  kotakCari.value?.focus()
  const posisi = tersaring.value.findIndex(item => item.value === props.modelValue)
  sorotan.value = posisi >= 0 ? posisi : 0
}

function geser(langkah: number) {
  if (!tersaring.value.length) return
  sorotan.value = (sorotan.value + langkah + tersaring.value.length) % tersaring.value.length
  nextTick(() => akar.value?.querySelector('.filter-select-option.sorot')?.scrollIntoView({ block: 'nearest' }))
}

function pilihSorotan() {
  const item = tersaring.value[sorotan.value]
  if (item) pilih(item.value)
}

function klikLuar(event: MouseEvent) {
  if (terbuka.value && akar.value && !akar.value.contains(event.target as Node)) tutup()
}

onMounted(() => document.addEventListener('mousedown', klikLuar))
onBeforeUnmount(() => document.removeEventListener('mousedown', klikLuar))
watch(cari, () => { sorotan.value = 0 })
</script>

<template>
  <!-- Daftar pendek: <select> bawaan, lebih cepat dipakai dan tetap ramah pembaca layar. -->
  <select v-if="!dapatDicari" v-model="nilaiTerpilih" :disabled="disabled" :required="required">
    <option v-if="emptyLabel !== null" value="">{{ emptyLabel }}</option>
    <option v-for="item in options" :key="item.value" :value="item.value">{{ item.label }}</option>
  </select>

  <div v-else ref="akar" class="filter-select" :class="{ open: terbuka, disabled }">
    <button
      type="button" class="filter-select-trigger" :disabled="disabled"
      :aria-expanded="terbuka" aria-haspopup="listbox"
      @click="terbuka ? tutup() : buka()"
    >
      <span :class="{ muted: !terpilih }">{{ teksTombol }}</span>
      <X v-if="modelValue && emptyLabel !== null" class="clear-icon" @click.stop="pilih('')" />
      <ChevronDown v-else />
    </button>

    <div v-if="terbuka" class="filter-select-popup" role="listbox">
      <div class="filter-select-search">
        <Search />
        <input
          ref="kotakCari" v-model="cari" type="search" placeholder="Ketik untuk mencari..."
          @keydown.down.prevent="geser(1)" @keydown.up.prevent="geser(-1)"
          @keydown.enter.prevent="pilihSorotan" @keydown.esc.prevent="tutup"
        />
      </div>
      <div class="filter-select-list">
        <button
          v-for="(item, index) in tersaring" :key="item.value || 'kosong'"
          type="button" class="filter-select-option"
          :class="{ sorot: index === sorotan, terpilih: item.value === modelValue }"
          role="option" :aria-selected="item.value === modelValue"
          @mouseenter="sorotan = index" @click="pilih(item.value)"
        >
          <span>{{ item.label }}<small v-if="item.hint">{{ item.hint }}</small></span>
          <Check v-if="item.value === modelValue" />
        </button>
        <p v-if="!tersaring.length" class="filter-select-empty">Tidak ada pilihan yang cocok.</p>
      </div>
      <p class="filter-select-count">{{ tersaring.length }} dari {{ semua.length }} pilihan</p>
    </div>
  </div>
</template>

<style scoped>
.filter-select { position: relative; min-width: 180px; }
.filter-select-trigger {
  display: flex; width: 100%; padding: 8px 10px; gap: 8px; align-items: center; justify-content: space-between;
  color: inherit; font: inherit; font-weight: 400; text-align: left;
  background: var(--th-surface, #fff); border: 1px solid var(--line); border-radius: 8px; cursor: pointer;
}
.filter-select-trigger:hover:not(:disabled) { border-color: var(--brand, #0b3566); }
.filter-select-trigger:disabled { background: var(--th-surface-2, #f8fafc); cursor: not-allowed; }
.filter-select-trigger span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.filter-select-trigger .muted { color: var(--muted); }
.filter-select-trigger svg { width: 16px; height: 16px; flex: none; color: var(--muted); }
.clear-icon:hover { color: var(--danger, #dc2626); }
.filter-select-popup {
  position: absolute; z-index: 900; top: calc(100% + 4px); left: 0; min-width: 100%; max-width: 360px;
  background: var(--th-surface, #fff); border: 1px solid var(--line); border-radius: 8px;
  box-shadow: 0 12px 32px rgba(15, 23, 42, 0.18);
}
.filter-select-search { display: flex; padding: 8px; gap: 6px; align-items: center; border-bottom: 1px solid var(--line); }
.filter-select-search svg { width: 15px; height: 15px; color: var(--muted); }
.filter-select-search input { width: 100%; padding: 4px; border: 0; outline: none; }
.filter-select-list { max-height: 260px; overflow-y: auto; }
.filter-select-option {
  display: flex; width: 100%; padding: 8px 10px; gap: 8px; align-items: center; justify-content: space-between;
  color: inherit; font: inherit; font-weight: 400; text-align: left; background: none; border: 0; cursor: pointer;
}
.filter-select-option span { display: flex; min-width: 0; flex-direction: column; }
.filter-select-option small { color: var(--muted); font-size: 11px; }
.filter-select-option.sorot { background: var(--th-tint-info, #eff6ff); }
.filter-select-option.terpilih { color: var(--brand, var(--th-info-text, #0b3566)); }
.filter-select-option svg { width: 15px; height: 15px; flex: none; color: var(--brand, var(--th-info-text, #0b3566)); }
.filter-select-empty, .filter-select-count { margin: 0; padding: 8px 10px; color: var(--muted); font-size: 11px; }
.filter-select-count { border-top: 1px solid var(--line); }
</style>
