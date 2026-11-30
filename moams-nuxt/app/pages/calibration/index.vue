<script setup lang="ts">
import { Eye, Pencil, Plus, Trash2 } from 'lucide-vue-next'

const { user, loadUser } = useAuthSession()
await loadUser()
const { boleh } = useIzin()
const canEdit = computed(() => boleh('kalibrasi.ubah'))
const { confirmDialog } = useConfirmDialog()

const route = useRoute()
const filters = reactive({
  status: typeof route.query.status === 'string' ? route.query.status : '',
  assetId: typeof route.query.assetId === 'string' ? route.query.assetId : ''
})
const { data: logs, refresh } = await useFetch<any[]>('/api/calibration', { query: filters, watch: [filters] })
const { data: assets } = await useFetch<any[]>('/api/assets', { query: { detail: 'sensors' } })
const { data: catalogs } = await useFetch<any>('/api/catalogs')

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
async function bolehGantiForm() {
  return !showEditor.value || !editor.value || await editor.value.mintaBuangPerubahan()
}

async function openCreate() {
  if (!await bolehGantiForm()) return
  if (!canEdit.value) return
  editingRecord.value = typeof route.query.assetId === 'string' ? { assetId: route.query.assetId } : {}
  errorMessage.value = ''
  showEditor.value = true
  navigateTo({ path: '/calibration', query: { ...(filters.assetId ? { assetId: filters.assetId } : {}), new: '1' } }, { replace: true })
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

async function openEdit(calibration: any) {
  if (showEditor.value && editingRecord.value?.id === calibration.id) return
  if (!await bolehGantiForm()) return
  if (!canEdit.value) return
  editingRecord.value = JSON.parse(JSON.stringify(calibration))
  errorMessage.value = ''
  showEditor.value = true
  navigateTo({ path: '/calibration', query: { ...(filters.assetId ? { assetId: filters.assetId } : {}), ...(filters.status ? { status: filters.status } : {}), edit: calibration.id } }, { replace: true })
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

function closeEditor() {
  showEditor.value = false
  editingRecord.value = null
  errorMessage.value = ''
  navigateTo({ path: '/calibration', query: { ...(filters.assetId ? { assetId: filters.assetId } : {}), ...(filters.status ? { status: filters.status } : {}) } }, { replace: true })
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
    const endpoint = editingRecord.value?.id ? `/api/calibration/${editingRecord.value.id}` : '/api/calibration'
    const method = editingRecord.value?.id ? 'PUT' : 'POST'
    const hasil: any = await kirimDenganProgres(endpoint, { method: method, body }, p => { progresUnggah.value = p })
    driveWarning.value = pesanDrive(hasil?.drive)
    await refresh()
    closeEditor()
  } catch (error: any) {
    errorMessage.value = error?.data?.statusMessage || 'Kalibrasi gagal disimpan.'
  } finally {
    saving.value = false
  }
}

async function removeRecord(log: any) {
  if (!await confirmDialog(dampakHapusKalibrasi(log))) return
  await $fetch(`/api/calibration/${log.id}`, { method: 'DELETE' })
  if (editingRecord.value?.id === log.id) closeEditor()
  await refresh()
}
</script>

<template>
  <section class="section-header">
    <div>
      <h1>Kalibrasi</h1>
      <p>Sertifikat, hasil kalibrasi, dan dokumen pendukung dalam satu halaman kerja.</p>
    </div>
    <button v-if="canEdit" class="button primary" type="button" @click="openCreate"><Plus />Kalibrasi</button>
  </section>

  <p v-if="driveWarning" class="alert drive-warning">{{ driveWarning }} <button class="link-button" type="button" @click="driveWarning = ''">Tutup</button></p>
  <CalibrationEditor
    v-if="showEditor"
    :assets="assets || []"
    :catalogs="catalogs"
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
    <select v-model="filters.status">
      <option value="">Semua status</option>
      <option value="valid">Masih Berlaku</option>
      <option value="warning">Kurang dari 30 hari</option>
      <option value="expired">Kadaluarsa</option>
    </select>
  </form>

  <div class="table-wrap">
    <table>
      <thead>
        <tr>
          <th>Aset</th>
          <th>Tanggal</th>
          <th>Vendor</th>
          <th>No. Sertifikat</th>
          <th>Masa Berlaku</th>
          <th>Status</th>
          <th>Dokumen</th>
          <th>Aksi</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="calibration in logs" :key="calibration.id">
          <td><NuxtLink :to="`/assets/${calibration.assetId}`">{{ calibration.assetCode }}</NuxtLink></td>
          <td>{{ calibration.calibrationDate }}</td>
          <td>{{ calibration.vendorLabel }}</td>
          <td>{{ calibration.certificateNumber }}</td>
          <td>{{ calibration.expiryDate }}</td>
          <td><span class="status-pill" :class="calibration.status">{{ calibration.statusLabel }}</span></td>
          <td>{{ calibration.documents?.length || 0 }} berkas</td>
          <td>
            <div class="row-actions">
              <NuxtLink class="icon-button" :to="`/calibration/${calibration.id}`" title="Lihat detail"><Eye /></NuxtLink>
              <button v-if="canEdit" class="icon-button" type="button" title="Edit kalibrasi" @click="openEdit(calibration)"><Pencil /></button>
              <button v-if="boleh('hapus')" class="icon-button danger-action" type="button" title="Hapus kalibrasi" @click="removeRecord(calibration)"><Trash2 /></button>
            </div>
          </td>
        </tr>
        <tr v-if="!logs?.length"><td colspan="8" class="empty-cell">Belum ada kalibrasi.</td></tr>
      </tbody>
    </table>
  </div>
</template>
