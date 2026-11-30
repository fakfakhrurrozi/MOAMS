<script setup lang="ts">
import { Eye, Pencil, Plus } from 'lucide-vue-next'

const { user, loadUser } = useAuthSession()
await loadUser()
const { boleh } = useIzin()
const canEdit = computed(() => boleh('aset.ubah'))

const filters = reactive({ q: '', category: '', province: '', status: '', vendor: '', year: '' })
const searchInput = ref('')
// Aloptama portable dikelola terpisah di halaman Aloptama Portable.
const { data: assets, refresh } = await useFetch('/api/assets', { query: computed(() => ({ ...filters, portable: '0' })), watch: [filters] })
const { catalogOptions } = useSystemCatalogs()
const categories = computed(() => catalogOptions('ASSET_CATEGORY'))
const statuses = computed(() => catalogOptions('ASSET_STATUS'))
const provinces = computed(() => catalogOptions('PROVINCE'))
const manufacturers = computed(() => catalogOptions('MANUFACTURER'))

const years = computed(() => [...new Set((assets.value || []).map((asset: any) => asset.procurementYear).filter(Boolean))].sort((a: any, b: any) => b - a))
// FilterSelect bekerja dengan pasangan nilai-label bertipe teks.
const yearOptions = computed(() => years.value.map((year: any) => ({ value: String(year), label: String(year) })))

let searchTimer: ReturnType<typeof setTimeout> | undefined
watch(searchInput, (value) => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => { filters.q = value.trim() }, 350)
})
onBeforeUnmount(() => clearTimeout(searchTimer))
</script>

<template>
  <section class="section-header">
    <div>
      <h1>Asset Registry</h1>
      <p>Daftar aset observasi maritim nasional.</p>
    </div>
    <NuxtLink v-if="canEdit" class="button primary" to="/assets/new"><Plus /><span>Aset</span></NuxtLink>
  </section>

  <form class="table-filters" @submit.prevent="() => refresh()">
    <input v-model="searchInput" type="search" placeholder="Cari kode, nama, vendor, SN" />
    <FilterSelect v-model="filters.category" :options="categories" empty-label="Kategori" />
    <FilterSelect v-model="filters.province" :options="provinces" empty-label="Provinsi" />
    <FilterSelect v-model="filters.status" :options="statuses" empty-label="Status Operasional" />
    <FilterSelect v-model="filters.vendor" :options="manufacturers" empty-label="Vendor" />
    <FilterSelect v-model="filters.year" :options="yearOptions" empty-label="Tahun" />
  </form>

  <div class="table-wrap">
    <table>
      <thead>
        <tr>
          <th>Kode</th>
          <th>Nama</th>
          <th>Kategori</th>
          <th>Lokasi</th>
          <th>Vendor</th>
          <th>Status</th>
          <th></th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="asset in assets" :key="asset.id">
          <td><strong>{{ asset.code }}</strong></td>
          <td>{{ asset.name }}</td>
          <td>{{ asset.categoryLabel }}</td>
          <td>{{ asset.provinceLabel }}, {{ asset.regencyLabel }}</td>
          <td>{{ asset.vendorLabel }}</td>
          <td><span class="status-pill" :class="asset.status">{{ asset.statusLabel }}</span></td>
          <td class="row-actions">
            <NuxtLink class="icon-button" :to="`/assets/${asset.id}`" title="Detail"><Eye /></NuxtLink>
            <NuxtLink v-if="canEdit" class="icon-button" :to="`/assets/${asset.id}?edit=1`" title="Edit"><Pencil /></NuxtLink>
          </td>
        </tr>
        <tr v-if="!assets?.length"><td colspan="7" class="empty-cell">Belum ada aset.</td></tr>
      </tbody>
    </table>
  </div>
</template>
