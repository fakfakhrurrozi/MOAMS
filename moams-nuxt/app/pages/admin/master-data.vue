<script setup lang="ts">
import { Pencil, Plus, Power, PowerOff, Save, Trash2, X } from 'lucide-vue-next'
import { catalogGroupDefinition, catalogGroupLabels, catalogGroupOptions, type CatalogGroup } from '~~/shared/system-catalog'

definePageMeta({ layout: 'admin', middleware: 'superadmin' })

const route = useRoute()
const { data: catalogData, refresh: refreshCatalogs } = await useFetch<any>('/api/catalogs?includeInactive=1')
const groupFromQuery = String(route.query.group || '')
// Katalog Sensor (isian Detail Alat) tampil sebagai kelompok khusus dengan form sendiri.
const katalogSensor = ref(groupFromQuery === 'SENSOR_CATALOG')
function pilihGrup(group: CatalogGroup) {
  katalogSensor.value = false
  if (selectedGroup.value === group) navigateTo({ query: { ...route.query, group } }, { replace: true })
  selectedGroup.value = group
}
function pilihKatalogSensor() {
  katalogSensor.value = true
  navigateTo({ query: { ...route.query, group: 'SENSOR_CATALOG' } }, { replace: true })
}
const selectedGroup = ref<CatalogGroup>(catalogGroupOptions.some(item => item.value === groupFromQuery) ? groupFromQuery as CatalogGroup : 'ASSET_CATEGORY')
const catalogLabel = ref('')
const catalogParent = ref('')
const catalogMetadata = reactive<Record<string, string>>({})
const catalogSaving = ref(false)
const catalogError = ref('')
const catalogSuccess = ref('')
const editingCatalogId = ref('')
const selectedItems = computed(() => catalogData.value?.groups?.[selectedGroup.value] || [])
const selectedDefinition = computed<any>(() => catalogGroupDefinition(selectedGroup.value))
const parentItems = computed(() => selectedDefinition.value?.parentGroup ? catalogData.value?.groups?.[selectedDefinition.value.parentGroup] || [] : [])

// Daftar master data bisa sangat panjang (kabupaten/kota lebih dari 500 baris),
// sehingga tanpa pencarian praktis mustahil menemukan satu entri.
const masterSearch = ref('')
watch(selectedGroup, () => { masterSearch.value = '' })
const filteredMasterItems = computed(() => {
  const kata = masterSearch.value.trim().toLowerCase()
  if (!kata) return selectedItems.value
  return selectedItems.value.filter((item: any) =>
    `${item.label} ${item.value} ${parentLabel(item.parentValue)}`.toLowerCase().includes(kata))
})
const parentOptions = computed(() => parentItems.value.map((item: any) => ({
  value: item.value,
  label: item.active ? item.label : `${item.label} (nonaktif)`
})))
const groupedCatalogs = computed(() => Object.entries(catalogGroupOptions.reduce<Record<string, typeof catalogGroupOptions[number][]>>((groups, item) => {
  ;(groups[item.section] ||= []).push(item)
  return groups
}, {})))

watch(selectedGroup, (group) => {
  resetCatalogForm()
  // Kelompok yang dipilih ikut ke URL agar bisa dibagikan atau dibuka ulang.
  navigateTo({ query: { ...route.query, group } }, { replace: true })
})

function resetCatalogForm() {
  editingCatalogId.value = ''
  catalogLabel.value = ''
  catalogParent.value = ''
  catalogError.value = ''
  Object.keys(catalogMetadata).forEach(key => delete catalogMetadata[key])
}

function parentLabel(value?: string) {
  return parentItems.value.find((item: any) => item.value === value)?.label || value || '-'
}

const { confirmDialog } = useConfirmDialog()
const itemDiedit = computed(() => selectedItems.value.find((item: any) => item.id === editingCatalogId.value))

async function batalEditCatalog() {
  const item = itemDiedit.value
  const berubah = item && (catalogLabel.value.trim() !== item.label || (catalogParent.value || '') !== (item.parentValue || ''))
  if (berubah && !await confirmDialog({
    title: `Batalkan perubahan "${item.label}"?`,
    message: 'Perubahan yang belum disimpan akan hilang.',
    tone: 'danger',
    confirmLabel: 'Buang perubahan',
    cancelLabel: 'Lanjut mengedit'
  })) return
  resetCatalogForm()
}

async function addCatalogItem() {
  const item = itemDiedit.value
  if (item?.usageCount && (catalogLabel.value.trim() !== item.label || (catalogParent.value || '') !== (item.parentValue || '')) && !await confirmDialog({
    title: `Ubah "${item.label}"?`,
    message: `Data ini sedang dipakai ${item.usageCount} kali. Semua aset, maintenance, kalibrasi, atau dokumen yang memakainya ikut menampilkan nama baru.`,
    details: [`Nama lama: ${item.label}`, `Nama baru: ${catalogLabel.value.trim()}`],
    tone: 'warning',
    confirmLabel: 'Ya, ubah'
  })) return
  if (!item?.usageCount || (catalogLabel.value.trim() === item.label && (catalogParent.value || '') === (item.parentValue || ''))) {
    const kelompok = catalogGroupOptions.find(group => group.value === selectedGroup.value)?.label || 'master data'
    if (!await confirmDialog({
      title: item ? `Simpan perubahan "${item.label}"?` : `Tambah "${catalogLabel.value.trim()}"?`,
      message: item
        ? `Perubahan pada kelompok ${kelompok} langsung dipakai di semua formulir.`
        : `Pilihan baru di kelompok ${kelompok} langsung muncul di formulir.`,
      details: item && catalogLabel.value.trim() !== item.label ? [`Nama lama: ${item.label}`, `Nama baru: ${catalogLabel.value.trim()}`] : [],
      tone: 'primary',
      confirmLabel: 'Ya, simpan',
      cancelLabel: 'Periksa lagi'
    })) return
  }
  catalogSaving.value = true
  catalogError.value = ''
  catalogSuccess.value = ''
  try {
    const body = { group: selectedGroup.value, label: catalogLabel.value, parentValue: catalogParent.value, metadata: catalogMetadata }
    if (editingCatalogId.value) {
      await $fetch(`/api/catalogs/${editingCatalogId.value}`, { method: 'PUT', body })
      catalogSuccess.value = 'Master data berhasil diperbarui.'
    } else {
      await $fetch('/api/catalogs', { method: 'POST', body })
      catalogSuccess.value = 'Master data berhasil ditambahkan.'
    }
    resetCatalogForm()
    await refreshCatalogs()
    await refreshNuxtData('system-catalogs')
  } catch (error: any) {
    catalogError.value = error?.data?.statusMessage || 'Master data gagal disimpan.'
  } finally {
    catalogSaving.value = false
  }
}

function editCatalogItem(item: any) {
  editingCatalogId.value = item.id
  catalogLabel.value = item.label
  catalogParent.value = item.parentValue || ''
  Object.keys(catalogMetadata).forEach(key => delete catalogMetadata[key])
  Object.assign(catalogMetadata, item.metadata || {})
  catalogError.value = ''
  catalogSuccess.value = ''
}

async function toggleCatalogItem(item: any) {
  if (item.active && !await confirmDialog({
    title: `Nonaktifkan "${item.label}"?`,
    message: 'Pilihan ini tidak muncul lagi di formulir. Data lama yang sudah memakainya tidak berubah dan dapat diaktifkan kembali kapan saja.',
    details: item.usageCount ? [`Sedang dipakai ${item.usageCount} kali.`] : [],
    tone: 'warning',
    confirmLabel: 'Nonaktifkan'
  })) return
  catalogError.value = ''
  catalogSuccess.value = ''
  try {
    await $fetch(`/api/catalogs/${item.id}`, { method: 'PUT', body: { active: !item.active } })
    catalogSuccess.value = `${item.label} berhasil ${item.active ? 'dinonaktifkan' : 'diaktifkan'}.`
    await refreshCatalogs()
    await refreshNuxtData('system-catalogs')
  } catch (error: any) {
    catalogError.value = error?.data?.statusMessage || 'Status master data gagal diubah.'
  }
}

async function deleteCatalogItem(item: any) {
  if (!await confirmDialog({
    title: `Hapus "${item.label}" dari master data?`,
    message: item.usageCount
      ? `Data ini sedang dipakai ${item.usageCount} kali sehingga penghapusan akan ditolak. Nonaktifkan saja bila tidak ingin dipakai lagi.`
      : 'Data yang dihapus tidak muncul lagi di formulir dan tidak dapat dikembalikan dari MOAMS.',
    tone: 'danger',
    confirmLabel: 'Hapus'
  })) return
  catalogError.value = ''
  catalogSuccess.value = ''
  try {
    await $fetch(`/api/catalogs/${item.id}`, { method: 'DELETE' })
    if (editingCatalogId.value === item.id) resetCatalogForm()
    catalogSuccess.value = `${item.label} berhasil dihapus.`
    await refreshCatalogs()
    await refreshNuxtData('system-catalogs')
  } catch (error: any) {
    catalogError.value = error?.data?.statusMessage || 'Master data gagal dihapus.'
  }
}
</script>

<template>
  <section class="admin-page-header">
    <div><h1>Master Data</h1><p>Daftar pilihan yang dipakai formulir aset, maintenance, kalibrasi, dan dokumen.</p></div>
  </section>

  <section class="master-data-layout">
    <nav class="master-groups" aria-label="Kelompok master data">
      <div v-for="[section, groups] in groupedCatalogs" :key="section" class="master-group-section">
        <h3>{{ section }}</h3>
        <button v-if="section === 'Aset'" type="button" class="sensor-catalog-group" :class="{ active: katalogSensor }" @click="pilihKatalogSensor">
          <span>Katalog Sensor (Detail Alat)</span><strong>Baru</strong>
        </button>
        <button v-for="group in groups" :key="group.value" type="button" :class="{ active: !katalogSensor && selectedGroup === group.value }" @click="pilihGrup(group.value)">
          <span>{{ group.label }}</span><strong>{{ catalogData?.groups?.[group.value]?.length || 0 }}</strong>
        </button>
      </div>
    </nav>

    <div v-if="katalogSensor" class="master-content">
      <SensorCatalogPanel :catalogs="catalogData" />
    </div>
    <div v-else class="master-content">
      <div class="panel-heading"><h2>{{ catalogGroupLabels[selectedGroup] }}</h2></div>
      <form class="master-add-form" @submit.prevent="addCatalogItem">
        <label v-if="selectedDefinition?.parentGroup">
          <span>Data Induk</span>
          <FilterSelect
            v-model="catalogParent" :options="parentOptions"
            :empty-label="`Pilih ${catalogGroupLabels[selectedDefinition.parentGroup as keyof typeof catalogGroupLabels]}`"
          />
        </label>
        <label><span>Nama Data</span><input v-model.trim="catalogLabel" required maxlength="200" /></label>
        <label v-for="field in selectedDefinition?.metadataFields || []" :key="field.key"><span>{{ field.label }}</span><input v-model.trim="catalogMetadata[field.key]" :type="field.key === 'website' ? 'url' : 'text'" maxlength="500" /></label>
        <button class="button primary" type="submit" :disabled="catalogSaving"><Save v-if="editingCatalogId" /><Plus v-else />{{ editingCatalogId ? 'Simpan' : 'Tambah' }}</button>
        <button v-if="editingCatalogId" class="button ghost" type="button" @click="batalEditCatalog"><X />Batal</button>
      </form>
      <p v-if="catalogError" class="alert">{{ catalogError }}</p>
      <p v-if="catalogSuccess" class="success-alert">{{ catalogSuccess }}</p>
      <div class="table-filters master-search">
        <input v-model="masterSearch" type="search" :placeholder="`Cari di ${catalogGroupLabels[selectedGroup]}`" />
        <span class="muted">{{ filteredMasterItems.length }} dari {{ selectedItems.length }} data</span>
      </div>
      <div class="master-list">
        <div v-for="item in filteredMasterItems" :key="item.id" :class="['master-row', { inactive: !item.active }]">
          <div><strong>{{ item.label }}</strong><small v-if="item.parentValue">{{ parentLabel(item.parentValue) }} · </small><small>{{ item.value }}</small><small v-for="(value, key) in item.metadata" :key="key"> · {{ value || '-' }}</small></div>
          <span class="status-pill" :class="item.active ? 'ACTIVE' : 'INACTIVE'">{{ item.active ? 'Aktif' : 'Nonaktif' }}</span>
          <div class="row-actions">
            <button class="icon-button" type="button" title="Edit master data" @click="editCatalogItem(item)"><Pencil /></button>
            <button class="icon-button" type="button" :title="item.active ? 'Nonaktifkan' : 'Aktifkan'" @click="toggleCatalogItem(item)"><PowerOff v-if="item.active" /><Power v-else /></button>
            <button class="icon-button danger-action" type="button" title="Hapus master data" @click="deleteCatalogItem(item)"><Trash2 /></button>
          </div>
        </div>
        <p v-if="!filteredMasterItems.length" class="muted">Tidak ada data yang cocok dengan pencarian.</p>
      </div>
    </div>
  </section>
</template>
