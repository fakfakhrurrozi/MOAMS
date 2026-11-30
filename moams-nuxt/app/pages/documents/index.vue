<script setup lang="ts">
import { Download, ExternalLink, FileText, FolderOpen, Link2, Paperclip, Pencil, Plus, Trash2 } from 'lucide-vue-next'

const { user, loadUser } = useAuthSession()
await loadUser()
const { boleh } = useIzin()
const canEdit = computed(() => boleh('dokumen.ubah'))

// `owner` kosong berarti semua dokumen, 'umum' hanya arsip tanpa aset,
// selain itu berisi id aset tertentu.
const filters = reactive({ q: '', category: '', year: '', owner: '' })
const searchInput = ref('')
const { data: documents, refresh } = await useFetch<any[]>('/api/documents', { query: filters, watch: [filters] })
const { data: assets } = await useFetch<any[]>('/api/assets')
const { catalogOptions } = useSystemCatalogs()
const documentCategories = computed(() => catalogOptions('DOCUMENT_CATEGORY'))

const showEditor = ref(false)
const editingRecord = ref<Record<string, any> | null>(null)
const saving = ref(false)
/** Kemajuan unggah berkas (0–100) selama menyimpan; null = belum diketahui. */
const progresUnggah = ref<number | null>(null)
const errorMessage = ref('')
const successMessage = ref('')

const years = computed(() => [...new Set((documents.value || []).map(document => document.createdAt?.slice(0, 4)).filter(Boolean))].sort().reverse())
const assetOptions = computed(() => (assets.value || []).map(asset => ({
  value: asset.id,
  label: `${asset.code} - ${asset.name}`,
  hint: asset.province
})))
const ownerOptions = computed(() => [
  { value: 'umum', label: 'Dokumen Umum' },
  ...assetOptions.value
])
const categoryOptions = computed(() => documentCategories.value.map(item => ({ value: item.value, label: item.label })))
const yearOptions = computed(() => years.value.map(year => ({ value: String(year), label: String(year) })))
const generalCount = computed(() => (documents.value || []).filter(item => !item.assetId).length)

let searchTimer: ReturnType<typeof setTimeout> | undefined
watch(searchInput, (value) => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => { filters.q = value.trim() }, 350)
})
onBeforeUnmount(() => clearTimeout(searchTimer))

const editor = ref<{ mintaBuangPerubahan: () => Promise<boolean> } | null>(null)
const { confirmDialog } = useConfirmDialog()
async function bolehGantiForm() {
  return !showEditor.value || !editor.value || await editor.value.mintaBuangPerubahan()
}

async function openCreate() {
  if (!canEdit.value) return
  if (!await bolehGantiForm()) return
  editingRecord.value = {}
  errorMessage.value = ''
  successMessage.value = ''
  showEditor.value = true
  nextTick(() => window.scrollTo({ top: 0, behavior: 'smooth' }))
}

async function openEdit(document: any) {
  if (!canEdit.value) return
  if (showEditor.value && editingRecord.value?.id === document.id) return
  if (!await bolehGantiForm()) return
  editingRecord.value = JSON.parse(JSON.stringify(document))
  errorMessage.value = ''
  successMessage.value = ''
  showEditor.value = true
  nextTick(() => window.scrollTo({ top: 0, behavior: 'smooth' }))
}

function closeEditor() {
  showEditor.value = false
  editingRecord.value = null
  errorMessage.value = ''
}

const driveWarning = ref('')

/** Pesan bila berkas belum berhasil dikirim ke Google Drive. */
function pesanDrive(drive?: { pending?: number; error?: string | null }) {
  if (!drive?.pending) return ''
  return `${drive.pending} berkas belum terkirim ke Google Drive (${drive.error || 'Drive tidak dapat diakses'}). `
    + 'Berkas disimpan sementara di server dan akan dikirim ulang otomatis.'
}

async function saveDocument(body: FormData) {
  saving.value = true
  progresUnggah.value = 0
  errorMessage.value = ''
  const id = editingRecord.value?.id
  const judul = String(body.get('title') || 'Dokumen')
  try {
    const hasil: any = await kirimDenganProgres(id ? `/api/documents/${id}` : '/api/documents', { method: id ? 'PUT' : 'POST', body }, p => { progresUnggah.value = p })
    successMessage.value = id ? `Perubahan pada "${judul}" tersimpan.` : `Dokumen "${judul}" tersimpan.`
    driveWarning.value = pesanDrive(hasil?.drive)
    closeEditor()
    await refresh()
    setTimeout(() => { successMessage.value = '' }, 6000)
  } catch (error: any) {
    errorMessage.value = error?.data?.statusMessage || 'Dokumen gagal disimpan.'
  } finally {
    saving.value = false
  }
}

async function removeDocument(document: any) {
  const opsi = dampakHapusDokumen({ ...document, files: Array.from({ length: document.fileCount || 0 }) })
  if (document.driveState === 'drive') opsi.details = ['Berkas di Google Drive ikut dipindah ke Sampah.', ...(opsi.details || []).filter(item => !item.includes('Google Drive'))]
  if (!await confirmDialog(opsi)) return
  await $fetch(`/api/documents/${document.id}`, { method: 'DELETE' })
  if (editingRecord.value?.id === document.id) closeEditor()
  await refresh()
}

function formatBytes(value?: number) {
  if (!value) return '-'
  if (value < 1024 * 1024) return `${Math.ceil(value / 1024)} KB`
  return `${(value / 1024 / 1024).toFixed(1)} MB`
}
</script>

<template>
  <section class="section-header">
    <div>
      <h1>Dokumen</h1>
      <p>
        Arsip dokumen Aloptama: manual book, SOP, datasheet, berita acara, dan berkas pendukung lainnya.
        Dokumen yang tidak terkait aset tertentu dapat disimpan sebagai dokumen umum.
      </p>
    </div>
    <button v-if="canEdit" class="button primary" type="button" @click="openCreate"><Plus />Dokumen</button>
  </section>

  <DocumentEditor
    v-if="showEditor"
    :assets="assets || []"
    :categories="categoryOptions"
    :initial-record="editingRecord"
    :busy="saving"
    :progres="progresUnggah"
    :error-message="errorMessage"
    ref="editor"
    @cancel="closeEditor"
    @submit="saveDocument"
  />

  <form class="table-filters" @submit.prevent>
    <input v-model="searchInput" type="search" placeholder="Cari judul, deskripsi, atau kode aset" />
    <FilterSelect v-model="filters.owner" :options="ownerOptions" empty-label="Semua dokumen" />
    <FilterSelect v-model="filters.category" :options="categoryOptions" empty-label="Semua kategori" />
    <FilterSelect v-model="filters.year" :options="yearOptions" empty-label="Semua tahun" />
  </form>

  <p v-if="successMessage" class="success-note">{{ successMessage }}</p>
  <p v-if="driveWarning" class="alert drive-warning">{{ driveWarning }} <button class="link-button" type="button" @click="driveWarning = ''">Tutup</button></p>

  <div class="info-card">
    <div class="panel-heading">
      <h2>Document Gallery</h2>
      <strong>{{ documents?.length || 0 }}</strong>
    </div>
    <p class="muted gallery-note">
      <FolderOpen />
      <span>Menampilkan seluruh dokumen, termasuk <strong>{{ generalCount }}</strong> dokumen umum.</span>
    </p>

    <div class="document-gallery">
      <article
        v-for="document in documents" :key="document.id"
        class="document-tile managed-document-tile" :class="{ sedang: editingRecord?.id === document.id }"
      >
        <component :is="document.isExternalLink ? Link2 : FileText" />
        <span>{{ document.categoryLabel }}<template v-if="document.isGoogleDoc"> · Google</template></span>
        <DriveBadge :state="document.driveState" :error="document.driveError" />
        <strong>{{ document.title }}</strong>
        <small>
          {{ document.assetCode || 'Dokumen Umum' }} · {{ document.createdAt }} ·
          {{ document.isExternalLink ? 'Tautan' : `${document.fileCount || 0} berkas` }}
        </small>

        <small v-if="document.description" class="tile-desc"><LinkedText :text="document.description" /></small>

        <ul v-if="document.attachments?.length" class="tile-files">
          <li v-for="berkas in document.attachments" :key="berkas.id">
            <a :href="berkas.url" target="_blank" rel="noreferrer noopener">
              <Paperclip /><span class="tile-file-nama" :title="berkas.originalFileName || 'Berkas'">{{ berkas.originalFileName || 'Berkas' }}</span>
            </a>
            <small>{{ formatBytes(berkas.fileSize) }}</small>
          </li>
        </ul>
        <a
          v-else-if="document.externalUrl" class="tile-link" :href="document.externalUrl"
          target="_blank" rel="noreferrer noopener"
        ><ExternalLink />{{ document.externalUrl }}</a>

        <div class="document-actions">
          <a v-if="document.fileCount" class="icon-button" :href="document.fileUrl" target="_blank" title="Buka berkas pertama"><Download /></a>
          <a v-else-if="document.externalUrl" class="icon-button" :href="document.externalUrl" target="_blank" rel="noreferrer noopener" title="Buka tautan"><ExternalLink /></a>
          <button v-if="canEdit" class="icon-button" type="button" title="Edit dokumen" @click="openEdit(document)"><Pencil /></button>
          <button v-if="boleh('hapus')" class="icon-button danger-action" type="button" title="Hapus dokumen" @click="removeDocument(document)"><Trash2 /></button>
        </div>
      </article>
      <p v-if="!documents?.length" class="muted">Belum ada dokumen yang cocok dengan filter.</p>
    </div>
  </div>
</template>

<style scoped>
.success-note {
  margin: 0 0 12px; padding: 8px 10px;
  color: var(--th-ok-text, #166534); font-size: 12px; background: var(--th-tint-ok, #ecfdf5); border-left: 3px solid #16a34a; border-radius: 4px;
}
.gallery-note { display: flex; margin: 0 0 10px; gap: 6px; align-items: center; font-size: 12px; }
.gallery-note svg { width: 15px; height: 15px; flex: none; }
.tile-desc { display: block; margin-top: 4px; color: var(--muted); font-size: 11px; }
.tile-files { margin: 6px 0 0; padding: 0; list-style: none; }
.tile-files li { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; align-items: center; font-size: 12px; }
.tile-files a { display: flex; min-width: 0; gap: 4px; align-items: center; }
.tile-file-nama { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tile-files small { color: var(--muted); white-space: nowrap; }
.tile-files svg, .tile-link svg { width: 13px; height: 13px; flex: none; }
.tile-link {
  display: inline-flex; overflow: hidden; margin-top: 6px; gap: 4px; align-items: center;
  font-size: 11px; text-overflow: ellipsis; white-space: nowrap;
}
.managed-document-tile.sedang { border-color: var(--primary); box-shadow: 0 0 0 2px rgba(11, 53, 102, 0.18); }
</style>
