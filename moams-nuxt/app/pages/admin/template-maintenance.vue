<script setup lang="ts">
import { Pencil, Plus, Power, PowerOff, Save, Trash2, X } from 'lucide-vue-next'

definePageMeta({ layout: 'admin', middleware: 'superadmin' })

const { data: catalogData } = await useFetch<any>('/api/catalogs?includeInactive=1')
const categoryItems = computed(() => catalogData.value?.groups?.ASSET_CATEGORY || [])
const maintenanceTypeItems = computed(() => catalogData.value?.groups?.MAINTENANCE_TYPE || [])
const measuredQuantityItems = computed(() => catalogData.value?.groups?.MEASURED_QUANTITY || [])
const sensorTypeItems = computed(() => catalogData.value?.groups?.SENSOR_TYPE || [])
const categoryFilterOptions = computed(() => categoryItems.value.map((item: any) => ({ value: item.value, label: item.label })))
const maintenanceTypeFilterOptions = computed(() => maintenanceTypeItems.value.map((item: any) => ({ value: item.value, label: item.label })))

const { data: maintenanceTemplates, refresh: refreshMaintenanceTemplates } = await useFetch<any[]>('/api/maintenance-templates?includeInactive=1')
const templateFilters = reactive({ category: '', maintenanceType: '', scope: '' })
const templateForm = reactive({
  id: '',
  category: '',
  maintenanceType: '',
  scope: 'GENERAL',
  section: '',
  activityLabel: '',
  measuredQuantity: '',
  sensorType: '',
  sortOrder: 0
})
const templateSaving = ref(false)
const templateError = ref('')
const templateSuccess = ref('')
const formElement = ref<HTMLElement | null>(null)

watchEffect(() => {
  if (!templateForm.category && categoryItems.value[0]?.value) templateForm.category = categoryItems.value[0].value
  if (!templateForm.maintenanceType && maintenanceTypeItems.value[0]?.value) templateForm.maintenanceType = maintenanceTypeItems.value[0].value
})

watch(() => templateForm.scope, (scope) => {
  if (scope === 'GENERAL') {
    templateForm.measuredQuantity = ''
    templateForm.sensorType = ''
  }
})

const filteredTemplates = computed(() => (maintenanceTemplates.value || []).filter((item) =>
  (!templateFilters.category || item.category === templateFilters.category) &&
  (!templateFilters.maintenanceType || item.maintenanceType === templateFilters.maintenanceType) &&
  (!templateFilters.scope || item.scope === templateFilters.scope)
))

function resetTemplateForm() {
  Object.assign(templateForm, {
    id: '',
    category: categoryItems.value[0]?.value || '',
    maintenanceType: maintenanceTypeItems.value[0]?.value || '',
    scope: 'GENERAL',
    section: '',
    activityLabel: '',
    measuredQuantity: '',
    sensorType: '',
    sortOrder: 0
  })
  templateError.value = ''
  templateSuccess.value = ''
}

function editTemplate(item: any) {
  Object.assign(templateForm, {
    id: item.id,
    category: item.category,
    maintenanceType: item.maintenanceType,
    scope: item.scope,
    section: item.section,
    activityLabel: item.activityLabel,
    measuredQuantity: item.measuredQuantity || '',
    sensorType: item.sensorType || '',
    sortOrder: item.sortOrder || 0
  })
  templateError.value = ''
  templateSuccess.value = ''
  formElement.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

async function saveTemplate() {
  if (!await confirmDialog({
    title: templateForm.id ? 'Simpan perubahan template?' : 'Tambah template maintenance?',
    message: `Aktivitas "${templateForm.activityLabel}" pada bagian ${templateForm.section || '-'}.`,
    details: [templateForm.id
      ? 'Checklist maintenance baru langsung memakai isian ini. Maintenance lama tidak berubah.'
      : 'Aktivitas ini langsung muncul di checklist maintenance sesuai kategori dan jenis maintenance-nya.'],
    tone: 'primary',
    confirmLabel: 'Ya, simpan',
    cancelLabel: 'Periksa lagi'
  })) return
  templateSaving.value = true
  templateError.value = ''
  templateSuccess.value = ''
  try {
    const body = {
      category: templateForm.category,
      maintenanceType: templateForm.maintenanceType,
      scope: templateForm.scope,
      section: templateForm.section,
      activityLabel: templateForm.activityLabel,
      measuredQuantity: templateForm.scope === 'SENSOR' ? templateForm.measuredQuantity : '',
      sensorType: templateForm.scope === 'SENSOR' ? templateForm.sensorType : '',
      sortOrder: templateForm.sortOrder || undefined
    }
    if (templateForm.id) {
      await $fetch(`/api/maintenance-templates/${templateForm.id}`, { method: 'PUT', body })
      templateSuccess.value = 'Template maintenance berhasil diperbarui.'
    } else {
      await $fetch('/api/maintenance-templates', { method: 'POST', body })
      templateSuccess.value = 'Template maintenance berhasil ditambahkan.'
    }
    resetTemplateForm()
    await refreshMaintenanceTemplates()
  } catch (error: any) {
    templateError.value = error?.data?.statusMessage || 'Template maintenance gagal disimpan.'
  } finally {
    templateSaving.value = false
  }
}

const { confirmDialog } = useConfirmDialog()

async function batalEditTemplate() {
  const item = (maintenanceTemplates.value || []).find((row: any) => row.id === templateForm.id)
  const berubah = item && ['category', 'maintenanceType', 'scope', 'section', 'activityLabel'].some(field => String((templateForm as any)[field] || '') !== String(item[field] || ''))
  if (berubah && !await confirmDialog({
    title: 'Batalkan perubahan template?',
    message: 'Perubahan yang belum disimpan akan hilang.',
    tone: 'danger',
    confirmLabel: 'Buang perubahan',
    cancelLabel: 'Lanjut mengedit'
  })) return
  resetTemplateForm()
}

async function toggleTemplate(item: any) {
  if (item.active && !await confirmDialog({
    title: `Nonaktifkan template "${item.activityLabel}"?`,
    message: 'Aktivitas ini tidak muncul lagi di checklist maintenance baru. Maintenance lama yang sudah mencentangnya tidak berubah.',
    tone: 'warning',
    confirmLabel: 'Nonaktifkan'
  })) return
  templateError.value = ''
  templateSuccess.value = ''
  try {
    await $fetch(`/api/maintenance-templates/${item.id}`, { method: 'PUT', body: { active: !item.active } })
    templateSuccess.value = `Template ${item.activityLabel} berhasil ${item.active ? 'dinonaktifkan' : 'diaktifkan'}.`
    await refreshMaintenanceTemplates()
  } catch (error: any) {
    templateError.value = error?.data?.statusMessage || 'Status template maintenance gagal diubah.'
  }
}

async function deleteTemplate(item: any) {
  if (!await confirmDialog({
    title: `Hapus template "${item.activityLabel}"?`,
    message: 'Aktivitas ini tidak muncul lagi di checklist maintenance. Maintenance lama tetap menyimpan catatan aktivitasnya.',
    details: ['Pilih Nonaktifkan bila hanya ingin menyembunyikannya sementara.'],
    tone: 'danger',
    confirmLabel: 'Hapus template'
  })) return
  templateError.value = ''
  templateSuccess.value = ''
  try {
    await $fetch(`/api/maintenance-templates/${item.id}`, { method: 'DELETE' })
    if (templateForm.id === item.id) resetTemplateForm()
    templateSuccess.value = 'Template maintenance berhasil dihapus.'
    await refreshMaintenanceTemplates()
  } catch (error: any) {
    templateError.value = error?.data?.statusMessage || 'Template maintenance gagal dihapus.'
  }
}
</script>

<template>
  <section class="admin-page-header">
    <div><h1>Template Maintenance</h1><p>Daftar aktivitas checklist yang muncul otomatis saat mencatat maintenance, per kategori alat dan jenis maintenance.</p></div>
  </section>

  <section ref="formElement" class="form-panel">
    <div class="panel-heading"><h2>{{ templateForm.id ? 'Edit Template' : 'Tambah Template' }}</h2></div>
    <form class="template-form-grid" @submit.prevent="saveTemplate">
      <label><span>Kategori Alat</span><select v-model="templateForm.category" required><option v-for="item in categoryItems" :key="item.id" :value="item.value">{{ item.label }}</option></select></label>
      <label><span>Jenis Maintenance</span><select v-model="templateForm.maintenanceType" required><option v-for="item in maintenanceTypeItems" :key="item.id" :value="item.value">{{ item.label }}</option></select></label>
      <label><span>Scope</span><select v-model="templateForm.scope"><option value="GENERAL">Umum</option><option value="SENSOR">Sensor</option></select></label>
      <label><span>Bagian Checklist</span><input v-model.trim="templateForm.section" required maxlength="500" placeholder="Contoh: Catu Daya" /></label>
      <label class="span-2"><span>Nama Aktivitas</span><input v-model.trim="templateForm.activityLabel" required maxlength="500" placeholder="Contoh: Periksa panel surya dan baterai" /></label>
      <label v-if="templateForm.scope === 'SENSOR'"><span>Besaran Terukur</span><select v-model="templateForm.measuredQuantity"><option value="">Semua besaran</option><option v-for="item in measuredQuantityItems" :key="item.id" :value="item.value">{{ item.label }}</option></select></label>
      <label v-if="templateForm.scope === 'SENSOR'"><span>Jenis Sensor</span><select v-model="templateForm.sensorType"><option value="">Semua jenis sensor</option><option v-for="item in sensorTypeItems" :key="item.id" :value="item.value">{{ item.label }}</option></select></label>
      <label><span>Urutan</span><input v-model.number="templateForm.sortOrder" type="number" min="0" step="1" /></label>
      <div class="form-actions span-2">
        <button class="button primary" type="submit" :disabled="templateSaving"><Save v-if="templateForm.id" /><Plus v-else />{{ templateForm.id ? 'Simpan Template' : 'Tambah Template' }}</button>
        <button v-if="templateForm.id" class="button ghost" type="button" @click="batalEditTemplate"><X />Batal</button>
      </div>
    </form>
  </section>

  <section class="form-panel">
    <div class="panel-heading"><h2>Daftar Template</h2><span class="muted">{{ filteredTemplates.length }} dari {{ maintenanceTemplates?.length || 0 }} template</span></div>
    <div class="table-filters template-filters">
      <FilterSelect v-model="templateFilters.category" :options="categoryFilterOptions" empty-label="Semua kategori" />
      <FilterSelect v-model="templateFilters.maintenanceType" :options="maintenanceTypeFilterOptions" empty-label="Semua maintenance" />
      <select v-model="templateFilters.scope"><option value="">Semua scope</option><option value="GENERAL">Umum</option><option value="SENSOR">Sensor</option></select>
    </div>

    <p v-if="templateError" class="alert">{{ templateError }}</p>
    <p v-if="templateSuccess" class="success-alert">{{ templateSuccess }}</p>

    <div class="master-list">
      <div v-for="item in filteredTemplates" :key="item.id" :class="['master-row template-row', { inactive: !item.active }]">
        <div>
          <strong>{{ item.activityLabel }}</strong>
          <small>{{ item.categoryLabel }} · {{ item.maintenanceTypeLabel }} · {{ item.scope === 'SENSOR' ? 'Sensor' : 'Umum' }}</small>
          <small>{{ item.section }}<template v-if="item.measuredQuantityLabel || item.sensorTypeLabel"> · {{ item.measuredQuantityLabel || 'Semua besaran' }}<template v-if="item.sensorTypeLabel"> · {{ item.sensorTypeLabel }}</template></template></small>
          <small>Dipakai {{ item.usageCount || 0 }} kali</small>
        </div>
        <span class="status-pill" :class="item.active ? 'ACTIVE' : 'INACTIVE'">{{ item.active ? 'Aktif' : 'Nonaktif' }}</span>
        <div class="row-actions">
          <button class="icon-button" type="button" title="Edit template" @click="editTemplate(item)"><Pencil /></button>
          <button class="icon-button" type="button" :title="item.active ? 'Nonaktifkan' : 'Aktifkan'" @click="toggleTemplate(item)"><PowerOff v-if="item.active" /><Power v-else /></button>
          <button class="icon-button danger-action" type="button" title="Hapus template" @click="deleteTemplate(item)"><Trash2 /></button>
        </div>
      </div>
      <p v-if="!filteredTemplates.length" class="muted">Tidak ada template yang cocok dengan filter.</p>
    </div>
  </section>
</template>
