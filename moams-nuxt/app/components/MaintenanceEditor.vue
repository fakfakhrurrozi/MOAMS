<script setup lang="ts">
import { ArrowRight, Boxes, Copy, Download, History, Image as ImageIcon, Link2, ListChecks, Paperclip, Plus, Replace, Save, Trash2, Upload, X } from 'lucide-vue-next'
import { documentFileAccept, photoFileAccept } from '~~/shared/attachment-links'
import { buildMaintenanceChecklistOptions, checklistSensorIds, parseMaintenanceChecklistSelection, type ChecklistCatalogItem } from '~~/shared/maintenance-templates'

const props = defineProps<{
  assets: any[]
  catalogs: any
  templates?: any[]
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
  maintenanceDate: new Date().toISOString().slice(0, 10),
  maintenanceType: '',
  technician: '',
  durationHours: 4,
  description: '',
  checklist: [] as string[],
  sensorIds: [] as string[],
  technicianNotes: '',
  removePhotoIds: [] as string[],
  documentLinks: [] as string[],
  removeDocumentIds: [] as string[]
})
const documentLinkInput = ref('')
const linkError = ref('')

// Halaman induk mengirim objek kosong / {assetId} sebagai prefill saat menambah
// data baru. Yang menentukan mode edit adalah adanya id rekaman, bukan sekadar
// objek yang truthy.
const isEditing = computed(() => Boolean(props.initialRecord?.id))

const maintenanceTypes = computed(() => props.catalogs?.groups?.MAINTENANCE_TYPE || [])
const technicians = computed(() => props.catalogs?.groups?.TECHNICIAN_TEAM || [])
const selectedAsset = computed(() => props.assets?.find((asset) => asset.id === form.assetId))
const availableSensors = computed(() => selectedAsset.value?.sensorsDetailed || selectedAsset.value?.sensors || [])
const flattenedCatalogs = computed<ChecklistCatalogItem[]>(() => Object.values((props.catalogs?.groups || {}) as Record<string, ChecklistCatalogItem[]>).flat())
const generatedChecklistOptions = computed(() => buildMaintenanceChecklistOptions({
  asset: selectedAsset.value,
  maintenanceType: form.maintenanceType,
  catalogs: flattenedCatalogs.value,
  templates: props.templates || []
}))
const generatedChecklistIds = computed(() => new Set(generatedChecklistOptions.value.map((item) => item.id)))
const legacyChecklistOptions = computed(() => form.checklist
  .filter((value: string) => !generatedChecklistIds.value.has(value))
  .map((value: string) => ({
    id: value,
    section: 'Checklist Tersimpan',
    label: value,
    detail: 'Item lama yang tetap dipertahankan pada riwayat maintenance.',
    scope: 'GENERAL'
  })))
const checklistSections = computed(() => {
  const grouped = [...legacyChecklistOptions.value, ...generatedChecklistOptions.value]
    .reduce<Record<string, any[]>>((acc, item) => {
      (acc[item.section] ||= []).push(item)
      return acc
    }, {})
  return Object.entries(grouped).map(([section, items]) => ({ section, items }))
})
const selectedChecklistSensorIds = computed(() => checklistSensorIds(form.checklist))

// Checklist umum dipadatkan per bagian; aktivitas sensor ditampilkan per baris sensor
// bersama centang "dikerjakan", supaya satu sensor tidak muncul berulang di beberapa daftar.
const generalSections = computed(() => checklistSections.value
  .map(group => ({ section: group.section, items: group.items.filter((item: any) => item.scope !== 'SENSOR') }))
  .filter(group => group.items.length))
const generalIds = computed(() => generalSections.value.flatMap(group => group.items.map((item: any) => item.id)))
const sensorRows = computed<Array<{ sensor: any, activities: any[] }>>(() => availableSensors.value.map((sensor: any) => ({
  sensor,
  activities: generatedChecklistOptions.value.filter((item: any) => item.scope === 'SENSOR' && item.sensorId === sensor.id)
})))
const sensorDikerjakan = (id: string) => form.sensorIds.includes(id)
const aktivitasSensorOf = (value: string) => {
  const parsed = parseMaintenanceChecklistSelection(value)
  return parsed?.scope === 'SENSOR' ? parsed.sensorId : undefined
}

function tandaiSensor(id: string, aktif: boolean) {
  if (aktif) {
    if (!form.sensorIds.includes(id)) form.sensorIds = [...form.sensorIds, id]
    return
  }
  // Sensor yang dilepas tidak dikerjakan, jadi aktivitasnya ikut dilepas.
  form.sensorIds = form.sensorIds.filter((item: string) => item !== id)
  form.checklist = form.checklist.filter((value: string) => aktivitasSensorOf(value) !== id)
}

function centangUmum(aktif: boolean) {
  const umum = new Set(generalIds.value)
  form.checklist = aktif
    ? [...new Set([...form.checklist, ...generalIds.value])]
    : form.checklist.filter((value: string) => !umum.has(value))
}

function pilihSemuaSensor() {
  form.sensorIds = availableSensors.value.map((sensor: any) => sensor.id)
}

/** Centang semua aktivitas untuk sensor yang dikerjakan (atau semua sensor bila belum ada yang dipilih). */
function centangAktivitasSensor() {
  const target = new Set(form.sensorIds.length ? form.sensorIds : availableSensors.value.map((sensor: any) => sensor.id))
  const ids = sensorRows.value.filter(row => target.has(row.sensor.id)).flatMap(row => row.activities.map((item: any) => item.id))
  form.checklist = [...new Set([...form.checklist, ...ids])]
}

function kosongkanSensor() {
  form.sensorIds = []
  form.checklist = form.checklist.filter((value: string) => !aktivitasSensorOf(value))
}

// Sensor yang dikerjakan bisa dicentang manual. Aktivitas checklist ber-scope
// sensor hanya MENAMBAH centang (sebagai bantuan awal) untuk item yang baru
// dipilih, sehingga pilihan manual pengguna tidak pernah ditimpa balik.
let knownChecklistSensorIds: string[] = []
watch(selectedChecklistSensorIds, (ids) => {
  const added = ids.filter(id => !knownChecklistSensorIds.includes(id))
  if (added.length) form.sensorIds = [...new Set([...form.sensorIds, ...added])]
  knownChecklistSensorIds = [...ids]
}, { immediate: true })
// Penggantian sensor. Satu baris = satu perangkat fisik; perangkat yang
// tercatat sebagai beberapa sensor (misalnya anemometer untuk kecepatan dan
// arah angin) ikut diganti lewat daftar "sensor lain pada perangkat yang sama".
interface ReplacementRow {
  key: string
  groupId: string
  sensorId: string
  siblingIds: string[]
  previous: Record<string, string> | null
  manufacturer: string
  model: string
  serialNumber: string
  imei: string
  reason: string
  /** "idBarang|gudang" bila unit baru diambil dari stok gudang, kosong bila bukan. */
  dariGudang: string
}
const replacements = ref<ReplacementRow[]>([])

// ---- Suku cadang dari gudang (stok dihitung dari buku besar di server)
const { data: daftarSukuCadang } = useLazyFetch<any[]>('/api/spare-parts', { server: false, key: 'suku-cadang-editor' })
function labelGudang(value: string) {
  return (props.catalogs?.groups?.WAREHOUSE || []).find((item: any) => item.value === value)?.label || value
}
/** Saat menyunting, barang yang dulu dipakai maintenance ini dihitung kembali sebagai tersedia. */
function stokTersedia(partId: string, gudang: string) {
  const part = (daftarSukuCadang.value || []).find((item: any) => item.id === partId)
  const stok = part?.stock?.find((item: any) => item.warehouse === gudang)?.quantity || 0
  const milikSendiri = (props.initialRecord?.sparePartUsage || [])
    .filter((item: any) => item.sparePartId === partId && item.warehouse === gudang)
    .reduce((total: number, item: any) => total + item.quantity, 0)
  return stok + milikSendiri
}
interface OpsiStok { value: string, label: string, part: any, gudang: string, stok: number }
const opsiStok = computed<OpsiStok[]>(() => {
  const opsi: OpsiStok[] = []
  for (const part of daftarSukuCadang.value || []) {
    if (!part.active) continue
    const gudangSendiri = (props.initialRecord?.sparePartUsage || []).filter((u: any) => u.sparePartId === part.id).map((u: any) => u.warehouse)
    const gudang = [...new Set([...(part.stock || []).map((x: any) => x.warehouse), ...gudangSendiri])] as string[]
    for (const g of gudang) {
      const stok = stokTersedia(part.id, g)
      if (stok <= 0) continue
      opsi.push({ value: `${part.id}|${g}`, label: `${part.code} ${part.name} — ${labelGudang(g)} (stok ${stok} ${part.unitLabel || ''})`.trim(), part, gudang: g, stok })
    }
  }
  return opsi
})
/** Pilihan untuk penggantian sensor: barang yang jenis sensornya cocok di atas. */
function opsiPenggantian(row: ReplacementRow) {
  const jenis = sensorById(row.sensorId)?.sensorType
  const cocok = opsiStok.value.filter(o => jenis && o.part.sensorType === jenis)
  const lain = opsiStok.value.filter(o => !(jenis && o.part.sensorType === jenis))
  return { cocok, lain }
}
function pilihDariGudang(row: ReplacementRow) {
  const opsi = opsiStok.value.find(o => o.value === row.dariGudang)
  if (!opsi) return
  if (opsi.part.manufacturer) row.manufacturer = opsi.part.manufacturer
  if (opsi.part.model) row.model = opsi.part.model
}
interface BarisSukuCadang { key: string, pilihan: string, quantity: number, note: string }
const sukuCadangLain = ref<BarisSukuCadang[]>([])
function tambahSukuCadang() {
  sukuCadangLain.value.push({ key: newRowKey(), pilihan: '', quantity: 1, note: '' })
}
function hapusSukuCadang(baris: BarisSukuCadang) {
  sukuCadangLain.value = sukuCadangLain.value.filter(item => item !== baris)
}
/** Pemakaian per barang+gudang yang melebihi stok (peringatan sebelum simpan; server tetap memeriksa). */
const stokKurang = computed(() => {
  const jumlah = new Map<string, number>()
  for (const row of replacements.value) if (row.dariGudang) jumlah.set(row.dariGudang, (jumlah.get(row.dariGudang) || 0) + 1)
  for (const b of sukuCadangLain.value) if (b.pilihan) jumlah.set(b.pilihan, (jumlah.get(b.pilihan) || 0) + Number(b.quantity || 0))
  return [...jumlah.entries()].flatMap(([kunci, total]) => {
    const [partId, gudang] = kunci.split('|') as [string, string]
    const stok = stokTersedia(partId, gudang)
    const part = (daftarSukuCadang.value || []).find((item: any) => item.id === partId)
    return total > stok ? [`${part?.code || ''} ${part?.name || ''} di ${labelGudang(gudang)}: dipakai ${total}, stok ${stok}`] : []
  })
})
function pemakaianSukuCadang() {
  return [
    ...replacements.value.filter(row => row.dariGudang).map((row) => {
      const [sparePartId, warehouse] = row.dariGudang.split('|')
      return { sparePartId, warehouse, quantity: 1, replacementSensorId: row.sensorId }
    }),
    ...sukuCadangLain.value.filter(b => b.pilihan).map((b) => {
      const [sparePartId, warehouse] = b.pilihan.split('|')
      return { sparePartId, warehouse, quantity: Number(b.quantity || 1), note: b.note }
    })
  ]
}
const manufacturerOptions = computed(() => (props.catalogs?.groups?.MANUFACTURER || []).map((item: any) => item.value))
const allModelOptions = computed(() => props.catalogs?.groups?.MODEL || [])

function sensorById(id: string) {
  return availableSensors.value.find((sensor: any) => sensor.id === id)
}

function identityOf(sensor: any) {
  return {
    manufacturer: sensor?.manufacturer || '',
    model: sensor?.model || '',
    serialNumber: sensor?.serialNumber || '',
    imei: sensor?.imei || ''
  }
}

/** Identitas yang diganti: tersimpan pada maintenance lama, atau sensor saat ini untuk baris baru. */
function replacedIdentity(row: ReplacementRow) {
  return row.previous || identityOf(sensorById(row.sensorId))
}

function siblingCandidates(row: ReplacementRow) {
  const identity = replacedIdentity(row)
  if (!identity.serialNumber) return []
  return availableSensors.value.filter((sensor: any) => sensor.id !== row.sensorId
    && sensor.serialNumber === identity.serialNumber
    && (sensor.model || '') === identity.model)
}

function sensorTakenElsewhere(sensorId: string, row: ReplacementRow) {
  return replacements.value.some(item => item !== row && (item.sensorId === sensorId || item.siblingIds.includes(sensorId)))
}

function modelOptions(row: ReplacementRow) {
  return allModelOptions.value
    .filter((item: any) => !row.manufacturer || item.parentValue === row.manufacturer)
    .map((item: any) => item.value)
}

function newRowKey() {
  return globalThis.crypto?.randomUUID?.() || `ganti-${Date.now()}-${Math.random()}`
}

const sensorDiganti = (id: string) => replacements.value.some(row => row.sensorId === id || row.siblingIds.includes(id))

function addReplacement(sensorId?: string) {
  const sensor = sensorId && !sensorDiganti(sensorId)
    ? sensorById(sensorId)
    : availableSensors.value.find((item: any) => !sensorDiganti(item.id))
  if (!sensor) return
  const row: ReplacementRow = {
    key: newRowKey(), groupId: '', sensorId: sensor.id, siblingIds: [], previous: null,
    manufacturer: sensor.manufacturer || '', model: sensor.model || '', serialNumber: '', imei: '', reason: '', dariGudang: ''
  }
  row.siblingIds = siblingCandidates(row).map((item: any) => item.id)
  replacements.value.push(row)
  // Sensor yang diganti tentu ikut dikerjakan.
  for (const id of [row.sensorId, ...row.siblingIds]) tandaiSensor(id, true)
}

function changeReplacedSensor(row: ReplacementRow) {
  const sensor = sensorById(row.sensorId)
  row.previous = null
  row.manufacturer = sensor?.manufacturer || ''
  row.model = sensor?.model || ''
  row.siblingIds = siblingCandidates(row).map((item: any) => item.id).filter((id: string) => !sensorTakenElsewhere(id, row))
  for (const id of [row.sensorId, ...row.siblingIds]) tandaiSensor(id, true)
}

function removeReplacement(row: ReplacementRow) {
  replacements.value = replacements.value.filter(item => item !== row)
}

function rowsFromRecord(record: any): ReplacementRow[] {
  const groups = new Map<string, any[]>()
  for (const entry of record?.sensorReplacements || []) {
    groups.set(entry.groupId, [...(groups.get(entry.groupId) || []), entry])
  }
  return [...groups.values()].map(entries => ({
    key: newRowKey(),
    groupId: entries[0].groupId,
    sensorId: entries[0].sensorId,
    siblingIds: entries.slice(1).map((entry: any) => entry.sensorId),
    previous: { ...entries[0].previous },
    manufacturer: entries[0].replacement.manufacturer || '',
    model: entries[0].replacement.model || '',
    serialNumber: entries[0].replacement.serialNumber || '',
    imei: entries[0].replacement.imei || '',
    reason: entries[0].reason || '',
    dariGudang: (() => {
      const usage = (record?.sparePartUsage || []).find((item: any) => item.replacementGroupId === entries[0].groupId)
      return usage ? `${usage.sparePartId}|${usage.warehouse}` : ''
    })()
  }))
}

function identityText(identity: { manufacturer?: string, model?: string, serialNumber?: string, imei?: string }) {
  return [
    [identity.manufacturer, identity.model].filter(Boolean).join(' '),
    identity.serialNumber ? `SN ${identity.serialNumber}` : 'SN belum tercatat',
    identity.imei ? `IMEI ${identity.imei}` : ''
  ].filter(Boolean).join(' · ')
}

const photoInputKey = ref(0)
const documentInputKey = ref(0)
const photoFiles = ref<File[]>([])
const documentFiles = ref<File[]>([])
const existingPhotos = ref<any[]>([])
const existingDocuments = ref<any[]>([])

// Tim/teknisi dan durasi yang terakhir dipakai di peramban ini menjadi isian awal form baru.
const KUNCI_TERAKHIR = 'moams-maintenance-terakhir'
function isianTerakhir(): { technician?: string; durationHours?: number } | null {
  try { return JSON.parse(localStorage.getItem(KUNCI_TERAKHIR) || 'null') } catch { return null }
}
function simpanIsianTerakhir() {
  try { localStorage.setItem(KUNCI_TERAKHIR, JSON.stringify({ technician: form.technician, durationHours: form.durationHours })) } catch {}
}

function resetFromRecord() {
  const record = props.initialRecord
  form.assetId = record?.assetId || props.assets?.[0]?.id || ''
  form.maintenanceDate = record?.maintenanceDate || new Date().toISOString().slice(0, 10)
  form.maintenanceType = record?.maintenanceType || maintenanceTypes.value[0]?.value || ''
  const terakhir = !record?.id ? isianTerakhir() : null
  form.technician = record?.technician || (technicians.value.some((item: any) => item.value === terakhir?.technician) ? terakhir!.technician : '') || technicians.value[0]?.value || ''
  form.durationHours = Number(record?.durationHours || terakhir?.durationHours || 4)
  form.description = record?.description || ''
  form.checklist = [...(record?.checklist || [])]
  form.sensorIds = [...new Set([...(record?.sensorIds || []), ...checklistSensorIds(record?.checklist || [])])]
  form.technicianNotes = record?.technicianNotes || ''
  replacements.value = rowsFromRecord(record)
  sukuCadangLain.value = (record?.sparePartUsage || [])
    .filter((item: any) => !item.replacementGroupId)
    .map((item: any) => ({ key: newRowKey(), pilihan: `${item.sparePartId}|${item.warehouse}`, quantity: item.quantity, note: item.note || '' }))
  form.removePhotoIds = []
  form.removeDocumentIds = []
  form.documentLinks = []
  documentLinkInput.value = ''
  linkError.value = ''
  photoFiles.value = []
  documentFiles.value = []
  existingPhotos.value = [...(record?.photos || [])]
  existingDocuments.value = [...(record?.documents || [])]
  photoInputKey.value += 1
  documentInputKey.value += 1
  ambilSnapshot()
}

watch(
  () => [props.initialRecord, props.assets, maintenanceTypes.value.length, technicians.value.length],
  resetFromRecord,
  { immediate: true, deep: true }
)

watch(() => form.assetId, () => {
  const validIds = new Set(availableSensors.value.map((sensor: any) => sensor.id))
  form.sensorIds = form.sensorIds.filter((id: string) => validIds.has(id))
  replacements.value = replacements.value.filter(row => validIds.has(row.sensorId))
})

watch(() => [form.assetId, form.maintenanceType, generatedChecklistOptions.value.length], () => {
  const validIds = new Set(generatedChecklistOptions.value.map((item) => item.id))
  const preservedLegacy = form.checklist.filter((value: string) => !value.startsWith('GEN__') && !value.startsWith('SNS__'))
  form.checklist = [...new Set([
    ...preservedLegacy,
    ...form.checklist.filter((value: string) => validIds.has(value))
  ])]
})

// Maintenance terakhir dengan aset dan jenis yang sama, untuk disalin ke form baru.
const maintenanceTerakhir = ref<any | null>(null)
watch(() => [form.assetId, form.maintenanceType, isEditing.value], async () => {
  maintenanceTerakhir.value = null
  if (isEditing.value || !form.assetId || !form.maintenanceType) return
  try {
    const daftar = await $fetch<any[]>('/api/maintenance', { query: { assetId: form.assetId, type: form.maintenanceType } })
    maintenanceTerakhir.value = daftar?.[0] || null
  } catch {}
}, { immediate: true })

const namaJenis = (value: string) => maintenanceTypes.value.find((item: any) => item.value === value)?.label || value
const namaTeknisi = (value: string) => technicians.value.find((item: any) => item.value === value)?.label || value

async function salinTerakhir() {
  const lama = maintenanceTerakhir.value
  if (!lama) return
  const sudahDiisi = form.description || form.checklist.length || form.sensorIds.length
  if (sudahDiisi && !await confirmDialog({
    title: 'Salin dari maintenance terakhir?',
    message: `Deskripsi, durasi, tim/teknisi, checklist, dan sensor yang dikerjakan akan diganti dengan isian ${lama.displayId || ''} (${lama.maintenanceDate}).`.replace(/\s+/g, ' '),
    details: ['Tanggal, catatan teknisi, penggantian sensor, dan lampiran tidak disalin.'],
    tone: 'warning',
    confirmLabel: 'Salin',
    cancelLabel: 'Batal'
  })) return
  const valid = new Set(generatedChecklistOptions.value.map((item: any) => item.id))
  const sensorValid = new Set(availableSensors.value.map((sensor: any) => sensor.id))
  form.description = lama.description || ''
  form.durationHours = Number(lama.durationHours || form.durationHours)
  if (technicians.value.some((item: any) => item.value === lama.technician)) form.technician = lama.technician
  form.checklist = (lama.checklist || []).filter((value: string) => valid.has(value))
  form.sensorIds = (lama.sensorIds || []).filter((id: string) => sensorValid.has(id))
}

/** Menyusun Deskripsi Pekerjaan dari checklist, sensor, dan penggantian yang dipilih. */
async function susunDeskripsi() {
  const terpilih = new Set(form.checklist)
  const umum = generalSections.value.flatMap(group => group.items).filter((item: any) => terpilih.has(item.id)).map((item: any) => item.label)
  const sensor = sensorRows.value
    .filter(row => sensorDikerjakan(row.sensor.id))
    .map((row) => {
      const aktivitas = row.activities.filter((item: any) => terpilih.has(item.id)).map((item: any) => item.label.toLowerCase())
      return `- ${row.sensor.name}: ${aktivitas.join('; ') || 'diperiksa'}.`
    })
  const ganti = replacements.value.map(row => `- Penggantian ${sensorById(row.sensorId)?.name || 'sensor'}: ${identityText(replacedIdentity(row))} menjadi ${identityText(row)}${row.reason ? ` (${row.reason})` : ''}.`)
  const baris = [
    `${namaJenis(form.maintenanceType)} ${selectedAsset.value?.name || ''}.`.replace(/\s+/g, ' '),
    umum.length ? `Pekerjaan umum: ${umum.join('; ')}.` : '',
    sensor.length ? `Sensor yang dikerjakan:\n${sensor.join('\n')}` : '',
    ganti.length ? ganti.join('\n') : ''
  ].filter(Boolean)
  if (baris.length < 2) return
  if (form.description && !await confirmDialog({
    title: 'Ganti deskripsi pekerjaan?',
    message: 'Deskripsi yang sudah diketik akan diganti dengan susunan dari checklist.',
    tone: 'warning',
    confirmLabel: 'Ganti',
    cancelLabel: 'Batal'
  })) return
  form.description = baris.join('\n')
}

// Satu pemilih berkas untuk semua lampiran: gambar menjadi Foto Maintenance,
// berkas lain menjadi Dokumen Maintenance. Pilihan berikutnya menambah, bukan mengganti.
const attachmentAccept = [...new Set([...photoFileAccept.split(','), ...documentFileAccept.split(',')])].join(',')
const isPhotoFile = (file: File) => file.type.startsWith('image/') || /\.(jpe?g|png|webp|heic)$/i.test(file.name)
const fileKey = (file: File) => `${file.name}-${file.size}-${file.lastModified}`

function pickAttachmentFiles(event: Event) {
  const files = Array.from((event.target as HTMLInputElement).files || [])
  const ada = new Set([...photoFiles.value, ...documentFiles.value].map(fileKey))
  for (const file of files) {
    if (ada.has(fileKey(file))) continue
    if (isPhotoFile(file)) photoFiles.value = [...photoFiles.value, file]
    else documentFiles.value = [...documentFiles.value, file]
  }
  photoInputKey.value += 1
}

function dropPendingFile(file: File) {
  photoFiles.value = photoFiles.value.filter(item => item !== file)
  documentFiles.value = documentFiles.value.filter(item => item !== file)
}

const attachmentCount = computed(() => existingPhotos.value.length + existingDocuments.value.length + form.documentLinks.length + photoFiles.value.length + documentFiles.value.length)

function removeExistingPhoto(photo: any) {
  existingPhotos.value = existingPhotos.value.filter(item => item.id !== photo.id)
  if (!form.removePhotoIds.includes(photo.id)) form.removePhotoIds.push(photo.id)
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
// Isi form saat dibuka disimpan sebagai pembanding, sehingga Batal/pindah
// halaman hanya bertanya bila memang ada perubahan.
const { confirmDialog } = useConfirmDialog()
const snapshotAwal = ref('')
const replacementsAwal = ref<ReplacementRow[]>([])
function keadaanForm() {
  return snapshotForm({
    form: { ...form, removePhotoIds: undefined, removeDocumentIds: undefined },
    replacements: replacements.value.map(({ key, ...row }) => row),
    sukuCadang: sukuCadangLain.value.map(({ key, ...row }) => row),
    photos: existingPhotos.value.map(item => item.id),
    documents: existingDocuments.value.map(item => item.id),
    baru: [...photoFiles.value, ...documentFiles.value],
    tautan: documentLinkInput.value
  })
}
function ambilSnapshot() {
  // Dua tick: watcher aset/jenis maintenance merapikan checklist sesudah reset.
  nextTick(() => nextTick(() => {
    snapshotAwal.value = keadaanForm()
    replacementsAwal.value = replacements.value.map(row => ({ ...row }))
  }))
}
const isDirty = computed(() => Boolean(snapshotAwal.value) && keadaanForm() !== snapshotAwal.value)

const { izinkanKeluar, jagaLagi } = useUnsavedChangesGuard(() => isDirty.value, 'Isian maintenance yang belum disimpan akan hilang.')
watch(() => props.errorMessage, (pesan) => { if (pesan) jagaLagi() })

/** Dipakai halaman sebelum menutup/mengganti form: true bila boleh lanjut. */
async function mintaBuangPerubahan() {
  if (!isDirty.value) return true
  return await confirmDialog({
    title: 'Buang perubahan maintenance?',
    message: 'Isian yang sudah Anda ubah pada form ini belum disimpan dan akan hilang.',
    details: [
      photoFiles.value.length || documentFiles.value.length ? `${photoFiles.value.length + documentFiles.value.length} berkas yang dipilih belum diunggah.` : '',
      form.removePhotoIds.length || form.removeDocumentIds.length ? 'Lampiran yang ditandai hapus tetap tersimpan (tidak jadi dihapus).' : ''
    ].filter(Boolean),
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

/** Dampak penyimpanan yang mengubah data lain atau menghapus berkas. */
function dampakSimpan() {
  const dampak: string[] = []
  const namaSensor = (id: string) => sensorById(id)?.name || 'sensor'
  const awal = new Map(replacementsAwal.value.filter(row => row.groupId).map(row => [row.groupId, row]))
  for (const row of replacements.value) {
    const lama = row.groupId ? awal.get(row.groupId) : undefined
    const sama = lama && ['sensorId', 'manufacturer', 'model', 'serialNumber', 'imei'].every(field => (lama as any)[field] === (row as any)[field]) && lama.siblingIds.join() === row.siblingIds.join()
    if (sama) continue
    const ikut = row.siblingIds.length ? ` (+${row.siblingIds.length} sensor pada perangkat yang sama)` : ''
    dampak.push(`Penggantian ${namaSensor(row.sensorId)}${ikut}: identitas di Detail Alat ${selectedAsset.value?.name || 'aset'} diganti menjadi ${identityText(row)} dan masuk Log Penggantian Sensor.`)
  }
  const sisa = new Set(replacements.value.map(row => row.groupId).filter(Boolean))
  for (const lama of awal.values()) {
    if (!sisa.has(lama.groupId)) dampak.push(`Catatan penggantian ${namaSensor(lama.sensorId)} dihapus dari maintenance ini.`)
  }
  const pakai = pemakaianSukuCadang()
  const kunciPakai = (list: any[]) => list.map(u => `${u.sparePartId}|${u.warehouse}|${u.quantity}`).sort().join()
  if (kunciPakai(pakai) !== kunciPakai(props.initialRecord?.sparePartUsage || [])) {
    const rincian = pakai.map((u) => {
      const part = (daftarSukuCadang.value || []).find((item: any) => item.id === u.sparePartId)
      return `${part?.code || ''} ×${u.quantity} dari ${labelGudang(u.warehouse || '')}`
    })
    dampak.push(rincian.length
      ? `Stok suku cadang dikurangi dan dicatat di log Suku Cadang: ${rincian.join(', ')}.`
      : 'Pemakaian suku cadang maintenance ini dibatalkan; stoknya dikembalikan ke gudang.')
  }
  if (form.removePhotoIds.length) dampak.push(`${form.removePhotoIds.length} foto yang sudah tersimpan akan dihapus permanen.`)
  if (form.removeDocumentIds.length) dampak.push(`${form.removeDocumentIds.length} dokumen yang sudah tersimpan akan dihapus (berkas di Google Drive dipindah ke sampah).`)
  if (isEditing.value && props.initialRecord?.assetId && props.initialRecord.assetId !== form.assetId) {
    const lama = props.assets?.find(asset => asset.id === props.initialRecord.assetId)
    dampak.push(`Maintenance dipindah dari ${lama?.name || 'aset lama'} ke ${selectedAsset.value?.name || 'aset baru'}.`)
  }
  return dampak
}

defineExpose({ mintaBuangPerubahan, isDirty })

/** Isi dialog Simpan: ringkasan data baru, atau isian yang berubah beserta dampaknya. */
function ringkasanSimpan() {
  const dampak = dampakSimpan()
  const lampiranBaru = photoFiles.value.length + documentFiles.value.length + form.documentLinks.length
  const nama = (list: any[], value: string) => list.find((item: any) => item.value === value)?.label || value || '-'
  if (!isEditing.value) {
    return {
      title: 'Simpan maintenance baru?',
      message: `${nama(maintenanceTypes.value, form.maintenanceType)} untuk ${selectedAsset.value?.code || ''} ${selectedAsset.value?.name || ''} pada ${form.maintenanceDate}.`.replace(/\s+/g, ' '),
      details: [
        `Tim/Teknisi: ${nama(technicians.value, form.technician)} · Durasi ${form.durationHours} jam`,
        `${form.checklist.length} aktivitas checklist, ${form.sensorIds.length} sensor dikerjakan`,
        lampiranBaru ? `Lampiran: ${photoFiles.value.length} foto, ${documentFiles.value.length} dokumen, ${form.documentLinks.length} tautan` : 'Tanpa lampiran',
        ...dampak
      ],
      tone: (dampak.length ? 'warning' : 'primary') as 'warning' | 'primary',
      confirmLabel: 'Ya, simpan',
      cancelLabel: 'Periksa lagi'
    }
  }
  const awal = snapshotAwal.value ? JSON.parse(snapshotAwal.value).form : null
  const isian = isianBerubah(awal, form, LABEL_MAINTENANCE)
  return {
    title: 'Simpan perubahan maintenance?',
    message: isian.length || dampak.length || lampiranBaru ? `Perubahan pada ${props.initialRecord?.displayId || 'maintenance ini'}:` : 'Tidak ada isian yang berubah. Simpan tetap dilanjutkan?',
    details: [
      isian.length ? `Isian yang diubah: ${kalimatIsian(isian)}.` : '',
      lampiranBaru ? `Lampiran baru: ${photoFiles.value.length} foto, ${documentFiles.value.length} dokumen, ${form.documentLinks.length} tautan.` : '',
      ...dampak
    ].filter(Boolean),
    tone: (dampak.length ? 'warning' : 'primary') as 'warning' | 'primary',
    confirmLabel: 'Ya, simpan',
    cancelLabel: 'Periksa lagi'
  }
}

/** Pengecekan di peramban sebelum mengunggah lampiran, supaya pengguna tidak menunggu unggahan
 * berkas besar hanya untuk ditolak server karena isian wajib belum lengkap. */
const galatLokal = ref('')
watch(() => form.checklist.length, (n) => { if (n) galatLokal.value = '' })
async function submit() {
  galatLokal.value = ''
  if (!form.checklist.length) {
    galatLokal.value = 'Pilih minimal satu checklist pekerjaan sebelum menyimpan.'
    return
  }
  if (!ambilTautanTertunda()) return
  if (!await confirmDialog(ringkasanSimpan())) return
  izinkanKeluar()
  simpanIsianTerakhir()
  const payload = {
    assetId: form.assetId,
    maintenanceDate: form.maintenanceDate,
    maintenanceType: form.maintenanceType,
    technician: form.technician,
    durationHours: form.durationHours,
    description: form.description,
    checklist: form.checklist,
    // Pakai pilihan pada daftar sensor apa adanya supaya centang/lepas manual
    // pengguna tidak ditimpa oleh sensor hasil deteksi checklist.
    sensorIds: [...new Set(form.sensorIds)],
    sensorReplacements: replacements.value.map(row => ({
      groupId: row.groupId || undefined,
      sensorIds: [row.sensorId, ...row.siblingIds],
      manufacturer: row.manufacturer,
      model: row.model,
      serialNumber: row.serialNumber,
      imei: row.imei,
      reason: row.reason
    })),
    sparePartUsage: pemakaianSukuCadang(),
    technicianNotes: form.technicianNotes,
    removePhotoIds: form.removePhotoIds,
    documentLinks: form.documentLinks,
    removeDocumentIds: form.removeDocumentIds
  }
  const body = new FormData()
  body.set('payload', JSON.stringify(payload))
  for (const file of photoFiles.value) body.append('photos', file)
  for (const file of documentFiles.value) body.append('documents', file)
  emit('submit', body)
}
</script>

<template>
  <form class="form-panel maintenance-editor" @submit.prevent="submit">
    <div class="panel-heading">
      <h2>{{ isEditing ? 'Edit Maintenance' : 'Tambah Maintenance' }}</h2>
      <button class="icon-button" type="button" title="Tutup" @click="batal"><X /></button>
    </div>

    <div v-if="maintenanceTerakhir" class="mnt-salin">
      <History />
      <span>
        {{ namaJenis(maintenanceTerakhir.maintenanceType) }} terakhir untuk aset ini: <strong>{{ maintenanceTerakhir.maintenanceDate }}</strong>
        oleh {{ namaTeknisi(maintenanceTerakhir.technician) }}, {{ (maintenanceTerakhir.checklist || []).length }} aktivitas, {{ (maintenanceTerakhir.sensorIds || []).length }} sensor.
      </span>
      <button class="button ghost compact" type="button" @click="salinTerakhir"><Copy />Salin isiannya</button>
    </div>

    <div class="form-grid">
      <label><span>Aset</span><select v-model="form.assetId" required><option v-for="asset in assets" :key="asset.id" :value="asset.id">{{ asset.code }} - {{ asset.name }}</option></select></label>
      <label><span>Tanggal</span><input v-model="form.maintenanceDate" type="date" required /></label>
      <label><span>Jenis Maintenance</span><select v-model="form.maintenanceType" required><option v-for="item in maintenanceTypes" :key="item.id" :value="item.value">{{ item.label }}</option></select></label>
      <label><span>Tim/Teknisi</span><select v-model="form.technician" required><option v-for="item in technicians" :key="item.id" :value="item.value">{{ item.label }}</option></select></label>
      <label><span>Lokasi</span><input :value="selectedAsset ? `${selectedAsset.siteName || selectedAsset.name}, ${selectedAsset.regency}` : '-'" readonly /></label>
      <label><span>Durasi</span><div class="input-with-unit"><input v-model.number="form.durationHours" type="number" min="0.5" step="0.5" required /><span>jam</span></div></label>
      <div class="span-2 mnt-deskripsi">
        <div class="mnt-label-baris">
          <label for="mnt-deskripsi">Deskripsi Pekerjaan</label>
          <button class="link-button" type="button" title="Susun deskripsi dari checklist, sensor, dan penggantian yang dipilih" @click="susunDeskripsi"><ListChecks />Susun dari checklist</button>
        </div>
        <textarea id="mnt-deskripsi" v-model.trim="form.description" rows="4" required placeholder="Pekerjaan yang dilakukan di lokasi, atau klik Susun dari checklist setelah mencentang aktivitas" />
      </div>
      <label class="span-2 maintenance-notes">
        <span>Catatan Teknisi <small>(opsional)</small></span>
        <textarea v-model.trim="form.technicianNotes" rows="3" placeholder="Temuan, kendala, atau rekomendasi tindak lanjut. Tidak perlu mengulang deskripsi pekerjaan." />
      </label>
    </div>

    <div class="field-group">
      <div class="mnt-kepala">
        <span class="field-label">Checklist Umum <small>{{ form.checklist.filter((v: string) => generalIds.includes(v)).length }}/{{ generalIds.length }}</small></span>
        <div v-if="generalIds.length" class="mnt-aksi">
          <button class="link-button" type="button" @click="centangUmum(true)">Centang semua</button>
          <button class="link-button" type="button" @click="centangUmum(false)">Kosongkan</button>
        </div>
      </div>
      <div v-if="generalSections.length" class="mnt-umum">
        <section v-for="group in generalSections" :key="group.section">
          <h4>{{ group.section }}</h4>
          <label v-for="item in group.items" :key="item.id" class="mnt-cek" :title="item.detail || ''">
            <input v-model="form.checklist" type="checkbox" :value="item.id" />
            <span>{{ item.label }}</span>
          </label>
        </section>
      </div>
      <p v-else class="muted">Pilih aset dan jenis maintenance untuk memunculkan checklist.</p>
    </div>

    <div class="field-group">
      <div class="mnt-kepala">
        <span class="field-label">Sensor dan Aktivitas Sensor <small>{{ form.sensorIds.length }}/{{ availableSensors.length }} sensor dikerjakan</small></span>
        <div v-if="availableSensors.length" class="mnt-aksi">
          <button class="link-button" type="button" @click="pilihSemuaSensor">Semua sensor</button>
          <button class="link-button" type="button" title="Centang semua aktivitas untuk sensor yang dikerjakan (atau semua sensor bila belum ada yang dipilih)" @click="centangAktivitasSensor">Semua aktivitas</button>
          <button class="link-button" type="button" @click="kosongkanSensor">Kosongkan</button>
        </div>
      </div>
      <p v-if="availableSensors.length" class="muted">
        Satu baris per sensor terpasang. Mencentang aktivitas otomatis menandai sensornya dikerjakan; melepas centang sensor ikut melepas
        aktivitasnya. Tombol Ganti mencatat penggantian unit sensor tersebut di bagian Penggantian Sensor.
      </p>
      <div v-if="availableSensors.length" class="table-wrap mnt-sensor-wrap">
        <table class="mnt-sensor-table">
          <thead><tr><th class="mnt-kolom-cek">Dikerjakan</th><th>Sensor</th><th>Aktivitas</th><th class="mnt-kolom-aksi" /></tr></thead>
          <tbody>
            <tr v-for="row in sensorRows" :key="row.sensor.id" :class="{ aktif: sensorDikerjakan(row.sensor.id) }">
              <td class="mnt-kolom-cek">
                <input type="checkbox" :checked="sensorDikerjakan(row.sensor.id)" :aria-label="`${row.sensor.name} dikerjakan`" @change="tandaiSensor(row.sensor.id, ($event.target as HTMLInputElement).checked)" />
              </td>
              <td>
                <strong>{{ row.sensor.name }}</strong>
                <small>{{ row.sensor.sensorTypeLabel || row.sensor.sensorType || 'Sensor' }} · {{ row.sensor.measuredQuantityLabel || row.sensor.measuredQuantity || '-' }}</small>
              </td>
              <td>
                <div v-if="row.activities.length" class="mnt-chips">
                  <label v-for="item in row.activities" :key="item.id" class="mnt-chip" :class="{ on: form.checklist.includes(item.id) }" :title="item.section">
                    <input v-model="form.checklist" type="checkbox" :value="item.id" />{{ item.label }}
                  </label>
                </div>
                <span v-else class="muted">Tidak ada aktivitas khusus</span>
              </td>
              <td class="mnt-kolom-aksi">
                <span v-if="sensorDiganti(row.sensor.id)" class="status-pill monitoring-ok">Diganti</span>
                <button v-else class="button ghost compact" type="button" title="Catat penggantian unit sensor ini" @click="addReplacement(row.sensor.id)"><Replace />Ganti</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="muted">
        Aset ini belum memiliki sensor terpasang. Tambahkan lebih dulu di Assets &rarr; Edit Aset &rarr; Detail Alat.
      </p>
    </div>

    <div class="field-group replacement-section">
      <div class="panel-heading compact-heading">
        <h3>Penggantian Sensor</h3>
        <button class="button ghost" type="button" :disabled="!availableSensors.length || replacements.length >= availableSensors.length" @click="addReplacement()"><Replace />Catat Penggantian</button>
      </div>
      <p class="muted">
        Isi bila ada sensor atau perangkat yang diganti dengan unit baru. Setelah disimpan, serial number di
        Detail Alat ikut diperbarui dan penggantiannya masuk Log Penggantian Sensor pada profil aset.
      </p>
      <article v-for="(row, index) in replacements" :key="row.key" class="replacement-row">
        <header>
          <strong>Penggantian {{ index + 1 }}</strong>
          <button class="icon-button danger-action" type="button" title="Hapus penggantian" @click="removeReplacement(row)"><Trash2 /></button>
        </header>
        <div class="form-grid">
          <label class="span-2">
            <span>Sensor/Perangkat yang Diganti</span>
            <select v-model="row.sensorId" required @change="changeReplacedSensor(row)">
              <option v-for="sensor in availableSensors" :key="sensor.id" :value="sensor.id" :disabled="sensorTakenElsewhere(sensor.id, row)">
                {{ sensor.name }} · {{ sensor.measuredQuantityLabel || sensor.sensorTypeLabel }}
              </option>
            </select>
          </label>
        </div>
        <div class="replacement-identity">
          <div><span>Unit lama</span><strong>{{ identityText(replacedIdentity(row)) }}</strong></div>
          <ArrowRight />
          <div><span>Unit baru</span><strong>{{ identityText(row) }}</strong></div>
        </div>
        <div v-if="siblingCandidates(row).length" class="replacement-siblings">
          <span class="field-label">Sensor lain pada perangkat yang sama (serial number sama)</span>
          <label v-for="sensor in siblingCandidates(row)" :key="sensor.id" class="choice-item">
            <input v-model="row.siblingIds" type="checkbox" :value="sensor.id" :disabled="sensorTakenElsewhere(sensor.id, row)" />
            <span><strong>{{ sensor.name }}</strong><small>Ikut diganti</small></span>
          </label>
        </div>
        <div class="form-grid">
          <label class="span-2">
            <span>Unit Baru Diambil dari</span>
            <select v-model="row.dariGudang" @change="pilihDariGudang(row)">
              <option value="">Bukan dari stok gudang</option>
              <optgroup v-if="opsiPenggantian(row).cocok.length" label="Cocok dengan jenis sensor ini">
                <option v-for="o in opsiPenggantian(row).cocok" :key="o.value" :value="o.value">{{ o.label }}</option>
              </optgroup>
              <optgroup v-if="opsiPenggantian(row).lain.length" label="Suku cadang lain">
                <option v-for="o in opsiPenggantian(row).lain" :key="o.value" :value="o.value">{{ o.label }}</option>
              </optgroup>
            </select>
            <small v-if="row.dariGudang">Stok gudang berkurang 1 dan tercatat di log Suku Cadang saat maintenance disimpan.</small>
          </label>
          <label>
            <span>Pabrikan Unit Baru</span>
            <input v-model.trim="row.manufacturer" :list="`pabrikan-${row.key}`" maxlength="500" />
            <datalist :id="`pabrikan-${row.key}`"><option v-for="option in manufacturerOptions" :key="option" :value="option" /></datalist>
          </label>
          <label>
            <span>Model Unit Baru</span>
            <input v-model.trim="row.model" :list="`model-${row.key}`" maxlength="500" />
            <datalist :id="`model-${row.key}`"><option v-for="option in modelOptions(row)" :key="option" :value="option" /></datalist>
          </label>
          <label><span>Serial Number Unit Baru</span><input v-model.trim="row.serialNumber" maxlength="500" placeholder="Wajib bila model tidak diisi" /></label>
          <label><span>IMEI Unit Baru</span><input v-model.trim="row.imei" maxlength="40" placeholder="Hanya untuk modem GSM/Iridium" /></label>
          <label class="span-2"><span>Alasan Penggantian</span><input v-model.trim="row.reason" maxlength="1000" placeholder="Contoh: sensor rusak tersambar petir" /></label>
        </div>
      </article>
      <p v-if="!availableSensors.length" class="muted">Aset ini belum memiliki sensor terpasang.</p>
    </div>

    <div class="field-group spare-usage-section">
      <div class="panel-heading compact-heading">
        <h3>Suku Cadang Lain yang Dipakai</h3>
        <button class="button ghost" type="button" :disabled="!opsiStok.length" @click="tambahSukuCadang"><Boxes />Tambah Suku Cadang</button>
      </div>
      <p class="muted">
        Barang dari gudang yang dipakai selain unit pengganti sensor, misalnya baterai, kabel, atau sekring. Stoknya
        berkurang dan tercatat di log Suku Cadang saat maintenance disimpan; menghapus maintenance mengembalikan stoknya.
        <template v-if="!opsiStok.length">Belum ada stok suku cadang di gudang (lihat Aloptama → Suku Cadang).</template>
      </p>
      <div v-for="baris in sukuCadangLain" :key="baris.key" class="spare-usage-row">
        <label>
          <span>Barang dan Gudang</span>
          <select v-model="baris.pilihan" required>
            <option value="" disabled>Pilih suku cadang</option>
            <option v-for="o in opsiStok" :key="o.value" :value="o.value">{{ o.label }}</option>
          </select>
        </label>
        <label class="spare-usage-qty"><span>Jumlah</span><input v-model.number="baris.quantity" type="number" min="1" step="1" required /></label>
        <label><span>Keterangan</span><input v-model.trim="baris.note" maxlength="500" placeholder="Opsional" /></label>
        <button class="icon-button danger-action" type="button" title="Hapus baris" @click="hapusSukuCadang(baris)"><Trash2 /></button>
      </div>
      <p v-for="pesan in stokKurang" :key="pesan" class="alert">Stok tidak cukup — {{ pesan }}</p>
    </div>

    <div class="field-group attachment-block">
      <div class="panel-heading compact-heading">
        <h3>Lampiran Maintenance</h3>
        <strong>{{ attachmentCount }}</strong>
      </div>
      <p class="muted">
        Foto (JPG, PNG, WEBP, HEIC) otomatis masuk Foto Maintenance, berkas lain (PDF, Word, Excel, dll.) masuk Dokumen Maintenance.
        Lampiran hanya tampil di halaman maintenance.
      </p>
      <div class="attachment-block-inputs">
        <label>
          <span>Unggah Foto atau Dokumen</span>
          <input :key="photoInputKey" type="file" :accept="attachmentAccept" multiple @change="pickAttachmentFiles" />
          <small>Bisa memilih beberapa berkas sekaligus, dan menambah lagi sesudahnya.</small>
        </label>
        <div class="attachment-link-field">
          <span class="field-label">Atau Tautan Google Docs/Drive</span>
          <div class="attachment-link-row">
            <input v-model.trim="documentLinkInput" type="url" placeholder="https://docs.google.com/document/d/..." @keydown.enter.prevent="addDocumentLink" />
            <button class="button ghost" type="button" @click="addDocumentLink"><Plus />Tambah</button>
          </div>
          <small>Pastikan izin berbagi sudah dibuka. Tautan yang masih di kolom ini ikut tersimpan saat Simpan.</small>
          <p v-if="linkError" class="alert">{{ linkError }}</p>
        </div>
      </div>
      <ul v-if="attachmentCount" class="attachment-list">
        <li v-for="photo in existingPhotos" :key="photo.id">
          <img :src="photo.fileUrl" :alt="photo.title" />
          <div><strong>{{ photo.title || photo.originalFileName }}</strong><small>Foto tersimpan</small></div>
          <span class="attachment-type">Foto</span>
          <a class="icon-button" :href="photo.fileUrl" target="_blank" rel="noreferrer" title="Buka foto"><Download /></a>
          <button class="icon-button danger-action" type="button" title="Hapus foto" @click="removeExistingPhoto(photo)"><Trash2 /></button>
        </li>
        <li v-for="document in existingDocuments" :key="document.id">
          <Paperclip />
          <div>
            <strong>{{ document.title }}</strong>
            <small>{{ document.originalFileName || document.externalUrl || 'Berkas tersimpan' }}</small>
            <DriveBadge :state="document.driveState" :error="document.driveError" />
          </div>
          <span class="attachment-type">{{ document.externalUrl ? 'Tautan' : 'Dokumen' }}</span>
          <a class="icon-button" :href="document.fileUrl" target="_blank" rel="noreferrer" title="Buka dokumen"><Download /></a>
          <button class="icon-button danger-action" type="button" title="Hapus dokumen" @click="removeExistingDocument(document)"><Trash2 /></button>
        </li>
        <li v-for="link in form.documentLinks" :key="link" class="pending">
          <Link2 />
          <div><a :href="link" target="_blank" rel="noreferrer noopener">{{ link }}</a><small>Tautan baru, tersimpan saat Simpan</small></div>
          <span class="attachment-type">Tautan</span>
          <button class="icon-button danger-action" type="button" title="Hapus tautan" @click="removeDocumentLink(link)"><Trash2 /></button>
        </li>
        <li v-for="file in [...photoFiles, ...documentFiles]" :key="fileKey(file)" class="pending">
          <ImageIcon v-if="isPhotoFile(file)" />
          <Upload v-else />
          <div><strong>{{ file.name }}</strong><small>Siap diunggah saat Simpan</small></div>
          <span class="attachment-type">{{ isPhotoFile(file) ? 'Foto' : 'Dokumen' }}</span>
          <button class="icon-button danger-action" type="button" title="Batalkan unggah" @click="dropPendingFile(file)"><X /></button>
        </li>
      </ul>
    </div>

    <p v-if="galatLokal || errorMessage" class="alert" role="alert">{{ galatLokal || errorMessage }}</p>
    <div class="form-actions">
      <ProgressBar v-if="busy" class="progres-form" kecil :nilai="persenSimpan(progres)"
        :label="progres != null && progres >= 100 ? 'Menyimpan di server…' : 'Mengunggah berkas…'" />
      <button class="button primary" type="submit" :disabled="busy"><span v-if="busy" class="putar" aria-hidden="true" /><Save v-else />{{ busy ? 'Menyimpan...' : isEditing ? 'Simpan Perubahan' : 'Simpan Maintenance' }}</button>
      <button class="button ghost" type="button" @click="batal"><X />Batal</button>
    </div>
  </form>
</template>

<style scoped>
.mnt-salin { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin-bottom: 14px; padding: 10px 12px; border: 1px solid var(--th-line, #cfe3fb); border-radius: 8px; background: var(--th-tint-info, #f2f8ff); font-size: 13.5px; }
.mnt-salin > svg { width: 18px; height: 18px; color: var(--primary); flex: none; }
.mnt-salin > span { flex: 1 1 320px; }
.mnt-deskripsi { display: grid; gap: 6px; }
.mnt-label-baris { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.mnt-label-baris label { font-size: 13px; font-weight: 800; color: var(--muted); }
.mnt-label-baris .link-button { display: inline-flex; align-items: center; gap: 4px; font-size: 13px; }
.mnt-label-baris .link-button svg { width: 15px; height: 15px; }
.mnt-kepala { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 12px; }
.mnt-kepala .field-label small { margin-left: 6px; font-weight: 600; color: var(--muted); }
.mnt-aksi { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: 13px; }
.mnt-umum { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 10px 18px; margin-top: 8px; padding: 12px 14px; border: 1px solid var(--line); border-radius: 8px; background: var(--th-surface-2, #fbfdff); }
.mnt-umum section { display: grid; gap: 4px; align-content: start; }
.mnt-umum h4 { margin: 0 0 2px; font-size: 12px; text-transform: uppercase; letter-spacing: .03em; color: var(--muted); }
.mnt-cek { display: flex; align-items: flex-start; gap: 8px; padding: 3px 0; font-size: 13.5px; line-height: 1.35; cursor: pointer; }
.mnt-cek input { margin-top: 2px; flex: none; }
.mnt-sensor-wrap { margin-top: 8px; border: 1px solid var(--line); border-radius: 8px; }
.mnt-sensor-table { min-width: 720px; }
.mnt-sensor-table th, .mnt-sensor-table td { padding: 8px 10px; vertical-align: top; font-size: 13px; }
.mnt-sensor-table td small { display: block; color: var(--muted); font-size: 12px; }
.mnt-sensor-table tr.aktif td { background: var(--th-surface-2, #f5fbff); }
.mnt-kolom-cek { width: 86px; text-align: center !important; }
.mnt-kolom-cek input { width: 17px; height: 17px; }
.mnt-kolom-aksi { width: 96px; text-align: right !important; white-space: nowrap; }
.mnt-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.mnt-chip { display: inline-flex; align-items: center; gap: 6px; padding: 4px 9px; border: 1px solid var(--line); border-radius: 999px; background: var(--th-surface, #fff); font-size: 12.5px; line-height: 1.3; cursor: pointer; }
.mnt-chip input { margin: 0; }
.mnt-chip.on { border-color: var(--th-tint-info-line, #93c5fd); background: var(--th-tint-info, #e0efff); color: var(--th-info-text, #0b4a8b); }
/* Gaya global label (grid) dan input (lebar penuh, tinggi 42px) tidak berlaku untuk centang ringkas. */
.mnt-umum .mnt-cek, .mnt-chips .mnt-chip { display: flex; grid-template-columns: none; font-weight: 500; }
.mnt-cek input[type="checkbox"], .mnt-chip input[type="checkbox"], .mnt-kolom-cek input[type="checkbox"] {
  width: 16px; height: 16px; min-height: 0; padding: 0; margin: 2px 0 0; flex: 0 0 16px; border: 0; box-shadow: none; accent-color: var(--primary);
}
.mnt-chip input[type="checkbox"] { margin-top: 0; }
.button.compact { display: inline-flex; align-items: center; gap: 4px; min-height: 30px; padding: 4px 10px; font-size: 12.5px; }
.button.compact svg { width: 14px; height: 14px; }
.spare-usage-row { display: grid; grid-template-columns: minmax(0, 2fr) 90px minmax(0, 1.4fr) auto; gap: 10px; align-items: end; margin-top: 10px; }
@media (max-width: 720px) { .spare-usage-row { grid-template-columns: minmax(0, 1fr) 90px; } .spare-usage-row > label:first-child { grid-column: 1 / -1; } }
</style>
