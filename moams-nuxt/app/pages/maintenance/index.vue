<script setup lang="ts">
import { Eye, Pencil, Plus, Trash2 } from 'lucide-vue-next'

const { user, loadUser } = useAuthSession()
await loadUser()
const { boleh } = useIzin()
const canEdit = computed(() => boleh('maintenance.ubah'))

const route = useRoute()
const filters = reactive({
  assetId: typeof route.query.assetId === 'string' ? route.query.assetId : '',
  type: typeof route.query.type === 'string' ? route.query.type : ''
})
const { data: logs, refresh } = await useFetch<any[]>('/api/maintenance', { query: filters, watch: [filters] })
const { data: assets } = await useFetch<any[]>('/api/assets', { query: { detail: 'sensors' } })
const { data: catalogs } = await useFetch<any>('/api/catalogs')
const { data: templates } = await useFetch<any[]>('/api/maintenance-templates')
const { catalogOptions } = useSystemCatalogs()
const maintenanceTypes = computed(() => catalogOptions('MAINTENANCE_TYPE'))
const assetOptions = computed(() => (assets.value || []).map((asset: any) => ({
  value: asset.id, label: `${asset.code} - ${asset.name}`, hint: asset.province
})))

const showEditor = ref(canEdit.value && (route.query.new === '1' || Boolean(route.query.assetId)))
const editingRecord = ref<any | null>(route.query.assetId ? { assetId: route.query.assetId } : null)
const saving = ref(false)
/** Kemajuan unggah berkas (0–100) selama menyimpan; null = belum diketahui. */
const progresUnggah = ref<number | null>(null)
const errorMessage = ref('')

watchEffect(() => {
  const editId = typeof route.query.edit === 'string' ? route.query.edit : ''
  if (!editId || !logs.value?.length) return
  const record = logs.value.find((item) => item.id === editId)
  if (!record) return
  editingRecord.value = JSON.parse(JSON.stringify(record))
  showEditor.value = true
})

const editor = ref<{ mintaBuangPerubahan: () => Promise<boolean> } | null>(null)
const { confirmDialog } = useConfirmDialog()

/** Form yang sedang diisi tidak diganti diam-diam oleh form lain. */
async function bolehGantiForm() {
  return !showEditor.value || !editor.value || await editor.value.mintaBuangPerubahan()
}

async function openCreate() {
  if (!canEdit.value) return
  if (!await bolehGantiForm()) return
  editingRecord.value = typeof route.query.assetId === 'string' ? { assetId: route.query.assetId } : {}
  errorMessage.value = ''
  showEditor.value = true
  navigateTo({ path: '/maintenance', query: { ...(filters.assetId ? { assetId: filters.assetId } : {}), new: '1' } }, { replace: true })
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

async function openEdit(log: any) {
  if (!canEdit.value) return
  if (editingRecord.value?.id === log.id && showEditor.value) return
  if (!await bolehGantiForm()) return
  editingRecord.value = JSON.parse(JSON.stringify(log))
  errorMessage.value = ''
  showEditor.value = true
  navigateTo({ path: '/maintenance', query: { ...(filters.assetId ? { assetId: filters.assetId } : {}), ...(filters.type ? { type: filters.type } : {}), edit: log.id } }, { replace: true })
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

function closeEditor() {
  showEditor.value = false
  editingRecord.value = null
  errorMessage.value = ''
  navigateTo({ path: '/maintenance', query: { ...(filters.assetId ? { assetId: filters.assetId } : {}), ...(filters.type ? { type: filters.type } : {} ) } }, { replace: true })
}

watchEffect(() => {
  if (!canEdit.value && showEditor.value) {
    showEditor.value = false
    editingRecord.value = null
  }
})

const driveWarning = ref('')

/** Pesan bila dokumen lampiran belum berhasil dikirim ke Google Drive. */
function pesanDrive(drive?: { pending?: number; error?: string | null }) {
  if (!drive?.pending) return ''
  return `Data tersimpan, tetapi ${drive.pending} dokumen belum terkirim ke Google Drive (${drive.error || 'Drive tidak dapat diakses'}). `
    + 'Berkas disimpan sementara di server dan akan dikirim ulang otomatis.'
}

async function saveRecord(body: FormData) {
  saving.value = true
  progresUnggah.value = 0
  errorMessage.value = ''
  try {
    const endpoint = editingRecord.value?.id ? `/api/maintenance/${editingRecord.value.id}` : '/api/maintenance'
    const method = editingRecord.value?.id ? 'PUT' : 'POST'
    const hasil: any = await kirimDenganProgres(endpoint, { method: method, body }, p => { progresUnggah.value = p })
    driveWarning.value = pesanDrive(hasil?.drive)
    await refresh()
    closeEditor()
  } catch (error: any) {
    errorMessage.value = error?.data?.statusMessage || 'Maintenance gagal disimpan.'
  } finally {
    saving.value = false
  }
}

async function removeRecord(log: any) {
  if (!await confirmDialog(dampakHapusMaintenance(log))) return
  await $fetch(`/api/maintenance/${log.id}`, { method: 'DELETE' })
  if (editingRecord.value?.id === log.id) closeEditor()
  await refresh()
}
</script>

<template>
  <section class="section-header">
    <div>
      <h1>Maintenance</h1>
      <p>Riwayat preventive, corrective, dan emergency maintenance lengkap dengan foto dan dokumen pendukung.</p>
    </div>
    <button v-if="canEdit" class="button primary" type="button" @click="openCreate"><Plus />Maintenance</button>
  </section>

  <p v-if="driveWarning" class="alert drive-warning">{{ driveWarning }} <button class="link-button" type="button" @click="driveWarning = ''">Tutup</button></p>
  <MaintenanceEditor
    v-if="showEditor"
    :assets="assets || []"
    :catalogs="catalogs"
    :templates="templates || []"
    :initial-record="editingRecord"
    :busy="saving"
    :progres="progresUnggah"
    :error-message="errorMessage"
    ref="editor"
    @cancel="closeEditor"
    @submit="saveRecord"
  />

  <form class="table-filters">
    <FilterSelect v-model="filters.assetId" :options="assetOptions" empty-label="Semua aset" />
    <FilterSelect v-model="filters.type" :options="maintenanceTypes" empty-label="Semua jenis" />
  </form>

  <div class="table-wrap">
    <table>
      <thead>
        <tr>
          <th>Tanggal</th>
          <th>Aset</th>
          <th>Jenis</th>
          <th>Teknisi</th>
          <th>Durasi</th>
          <th>Lampiran</th>
          <th>Deskripsi</th>
          <th>Aksi</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="log in logs" :key="log.id">
          <td>{{ log.maintenanceDate }}</td>
          <td><NuxtLink :to="`/assets/${log.assetId}`">{{ log.assetCode }}</NuxtLink></td>
          <td>{{ log.maintenanceTypeLabel }}</td>
          <td>{{ log.technicianLabel }}</td>
          <td>{{ log.durationHours || '-' }} jam</td>
          <td>{{ log.photos?.length || 0 }} foto / {{ log.documents?.length || 0 }} dokumen</td>
          <td><LinkedText :text="log.description" /></td>
          <td>
            <div class="row-actions">
              <NuxtLink class="icon-button" :to="`/maintenance/${log.id}`" title="Lihat detail"><Eye /></NuxtLink>
              <button v-if="canEdit" class="icon-button" type="button" title="Edit maintenance" @click="openEdit(log)"><Pencil /></button>
              <button v-if="boleh('hapus')" class="icon-button danger-action" type="button" title="Hapus maintenance" @click="removeRecord(log)"><Trash2 /></button>
            </div>
          </td>
        </tr>
        <tr v-if="!logs?.length"><td colspan="8" class="empty-cell">Belum ada maintenance.</td></tr>
      </tbody>
    </table>
  </div>
</template>
