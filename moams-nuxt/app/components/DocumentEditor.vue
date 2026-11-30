<script setup lang="ts">
/**
 * Editor dokumen. Mengikuti pola MaintenanceEditor dan CalibrationEditor:
 * muncul hanya saat menambah atau mengedit, bukan formulir yang selalu terpasang
 * di samping galeri.
 */
import { Paperclip, Upload, X } from 'lucide-vue-next'
import { documentFileAccept } from '~~/shared/attachment-links'

const props = defineProps<{
  assets: any[]
  categories: { value: string; label: string }[]
  /** Kosong atau tanpa id berarti menambah dokumen baru. */
  initialRecord?: Record<string, any> | null
  busy?: boolean
  /** Kemajuan unggah berkas 0–100 (null = belum diketahui). */
  progres?: number | null
  errorMessage?: string
}>()

const emit = defineEmits<{
  cancel: []
  submit: [payload: FormData]
}>()

// Yang menentukan mode edit adalah adanya id rekaman, bukan sekadar objek yang
// truthy: halaman induk mengirim objek kosong saat menambah dokumen baru.
const isEditing = computed(() => Boolean(props.initialRecord?.id))

const form = reactive({
  assetId: '',
  category: '',
  title: '',
  description: '',
  externalUrl: ''
})
const attachmentMode = ref<'file' | 'link'>('file')
const existingFiles = ref<any[]>([])
const removedFileIds = ref<string[]>([])
const fileMode = ref<'tambah' | 'ganti'>('tambah')
const selectedFiles = ref<File[]>([])
const fileInputKey = ref(0)
const localError = ref('')

const assetOptions = computed(() => props.assets.map(asset => ({
  value: asset.id,
  label: `${asset.code} - ${asset.name}`,
  hint: asset.province
})))

watchEffect(() => {
  const record = props.initialRecord || {}
  form.assetId = record.assetId || ''
  form.category = record.category || props.categories[0]?.value || ''
  form.title = record.title || ''
  form.description = record.description || ''
  form.externalUrl = record.externalUrl || ''
  attachmentMode.value = record.externalUrl ? 'link' : 'file'
  existingFiles.value = record.attachments || []
  removedFileIds.value = []
  fileMode.value = 'tambah'
  selectedFiles.value = []
  fileInputKey.value += 1
  localError.value = ''
  nextTick(() => { snapshotAwal.value = keadaanForm() })
})

// ---------------------------------------------------------------- konfirmasi
const { confirmDialog } = useConfirmDialog()
const snapshotAwal = ref('')
function keadaanForm() {
  return snapshotForm({ form, mode: attachmentMode.value, hapus: removedFileIds.value, fileMode: fileMode.value, baru: selectedFiles.value })
}
const isDirty = computed(() => Boolean(snapshotAwal.value) && keadaanForm() !== snapshotAwal.value)
const { izinkanKeluar, jagaLagi } = useUnsavedChangesGuard(() => isDirty.value, 'Isian dokumen yang belum disimpan akan hilang.')
watch(() => props.errorMessage, (pesan) => { if (pesan) jagaLagi() })

async function mintaBuangPerubahan() {
  if (!isDirty.value) return true
  return await confirmDialog({
    title: 'Buang perubahan dokumen?',
    message: 'Isian dan berkas yang dipilih pada form ini belum disimpan dan akan hilang.',
    tone: 'danger',
    confirmLabel: 'Buang perubahan',
    cancelLabel: 'Lanjut mengisi'
  })
}

async function batal() {
  if (!await mintaBuangPerubahan()) return
  izinkanKeluar()
  emit('cancel')
}

function dampakSimpan() {
  if (!isEditing.value) return []
  const dampak: string[] = []
  const lama = existingFiles.value.length
  if (attachmentMode.value === 'link' && lama && !props.initialRecord?.externalUrl) {
    dampak.push(`Dokumen diubah menjadi tautan: ${lama} berkas lama dihapus.`)
  } else if (attachmentMode.value === 'file') {
    if (fileMode.value === 'ganti' && selectedFiles.value.length && lama) dampak.push(`${lama} berkas lama diganti dengan ${selectedFiles.value.length} berkas baru (berkas lama dihapus).`)
    else if (removedFileIds.value.length) dampak.push(`${removedFileIds.value.length} berkas dihapus dari dokumen ini.`)
  }
  if (dampak.length) dampak.push('Berkas yang dihapus di Google Drive dipindah ke sampah.')
  if ((props.initialRecord?.assetId || '') !== form.assetId) {
    const nama = (id: string) => props.assets.find(asset => asset.id === id)?.name || 'Dokumen Umum'
    dampak.push(`Dokumen dipindah dari ${nama(props.initialRecord?.assetId || '')} ke ${nama(form.assetId)}${form.category === 'PKS' ? ' (ikut pindah di Dokumen PKS aset)' : ''}.`)
  }
  return dampak
}

defineExpose({ mintaBuangPerubahan, isDirty })

function chooseFiles(event: Event) {
  selectedFiles.value = [...((event.target as HTMLInputElement).files || [])]
}

function dropSelectedFile(index: number) {
  selectedFiles.value = selectedFiles.value.filter((_, posisi) => posisi !== index)
}

function toggleExistingFile(id: string) {
  removedFileIds.value = removedFileIds.value.includes(id)
    ? removedFileIds.value.filter(item => item !== id)
    : [...removedFileIds.value, id]
}

// Berapa berkas yang akan dimiliki dokumen setelah perubahan disimpan.
const remainingFiles = computed(() => {
  if (attachmentMode.value === 'link') return 0
  if (fileMode.value === 'ganti' && selectedFiles.value.length) return selectedFiles.value.length
  return existingFiles.value.filter(item => !removedFileIds.value.includes(item.id)).length + selectedFiles.value.length
})

function formatBytes(value?: number) {
  if (!value) return '-'
  if (value < 1024 * 1024) return `${Math.ceil(value / 1024)} KB`
  return `${(value / 1024 / 1024).toFixed(1)} MB`
}

async function submit() {
  const usingLink = attachmentMode.value === 'link'
  if (!form.title.trim()) {
    localError.value = 'Judul dokumen wajib diisi.'
    return
  }
  if (usingLink && !form.externalUrl.trim()) {
    localError.value = 'Isi tautan dokumen terlebih dahulu.'
    return
  }
  if (!usingLink && remainingFiles.value === 0) {
    localError.value = isEditing.value
      ? 'Dokumen harus menyisakan minimal satu berkas. Tambahkan berkas baru atau batalkan penghapusan.'
      : 'Pilih berkas dari komputer terlebih dahulu.'
    return
  }
  localError.value = ''
  const dampak = dampakSimpan()
  const kategori = props.categories.find(item => item.value === form.category)?.label || form.category
  const aset = props.assets.find(asset => asset.id === form.assetId)
  const isian = isEditing.value ? isianBerubah(props.initialRecord, form, LABEL_DOKUMEN) : []
  if (!await confirmDialog({
    title: isEditing.value ? 'Simpan perubahan dokumen?' : 'Simpan dokumen baru?',
    message: isEditing.value
      ? (isian.length || dampak.length || selectedFiles.value.length ? `Perubahan pada "${form.title}":` : 'Tidak ada isian yang berubah. Simpan tetap dilanjutkan?')
      : `"${form.title}" (${kategori}) untuk ${aset ? `${aset.code} ${aset.name}` : 'Dokumen Umum'}.`,
    details: [
      isian.length ? `Isian yang diubah: ${kalimatIsian(isian)}.` : '',
      usingLink ? (isEditing.value ? '' : 'Berupa tautan dokumen.') : selectedFiles.value.length ? `${selectedFiles.value.length} berkas baru diunggah${aset || !form.assetId ? ' ke Google Drive' : ''}.` : '',
      ...dampak
    ].filter(Boolean),
    tone: dampak.length ? 'warning' : 'primary',
    confirmLabel: 'Ya, simpan',
    cancelLabel: 'Periksa lagi'
  })) return
  izinkanKeluar()

  const body = new FormData()
  body.set('assetId', form.assetId)
  body.set('category', form.category)
  body.set('title', form.title)
  body.set('description', form.description)
  if (usingLink) {
    body.set('externalUrl', form.externalUrl.trim())
  } else {
    for (const file of selectedFiles.value) body.append('files', file)
    if (isEditing.value) {
      body.set('modeBerkas', fileMode.value)
      for (const id of removedFileIds.value) body.append('hapusBerkas', id)
    }
  }
  emit('submit', body)
}
</script>

<template>
  <form class="info-card document-editor" @submit.prevent="submit">
    <div class="panel-heading">
      <h2>{{ isEditing ? `Edit Dokumen: ${form.title || 'tanpa judul'}` : 'Tambah Dokumen' }}</h2>
      <button class="icon-button" type="button" title="Tutup" @click="batal"><X /></button>
    </div>

    <div class="form-grid">
      <label>
        <span>Aset Terkait</span>
        <FilterSelect v-model="form.assetId" :options="assetOptions" empty-label="Dokumen Umum" />
        <small>Kosongkan bila dokumen berlaku umum untuk seluruh aloptama.</small>
      </label>
      <label>
        <span>Kategori</span>
        <FilterSelect v-model="form.category" :options="categories" :empty-label="null" />
      </label>
      <label class="span-2"><span>Judul</span><input v-model.trim="form.title" required maxlength="500" /></label>

      <div class="span-2">
        <div class="attachment-mode-switch" role="tablist">
          <button type="button" :class="{ active: attachmentMode === 'file' }" @click="attachmentMode = 'file'">Unggah Berkas</button>
          <button type="button" :class="{ active: attachmentMode === 'link' }" @click="attachmentMode = 'link'">Tautan Google Docs/Drive</button>
        </div>
      </div>

      <template v-if="attachmentMode === 'file'">
        <div v-if="isEditing && existingFiles.length" class="span-2 existing-files">
          <span class="field-label">Berkas saat ini ({{ existingFiles.length }})</span>
          <ul>
            <li v-for="berkas in existingFiles" :key="berkas.id" :class="{ dihapus: removedFileIds.includes(berkas.id) }">
              <Paperclip />
              <a :href="berkas.url" target="_blank" rel="noreferrer noopener">{{ berkas.originalFileName || 'Berkas' }}</a>
              <small>{{ formatBytes(berkas.fileSize) }}</small>
              <button type="button" class="link-button" @click="toggleExistingFile(berkas.id)">
                {{ removedFileIds.includes(berkas.id) ? 'Batal hapus' : 'Hapus' }}
              </button>
            </li>
          </ul>
          <div class="file-mode-switch">
            <label><input v-model="fileMode" type="radio" value="tambah" /><span>Tambahkan berkas baru</span></label>
            <label><input v-model="fileMode" type="radio" value="ganti" /><span>Ganti seluruh berkas lama</span></label>
          </div>
        </div>

        <label class="span-2">
          <span>{{ isEditing ? 'Tambah Berkas' : 'Berkas dari Komputer' }}</span>
          <input :key="fileInputKey" type="file" multiple :accept="documentFileAccept" @change="chooseFiles" />
          <small>Dapat memilih lebih dari satu berkas sekaligus. Maksimal 20 MB per berkas.</small>
        </label>

        <ul v-if="selectedFiles.length" class="span-2 selected-files">
          <li v-for="(file, index) in selectedFiles" :key="`${file.name}-${index}`">
            <Paperclip /><span>{{ file.name }}</span><small>{{ formatBytes(file.size) }}</small>
            <button type="button" class="link-button" @click="dropSelectedFile(index)">Batalkan</button>
          </li>
        </ul>
      </template>

      <label v-else class="span-2">
        <span>Tautan Dokumen</span>
        <input v-model.trim="form.externalUrl" type="url" placeholder="https://docs.google.com/document/d/..." />
        <small>Tempel tautan Google Docs, Sheets, Slides, atau Drive yang izin berbaginya sudah dibuka.</small>
      </label>

      <label class="span-2"><span>Deskripsi</span><textarea v-model.trim="form.description" rows="3" maxlength="10000" /></label>
    </div>

    <p v-if="localError || errorMessage" class="alert">{{ localError || errorMessage }}</p>
    <div class="form-actions">
      <ProgressBar v-if="busy" class="progres-form" kecil :nilai="persenSimpan(progres)"
        :label="progres != null && progres >= 100 ? 'Menyimpan di server…' : 'Mengunggah berkas…'" />
      <button class="button primary" type="submit" :disabled="busy">
        <span v-if="busy" class="putar" aria-hidden="true" /><Upload v-else />{{ busy ? 'Menyimpan...' : isEditing ? 'Simpan Perubahan' : 'Simpan Dokumen' }}
      </button>
      <button class="button ghost" type="button" @click="batal">Batal</button>
    </div>
  </form>
</template>

<style scoped>
.document-editor { margin-bottom: 16px; border-color: var(--primary); }
.field-label { display: block; margin-bottom: 4px; color: var(--muted); font-size: 12px; font-weight: 700; }
.existing-files ul, .selected-files { margin: 0 0 8px; padding: 0; list-style: none; }
.existing-files li, .selected-files li {
  display: flex; padding: 6px 0; gap: 8px; align-items: center; font-size: 12px; border-bottom: 1px solid var(--line);
}
.existing-files li svg, .selected-files li svg { width: 14px; height: 14px; flex: none; color: var(--muted); }
.existing-files li a, .selected-files li span { overflow: hidden; flex: 1; text-overflow: ellipsis; white-space: nowrap; }
.existing-files li.dihapus { opacity: 0.55; }
.existing-files li.dihapus a { text-decoration: line-through; }
.file-mode-switch { display: flex; gap: 16px; flex-wrap: wrap; font-size: 12px; }
.file-mode-switch label { display: inline-flex; gap: 6px; align-items: center; white-space: nowrap; }
.file-mode-switch input { width: auto; margin: 0; }
</style>
