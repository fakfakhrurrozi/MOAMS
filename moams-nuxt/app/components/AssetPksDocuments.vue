<script setup lang="ts">
import { ExternalLink, FileText, Link2, Paperclip, Plus, RotateCcw, Trash2, Upload, X } from 'lucide-vue-next'
import { documentFileAccept } from '~~/shared/attachment-links'

/**
 * Lampiran dokumen PKS langsung dari formulir aset: berkas dari komputer
 * atau tautan (Google Drive, Google Docs, OneDrive, dan sebagainya).
 *
 * Semua perubahan mengikuti tombol Simpan formulir aset: lampiran baru dan
 * dokumen yang ditandai hapus hanya ditampung di sini, lalu dikirim lewat
 * `commit(assetId)` setelah aset berhasil disimpan. Bila formulir dibatalkan,
 * tidak ada yang berubah.
 */
const props = defineProps<{ assetId?: string; assetName?: string }>()

interface Queued { key: string; title: string; files: File[]; link: string }

const { boleh } = useIzin()
const documents = ref<any[]>([])
const queued = ref<Queued[]>([])
const akanDihapus = ref<string[]>([])
const title = ref('')
const link = ref('')
const files = ref<File[]>([])
const fileKey = ref(0)
const message = ref('')
const error = ref('')

const defaultTitle = computed(() => `PKS ${props.assetName || ''}`.trim())

async function load() {
  if (!props.assetId) return
  documents.value = await $fetch<any[]>('/api/documents', { query: { owner: props.assetId, category: 'PKS' } })
}

onMounted(load)
watch(() => props.assetId, load)

function pickFiles(event: Event) {
  files.value = Array.from((event.target as HTMLInputElement).files || [])
}

function resetInput() {
  title.value = ''
  link.value = ''
  files.value = []
  fileKey.value += 1
}

function formData(assetId: string, item: { title: string; files: File[]; link: string }) {
  const body = new FormData()
  body.set('assetId', assetId)
  body.set('category', 'PKS')
  body.set('title', item.title)
  body.set('description', 'Dilampirkan dari formulir aset.')
  if (item.link) body.set('externalUrl', item.link)
  for (const file of item.files) body.append('files', file)
  return body
}

/** Menampung berkas/tautan di isian. Mengembalikan pesan galat, atau string kosong. */
function attach(dariSimpan = false): string {
  error.value = ''
  message.value = ''
  const item = { title: title.value.trim() || defaultTitle.value || 'Dokumen PKS', files: files.value, link: link.value.trim() }
  if (!item.files.length && !item.link) {
    if (dariSimpan) return ''
    error.value = 'Pilih berkas atau isi tautan dokumen PKS.'
    return error.value
  }
  if (item.link && !/^https?:\/\//i.test(item.link)) {
    error.value = 'Tautan dokumen PKS harus diawali http:// atau https://'
    return error.value
  }
  queued.value.push({ key: `${Date.now()}-${Math.random()}`, ...item })
  resetInput()
  if (!dariSimpan) message.value = 'Dokumen PKS ditambahkan ke daftar dan tersimpan saat Anda klik Simpan.'
  return ''
}

/**
 * Dipanggil sebelum Simpan: berkas yang sudah dipilih atau tautan yang sudah
 * ditempel tetapi belum diklik "Lampirkan" ikut ditampung, supaya tidak
 * hilang diam-diam. Mengembalikan pesan galat bila isiannya salah.
 */
function attachPending() {
  return attach(true)
}

function toggleHapus(document: any) {
  akanDihapus.value = akanDihapus.value.includes(document.id)
    ? akanDihapus.value.filter(id => id !== document.id)
    : [...akanDihapus.value, document.id]
}

/** Ringkasan perubahan yang belum disimpan, untuk dialog konfirmasi. */
function pendingSummary() {
  return {
    tambah: queued.value.map(item => item.title),
    hapus: documents.value.filter(document => akanDihapus.value.includes(document.id)).map(document => document.title),
    adaIsian: Boolean(files.value.length || link.value.trim())
  }
}

/**
 * Dipanggil setelah aset tersimpan: mengunggah lampiran baru dan menghapus
 * dokumen yang ditandai. Mengembalikan judul dokumen yang gagal diproses.
 */
async function commit(assetId: string) {
  const failed: string[] = []
  for (const item of queued.value) {
    try {
      await $fetch('/api/documents', { method: 'POST', body: formData(assetId, item) })
    } catch {
      failed.push(item.title)
    }
  }
  for (const id of akanDihapus.value) {
    try {
      await $fetch(`/api/documents/${id}`, { method: 'DELETE' })
    } catch {
      failed.push(documents.value.find(document => document.id === id)?.title || 'dokumen PKS')
    }
  }
  queued.value = []
  akanDihapus.value = []
  await load()
  return failed
}

defineExpose({ uploadQueued: commit, commit, attachPending, pendingSummary })
</script>

<template>
  <div class="pks-attach">
    <span class="field-label">Dokumen PKS</span>
    <ul v-if="documents.length || queued.length" class="pks-attach-list">
      <li v-for="document in documents" :key="document.id" :class="{ 'pks-attach-removed': akanDihapus.includes(document.id) }">
        <component :is="document.externalUrl ? Link2 : FileText" />
        <a :href="document.fileUrl" target="_blank" rel="noreferrer noopener">{{ document.title }}</a>
        <small v-if="akanDihapus.includes(document.id)">dihapus saat Simpan</small>
        <small v-else>{{ document.externalUrl ? (document.linkProvider || 'Tautan') : (document.originalFileName || 'Berkas') }}</small>
        <DriveBadge v-if="!akanDihapus.includes(document.id)" :state="document.driveState" :error="document.driveError" />
        <a class="icon-button" :href="document.fileUrl" target="_blank" rel="noreferrer noopener" title="Buka"><ExternalLink /></a>
        <button v-if="akanDihapus.includes(document.id)" class="icon-button" type="button" title="Batal hapus" @click="toggleHapus(document)"><RotateCcw /></button>
        <button v-else-if="boleh('hapus')" class="icon-button danger-action" type="button" title="Hapus dokumen" @click="toggleHapus(document)"><Trash2 /></button>
      </li>
      <li v-for="item in queued" :key="item.key" class="pks-attach-queued">
        <Upload />
        <span>{{ item.title }}</span>
        <small>{{ item.link ? 'Tautan' : `${item.files.length} berkas` }} · tersimpan saat Simpan</small>
        <button class="icon-button danger-action" type="button" title="Batalkan lampiran" @click="queued = queued.filter(q => q !== item)"><X /></button>
      </li>
    </ul>
    <p v-else class="muted">Belum ada dokumen PKS terlampir.</p>

    <div class="pks-attach-form">
      <label><span>Judul Dokumen</span><input v-model.trim="title" maxlength="500" :placeholder="defaultTitle || 'Contoh: PKS BMKG - PT Pelni 2024'" /></label>
      <label>
        <span>Berkas dari Komputer</span>
        <input :key="fileKey" type="file" :accept="documentFileAccept" multiple @change="pickFiles" />
      </label>
      <label class="span-2">
        <span>atau Tautan Dokumen</span>
        <input v-model.trim="link" type="url" placeholder="https://drive.google.com/... atau https://docs.google.com/..." />
        <small>Google Drive, Google Docs, OneDrive, SharePoint, atau tautan lain. Pastikan izin berbagi sudah dibuka. Lampiran baru dan penghapusan baru tersimpan saat Anda klik Simpan; bila dibatalkan, tidak ada yang berubah.</small>
      </label>
    </div>
    <div class="pks-attach-actions">
      <button class="button ghost" type="button" @click="attach()">
        <component :is="files.length ? Paperclip : Plus" />Lampirkan Dokumen PKS
      </button>
      <span v-if="message" class="success-note">{{ message }}</span>
    </div>
    <p v-if="error" class="alert">{{ error }}</p>
  </div>
</template>
