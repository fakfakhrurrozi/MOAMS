<script setup lang="ts">
import { Download, ExternalLink, Link2, Paperclip, Plus, Save, Trash2, Upload, X } from 'lucide-vue-next'
import { documentFileAccept } from '~~/shared/attachment-links'

const props = defineProps<{
  assets: any[]
  catalogs: any
  initialRecord?: any | null
  busy?: boolean
  /** Kemajuan unggah berkas 0–100 (null = belum diketahui). */
  progres?: number | null
  errorMessage?: string
}>()

const emit = defineEmits<{
  cancel: []
  submit: [payload: FormData]
}>()

const form = reactive<Record<string, any>>({
  assetId: '',
  calibrationDate: new Date().toISOString().slice(0, 10),
  calibrationType: '',
  calibrationMethod: '',
  vendor: '',
  certificateNumber: '',
  expiryDate: new Date(new Date().setFullYear(new Date().getFullYear() + 1)).toISOString().slice(0, 10),
  result: '',
  calibratedParameters: [] as string[],
  sensorIds: [] as string[],
  calibratedSensorTypes: [] as string[],
  notes: '',
  documentLinks: [] as string[],
  removeDocumentIds: [] as string[]
})
const documentLinkInput = ref('')
const linkError = ref('')

// Halaman induk mengirim objek kosong / {assetId} sebagai prefill saat menambah
// data baru. Yang menentukan mode edit adalah adanya id rekaman, bukan sekadar
// objek yang truthy.
const isEditing = computed(() => Boolean(props.initialRecord?.id))

const calibrationTypes = computed(() => props.catalogs?.groups?.CALIBRATION_TYPE || [])
const calibrationVendors = computed(() => props.catalogs?.groups?.CALIBRATION_VENDOR || [])
const calibrationMethods = computed(() => props.catalogs?.groups?.CALIBRATION_METHOD || [])
const calibrationResults = computed(() => props.catalogs?.groups?.CALIBRATION_RESULT || [])
const selectedAsset = computed(() => props.assets?.find((asset) => asset.id === form.assetId))
// Satu daftar sensor saja, mengikuti sensor yang terpasang pada aset terpilih
// (sumbernya sama dengan "daftar sensor terpasang" di Detail Alat).
// Perangkat pendukung (DCP, modem, catu daya) tidak dikalibrasi, kecuali
// sudah tercatat pada kalibrasi lama yang sedang diedit.
const availableSensors = computed(() => (selectedAsset.value?.sensorsDetailed || selectedAsset.value?.sensors || [])
  .filter((sensor: any) => sensor.measuredQuantity || props.initialRecord?.sensorIds?.includes(sensor.id)))
const documentInputKey = ref(0)
const documentFiles = ref<File[]>([])
const existingDocuments = ref<any[]>([])

function resetFromRecord() {
  const record = props.initialRecord
  form.assetId = record?.assetId || props.assets?.[0]?.id || ''
  form.calibrationDate = record?.calibrationDate || new Date().toISOString().slice(0, 10)
  form.calibrationType = record?.calibrationType || calibrationTypes.value[0]?.value || ''
  form.calibrationMethod = record?.calibrationMethod || calibrationMethods.value[0]?.value || ''
  form.vendor = record?.vendor || calibrationVendors.value[0]?.value || ''
  form.certificateNumber = record?.certificateNumber || ''
  form.expiryDate = record?.expiryDate || new Date(new Date().setFullYear(new Date().getFullYear() + 1)).toISOString().slice(0, 10)
  form.result = record?.result || calibrationResults.value[0]?.value || ''
  form.sensorIds = [...(record?.sensorIds || [])]
  form.calibratedSensorTypes = [...(record?.calibratedSensorTypes || [])]
  form.calibratedParameters = [...(record?.calibratedParameters || [])]
  form.notes = record?.notes || ''
  form.removeDocumentIds = []
  form.documentLinks = []
  documentLinkInput.value = ''
  existingDocuments.value = [...(record?.documents || [])]
  documentFiles.value = []
  documentInputKey.value += 1
  ambilSnapshot()
}

watch(
  () => [props.initialRecord, props.assets, calibrationTypes.value.length, calibrationVendors.value.length, calibrationMethods.value.length, calibrationResults.value.length],
  resetFromRecord,
  { immediate: true, deep: true }
)

watch(() => form.assetId, () => {
  const validIds = new Set(availableSensors.value.map((sensor: any) => sensor.id))
  form.sensorIds = form.sensorIds.filter((id: string) => validIds.has(id))
  form.calibratedParameters = [...new Set(availableSensors.value.filter((sensor: any) => form.sensorIds.includes(sensor.id)).map((sensor: any) => sensor.measuredQuantity))]
})

watch(() => form.sensorIds, (ids: string[]) => {
  form.calibratedParameters = [...new Set(availableSensors.value.filter((sensor: any) => ids.includes(sensor.id)).map((sensor: any) => sensor.measuredQuantity))]
}, { deep: true })

function pickDocumentFiles(event: Event) {
  documentFiles.value = Array.from((event.target as HTMLInputElement).files || [])
}

function addDocumentLink() {
  const value = documentLinkInput.value.trim()
  if (!value) return
  if (!/^https?:\/\//i.test(value)) {
    linkError.value = 'Tautan harus diawali http:// atau https://'
    return
  }
  if (!form.documentLinks.includes(value)) form.documentLinks.push(value)
  documentLinkInput.value = ''
  linkError.value = ''
}

function removeDocumentLink(link: string) {
  form.documentLinks = form.documentLinks.filter((item: string) => item !== link)
}

function removeExistingDocument(document: any) {
  existingDocuments.value = existingDocuments.value.filter(item => item.id !== document.id)
  if (!form.removeDocumentIds.includes(document.id)) form.removeDocumentIds.push(document.id)
}

// Tautan yang sudah ditempel tetapi belum diklik "Tambah" ikut tersimpan saat
// Simpan, supaya tidak hilang diam-diam. Tautan yang formatnya salah menghentikan
// penyimpanan dengan pesan, bukan dibuang.
function ambilTautanTertunda() {
  if (!documentLinkInput.value.trim()) return true
  addDocumentLink()
  return !documentLinkInput.value.trim()
}

// ---------------------------------------------------------------- konfirmasi
const { confirmDialog } = useConfirmDialog()
const snapshotAwal = ref('')
function keadaanForm() {
  return snapshotForm({
    form: { ...form, removeDocumentIds: undefined },
    documents: existingDocuments.value.map(item => item.id),
    baru: documentFiles.value,
    tautan: documentLinkInput.value
  })
}
function ambilSnapshot() {
  nextTick(() => nextTick(() => { snapshotAwal.value = keadaanForm() }))
}
const isDirty = computed(() => Boolean(snapshotAwal.value) && keadaanForm() !== snapshotAwal.value)
const { izinkanKeluar, jagaLagi } = useUnsavedChangesGuard(() => isDirty.value, 'Isian kalibrasi yang belum disimpan akan hilang.')
watch(() => props.errorMessage, (pesan) => { if (pesan) jagaLagi() })

async function mintaBuangPerubahan() {
  if (!isDirty.value) return true
  return await confirmDialog({
    title: 'Buang perubahan kalibrasi?',
    message: 'Isian yang sudah Anda ubah pada form ini belum disimpan dan akan hilang.',
    details: documentFiles.value.length ? [`${documentFiles.value.length} berkas yang dipilih belum diunggah.`] : [],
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

defineExpose({ mintaBuangPerubahan, isDirty })

async function submit() {
  if (!ambilTautanTertunda()) return
  const dampak: string[] = []
  if (form.removeDocumentIds.length) dampak.push(`${form.removeDocumentIds.length} dokumen kalibrasi yang sudah tersimpan akan dihapus (berkas di Google Drive dipindah ke sampah).`)
  if (isEditing.value && props.initialRecord?.assetId && props.initialRecord.assetId !== form.assetId) {
    const lama = props.assets?.find(asset => asset.id === props.initialRecord.assetId)
    dampak.push(`Kalibrasi dipindah dari ${lama?.name || 'aset lama'} ke ${selectedAsset.value?.name || 'aset baru'}; tanggal kalibrasi terakhir kedua aset ikut berubah.`)
  }
  const lampiranBaru = documentFiles.value.length + form.documentLinks.length
  const nama = (list: any[], value: string) => list.find((item: any) => item.value === value)?.label || value || '-'
  const awal = snapshotAwal.value ? JSON.parse(snapshotAwal.value).form : null
  const isian = isEditing.value ? isianBerubah(awal, form, LABEL_KALIBRASI) : []
  const opsi = isEditing.value
    ? {
        title: 'Simpan perubahan kalibrasi?',
        message: isian.length || dampak.length || lampiranBaru ? 'Perubahan pada data kalibrasi ini:' : 'Tidak ada isian yang berubah. Simpan tetap dilanjutkan?',
        details: [
          isian.length ? `Isian yang diubah: ${kalimatIsian(isian)}.` : '',
          lampiranBaru ? `Lampiran baru: ${documentFiles.value.length} dokumen, ${form.documentLinks.length} tautan.` : '',
          ...dampak
        ].filter(Boolean)
      }
    : {
        title: 'Simpan kalibrasi baru?',
        message: `Kalibrasi ${selectedAsset.value?.code || ''} ${selectedAsset.value?.name || ''} tanggal ${form.calibrationDate}.`.replace(/\s+/g, ' '),
        details: [
          `Hasil: ${nama(calibrationResults.value, form.result)} · Berlaku sampai ${form.expiryDate}`,
          `Nomor sertifikat: ${form.certificateNumber || '-'} · ${form.sensorIds.length} sensor dikalibrasi`,
          'Tanggal kalibrasi terakhir sensor di Detail Alat ikut diperbarui.',
          lampiranBaru ? `Lampiran: ${documentFiles.value.length} dokumen, ${form.documentLinks.length} tautan` : 'Tanpa lampiran'
        ]
      }
  if (!await confirmDialog({
    ...opsi,
    tone: dampak.length ? 'warning' : 'primary',
    confirmLabel: 'Ya, simpan',
    cancelLabel: 'Periksa lagi'
  })) return
  izinkanKeluar()
  const payload = {
    assetId: form.assetId,
    calibrationDate: form.calibrationDate,
    calibrationType: form.calibrationType,
    calibrationMethod: form.calibrationMethod,
    vendor: form.vendor,
    certificateNumber: form.certificateNumber,
    expiryDate: form.expiryDate,
    result: form.result,
    calibratedParameters: form.calibratedParameters,
    sensorIds: form.sensorIds,
    calibratedSensorTypes: form.calibratedSensorTypes,
    notes: form.notes,
    documentLinks: form.documentLinks,
    removeDocumentIds: form.removeDocumentIds
  }
  const body = new FormData()
  body.set('payload', JSON.stringify(payload))
  for (const file of documentFiles.value) body.append('documents', file)
  emit('submit', body)
}
</script>

<template>
  <form class="form-panel maintenance-editor" @submit.prevent="submit">
    <div class="panel-heading">
      <h2>{{ isEditing ? 'Edit Kalibrasi' : 'Tambah Kalibrasi' }}</h2>
      <button class="icon-button" type="button" title="Tutup" @click="batal"><X /></button>
    </div>

    <div class="form-grid">
      <label><span>Aset</span><select v-model="form.assetId" required><option v-for="asset in assets" :key="asset.id" :value="asset.id">{{ asset.code }} - {{ asset.name }}</option></select></label>
      <label><span>Tanggal Kalibrasi</span><input v-model="form.calibrationDate" type="date" required /></label>
      <label><span>Jenis Kalibrasi</span><select v-model="form.calibrationType" required><option v-for="item in calibrationTypes" :key="item.id" :value="item.value">{{ item.label }}</option></select></label>
      <label><span>Metode Kalibrasi</span><select v-model="form.calibrationMethod" required><option v-for="item in calibrationMethods" :key="item.id" :value="item.value">{{ item.label }}</option></select></label>
      <label><span>Vendor/Laboratorium</span><select v-model="form.vendor" required><option v-for="item in calibrationVendors" :key="item.id" :value="item.value">{{ item.label }}</option></select></label>
      <label><span>Nomor Sertifikat</span><input v-model.trim="form.certificateNumber" required /></label>
      <label><span>Masa Berlaku</span><input v-model="form.expiryDate" type="date" required /></label>
      <label><span>Hasil</span><select v-model="form.result" required><option v-for="item in calibrationResults" :key="item.id" :value="item.value">{{ item.label }}</option></select></label>
    </div>

    <div class="field-group">
      <span class="field-label">Sensor yang Dikalibrasi</span>
      <div class="choice-grid compact-choices">
        <label v-for="sensor in availableSensors" :key="sensor.id" class="choice-item">
          <input v-model="form.sensorIds" type="checkbox" :value="sensor.id" />
          <span>
            <strong>{{ sensor.name }}</strong>
            <small>{{ sensor.sensorTypeLabel || sensor.sensorType }} | {{ sensor.measuredQuantityLabel || sensor.measuredQuantity }}{{ sensor.unit && sensor.unit !== '-' ? ` (${sensor.unit})` : '' }}</small>
          </span>
        </label>
      </div>
      <p v-if="!availableSensors.length" class="muted">
        Aset ini belum memiliki sensor terpasang. Tambahkan lebih dulu di Assets &rarr; Edit Aset &rarr; Detail Alat.
      </p>
      <p v-else class="muted">
        Daftar mengikuti sensor terpasang pada aset. Untuk menambah atau mengurangi pilihan, ubah daftar sensor di Assets &rarr; Edit Aset &rarr; Detail Alat.
      </p>
    </div>

    <div class="form-grid">
      <label class="span-2">
        <span>Upload Dokumen Kalibrasi</span>
        <input :key="documentInputKey" type="file" :accept="documentFileAccept" multiple @change="pickDocumentFiles" />
        <small>Dokumen kalibrasi akan tersimpan pada data kalibrasi ini.</small>
      </label>
      <div class="span-2 attachment-link-field">
        <span class="field-label">Tautan Dokumen (Google Docs/Drive)</span>
        <div class="attachment-link-row">
          <input v-model.trim="documentLinkInput" type="url" placeholder="https://docs.google.com/document/d/..." @keydown.enter.prevent="addDocumentLink" />
          <button class="button ghost" type="button" @click="addDocumentLink"><Plus />Tambah</button>
        </div>
        <small>Alternatif bila dokumen berada di Google Drive. Pastikan izin berbagi sudah dibuka. Tautan yang masih di kolom ini ikut tersimpan saat Anda klik Simpan.</small>
        <p v-if="linkError" class="alert">{{ linkError }}</p>
        <ul v-if="form.documentLinks.length" class="attachment-link-list">
          <li v-for="link in form.documentLinks" :key="link">
            <Link2 /><a :href="link" target="_blank" rel="noreferrer noopener">{{ link }}</a>
            <button class="icon-button danger-action" type="button" title="Hapus tautan" @click="removeDocumentLink(link)"><Trash2 /></button>
          </li>
        </ul>
      </div>
      <label class="span-2 maintenance-notes"><span>Catatan</span><textarea v-model.trim="form.notes" rows="4" /></label>
    </div>

    <div v-if="existingDocuments.length || documentFiles.length" class="field-group">
      <div class="panel-heading compact-heading"><h3>Dokumen Kalibrasi</h3><strong>{{ existingDocuments.length + documentFiles.length }}</strong></div>
      <div class="document-gallery">
        <article v-for="document in existingDocuments" :key="document.id" class="document-tile managed-document-tile">
          <Paperclip />
          <span>{{ document.categoryLabel }}</span>
          <strong>{{ document.title }}</strong>
          <small>{{ document.originalFileName || 'Lampiran kalibrasi' }}</small>
          <DriveBadge :state="document.driveState" :error="document.driveError" />
          <div class="document-actions">
            <a class="icon-button" :href="document.fileUrl" target="_blank" title="Buka dokumen"><Download /></a>
            <button class="icon-button danger-action" type="button" title="Hapus dokumen" @click="removeExistingDocument(document)"><Trash2 /></button>
          </div>
        </article>
        <article v-for="file in documentFiles" :key="`${file.name}-${file.lastModified}`" class="document-tile managed-document-tile pending-upload-tile">
          <Upload />
          <span>Dokumen baru</span>
          <strong>{{ file.name }}</strong>
          <small>Siap diunggah</small>
        </article>
      </div>
    </div>

    <p v-if="errorMessage" class="alert">{{ errorMessage }}</p>
    <div class="form-actions">
      <ProgressBar v-if="busy" class="progres-form" kecil :nilai="persenSimpan(progres)"
        :label="progres != null && progres >= 100 ? 'Menyimpan di server…' : 'Mengunggah berkas…'" />
      <button class="button primary" type="submit" :disabled="busy"><span v-if="busy" class="putar" aria-hidden="true" /><Save v-else />{{ busy ? 'Menyimpan...' : isEditing ? 'Simpan Perubahan' : 'Simpan Kalibrasi' }}</button>
      <button class="button ghost" type="button" @click="batal"><X />Batal</button>
    </div>
  </form>
</template>
