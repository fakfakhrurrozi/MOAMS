<script setup lang="ts">
import { BookCopy, CheckCircle2, Plus, Trash2, X } from 'lucide-vue-next'
import { applySensorTemplate, sensorTemplateKey, TEMPLATE_SENSOR_FIELDS } from '~~/shared/sensor-template'
import {
  APPLICATION_AREAS, CLIMATE_ZONES, DATA_LEVELS, DATA_POLICIES, INTERNATIONAL_EXCHANGE, OPERATING_STATUS,
  REFERENCE_TIMES, REPRESENTATIVENESS, SAMPLING_STRATEGIES, STATION_TYPES, SURFACE_COVER, SURFACE_COVER_SCHEME,
  SURFACE_ROUGHNESS, WMO_REGION, WMO_TERRITORY
} from '~~/shared/wigos-metadata'

const props = withDefaults(defineProps<{ form: Record<string, any>; isNew?: boolean; activeSection?: string; assetId?: string }>(), {
  activeSection: 'overview'
})
const { catalogOptions } = useSystemCatalogs()
const categoryOptions = computed(() => catalogOptions('ASSET_CATEGORY'))
const assetTypeOptions = computed(() => catalogOptions('ASSET_TYPE', props.form.category))
const manufacturers = computed(() => catalogOptions('MANUFACTURER'))
const selectedManufacturer = computed(() => manufacturers.value.find(item => item.value === props.form.vendor))
const modelOptions = computed(() => catalogOptions('MODEL', props.form.vendor))
const provinceOptions = computed(() => catalogOptions('PROVINCE'))
const regencyOptions = computed(() => catalogOptions('REGENCY', props.form.province))
const statusOptions = computed(() => catalogOptions('ASSET_STATUS'))
const conditionOptions = computed(() => catalogOptions('ASSET_CONDITION'))
const criticalityOptions = computed(() => catalogOptions('ASSET_CRITICALITY'))
const ownershipUnitOptions = computed(() => catalogOptions('OWNERSHIP_UNIT'))
const environmentOptions = computed(() => catalogOptions('OPERATING_ENVIRONMENT'))
const measuredQuantityOptions = computed(() => catalogOptions('MEASURED_QUANTITY'))
const sensorTypeOptions = computed(() => catalogOptions('SENSOR_TYPE'))
const sensorStatusOptions = computed(() => catalogOptions('SENSOR_STATUS'))
const networkTypeOptions = computed(() => catalogOptions('NETWORK_TYPE'))
const qualityFlagOptions = computed(() => catalogOptions('DATA_QUALITY_FLAG'))
const powerSourceOptions = computed(() => catalogOptions('POWER_SOURCE'))
const telemetryProviderOptions = computed(() => catalogOptions('TELEMETRY_PROVIDER'))
const ipRatingOptions = computed(() => catalogOptions('IP_RATING'))
const communicationOptions = computed(() => catalogOptions('COMMUNICATION_METHOD'))
const fundingSuggestions = ['Rupiah Murni (RM)', 'Pinjaman Luar Negeri (PLN)', 'Surat Berharga Syariah Negara (SBSN)', 'Hibah', 'PNBP']
const operatingStatus = computed(() => OPERATING_STATUS[props.form.status]?.label || '-')

// Komponen lampiran PKS; halaman Tambah Aset memanggil uploadQueued setelah
// aset tersimpan karena aset baru belum punya id.
const pksDocuments = ref<{
  commit: (assetId: string) => Promise<string[]>
  attachPending: () => string
  pendingSummary: () => { tambah: string[]; hapus: string[]; adaIsian: boolean }
} | null>(null)
defineExpose({
  // Lampiran/penghapusan PKS dikirim setelah aset tersimpan (Tambah dan Edit Aset).
  uploadQueuedPks: (assetId: string) => pksDocuments.value?.commit(assetId) ?? Promise.resolve([]),
  // Lampiran PKS yang belum diklik "Lampirkan" ikut ditampung saat Simpan; kosong berarti tidak ada galat.
  attachPendingPks: async () => pksDocuments.value?.attachPending() ?? '',
  pksPending: () => pksDocuments.value?.pendingSummary() ?? { tambah: [], hapus: [], adaIsian: false }
})

function addContact() {
  props.form.contacts.push({ name: '', role: '', phone: '', email: '', organization: '' })
}

const { confirmDialog } = useConfirmDialog()

async function removeContact(index: number) {
  const contact = props.form.contacts[index]
  const terisi = Object.values(contact || {}).some(value => String(value || '').trim())
  if (terisi && !await confirmDialog({
    title: `Hapus kontak ${contact.name || index + 1}?`,
    message: 'Kontak dihapus dari aset ini setelah perubahan disimpan.',
    tone: 'danger',
    confirmLabel: 'Hapus kontak'
  })) return
  props.form.contacts.splice(index, 1)
}

function formatMonitoringAudit() {
  if (!props.form.issueFollowUpUpdatedAt) return ''
  const date = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(props.form.issueFollowUpUpdatedAt))
  return `${props.form.issueFollowUpBy || 'Pengguna'} - ${date}`
}

watch([() => props.form.category, assetTypeOptions], ([category, options], [previous]) => {
  if (!options.some((item) => item.value === props.form.assetType)) props.form.assetType = options[0]?.value || ''
}, { immediate: true })

watch([() => props.form.vendor, modelOptions, selectedManufacturer], ([vendor]) => {
  const manufacturer = selectedManufacturer.value
  props.form.manufacturerCountry = manufacturer?.metadata?.country || ''
  props.form.manufacturerWebsite = manufacturer?.metadata?.website || ''
  if (!modelOptions.value.some(item => item.value === props.form.model)) props.form.model = modelOptions.value[0]?.value || ''
}, { immediate: true })

watch([() => props.form.province, regencyOptions], ([province]) => {
  const regencies = regencyOptions.value
  if (!regencies.some(item => item.value === props.form.regency)) props.form.regency = regencies[0]?.value || ''
}, { immediate: true })

watchEffect(() => {
  if (!Array.isArray(props.form.measuredQuantities)) props.form.measuredQuantities = []
  if (!Array.isArray(props.form.sensors)) props.form.sensors = []
  if (!Array.isArray(props.form.communicationMethods)) props.form.communicationMethods = []
  if (!Array.isArray(props.form.contacts)) props.form.contacts = []
  if (!Array.isArray(props.form.applicationAreas)) props.form.applicationAreas = []
  const ensure = (field: string, options: Array<{ value: string }>) => {
    const pertama = options[0]
    if (pertama && !options.some(item => item.value === props.form[field])) props.form[field] = pertama.value
  }
  ensure('category', categoryOptions.value)
  ensure('status', statusOptions.value)
  ensure('condition', conditionOptions.value)
  ensure('criticality', criticalityOptions.value)
  ensure('ownershipUnit', ownershipUnitOptions.value)
  ensure('networkType', networkTypeOptions.value)
  ensure('operatingEnvironment', environmentOptions.value)
  ensure('province', provinceOptions.value)
  ensure('powerSource', powerSourceOptions.value)
  ensure('telemetryProvider', telemetryProviderOptions.value)
  ensure('ipRating', ipRatingOptions.value)
  const communicationValues = new Set(communicationOptions.value.map(item => item.value))
  if (communicationValues.size) props.form.communicationMethods = props.form.communicationMethods.filter((value: string) => communicationValues.has(value))
})

// Nilai tersimpan yang tidak ada di master data (misalnya model hasil impor
// metadata atau penggantian sensor) tetap ditampilkan, bukan dikosongkan.
function withStoredValue(options: Array<{ value: string; label: string }>, value?: string) {
  if (!value || options.some(item => item.value === value)) return options
  return [...options, { value, label: `${value} (di luar master data)` }]
}

function sensorManufacturers(sensor: any) {
  return withStoredValue(manufacturers.value, sensor.manufacturer)
}

function sensorModels(sensor: any) {
  return withStoredValue(catalogOptions('MODEL', sensor.manufacturer), sensor.model)
}

function quantityUnit(value: string) {
  return measuredQuantityOptions.value.find(item => item.value === value)?.metadata?.unit || '-'
}

const pilihDefault = (options: Array<{ value: string }>, nilai: string) =>
  options.some(item => item.value === nilai) ? nilai : (options[0]?.value || nilai)

function addSensor(dariTombol = false) {
  props.form.sensors.push({
    id: globalThis.crypto?.randomUUID?.() || `sensor-${Date.now()}`,
    name: '', sensorType: sensorTypeOptions.value[0]?.value || '', manufacturer: '',
    model: '', serialNumber: '', imei: '',
    measuredQuantity: measuredQuantityOptions.value[0]?.value || '', measurementRange: '',
    accuracy: '', resolution: '', installationPoint: '', operatingPrinciple: '', performanceCharacteristics: '',
    sitingExposure: '', shielding: '', heightAboveGroundCm: undefined, observationProgramme: '', observationTimes: '',
    // Sensor baru: Operasional dan Belum Dievaluasi, bukan pilihan pertama daftar (dulu "Bermasalah"/"Baik").
    observer: '', averagingMethod: '', dataProcessingMethod: '', dataQualityFlag: pilihDefault(qualityFlagOptions.value, 'NOT_EVALUATED'),
    measurementUncertainty: '', status: pilihDefault(sensorStatusOptions.value, 'OPERATIONAL'), description: ''
  })
  const sensor = props.form.sensors[props.form.sensors.length - 1]
  if (dariTombol) tandaiSensor(sensor, `Sensor ${props.form.sensors.length} (kosong) ditambahkan. Isi datanya, lalu klik Simpan Perubahan.`)
  return sensor
}

// Sensor yang baru ditambah/diisi disorot dan digulir ke layar, dengan pesan
// di atas daftar sensor, agar jelas sensor mana yang bertambah.
const sensorDisorot = ref<{ id: string; pesan: string } | null>(null)
let timerSorot: ReturnType<typeof setTimeout> | undefined
function tandaiSensor(sensor: any, pesan: string) {
  sensorDisorot.value = { id: sensor.id, pesan }
  clearTimeout(timerSorot)
  timerSorot = setTimeout(() => { sensorDisorot.value = null }, 15000)
  lihatSensor(sensor.id)
}
function lihatSensor(id: string) {
  nextTick(() => {
    const el = document.querySelector(`[data-sensor-id="${id}"]`) as HTMLElement | null
    if (!el) return
    el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    el.querySelector<HTMLInputElement>('input, select, textarea')?.focus({ preventScroll: true })
  })
}

// ---------------------------------------------------------------- Katalog Sensor
// Isian katalog DISALIN ke sensor aset (bukan dirujuk). Kolom kondisi lapangan
// (titik pemasangan, ketinggian, serial number, IMEI, status, dll.) tetap manual.
const { data: sensorTemplates, refresh: muatUlangKatalog } = useFetch<any[]>('/api/sensor-templates', { key: 'sensor-templates', server: false, default: () => [] })

// Katalog bisa diubah di tab lain (Panel Admin) selama formulir aset terbuka.
// Daftar dimuat ulang saat tab ini aktif kembali, dan isian katalog selalu
// diambil ulang tepat sebelum disalin, supaya yang tersalin adalah versi terbaru.
function saatTabAktif() {
  if (document.visibilityState === 'visible') muatUlangKatalog()
}
onMounted(() => {
  window.addEventListener('focus', saatTabAktif)
  document.addEventListener('visibilitychange', saatTabAktif)
})
onBeforeUnmount(() => {
  window.removeEventListener('focus', saatTabAktif)
  document.removeEventListener('visibilitychange', saatTabAktif)
})
async function katalogTerbaru(id: string) {
  try {
    await muatUlangKatalog()
  } catch {
    // Gagal memuat ulang: tetap pakai daftar yang sudah ada.
  }
  return (sensorTemplates.value || []).find(item => item.id === id)
}
const templateBaru = ref('')
const templateGroups = computed(() => {
  const groups = new Map<string, any[]>()
  for (const item of sensorTemplates.value || []) {
    const label = item.manufacturerLabel || item.manufacturer || 'Pabrikan belum diketahui'
    if (!groups.has(label)) groups.set(label, [])
    groups.get(label)!.push(item)
  }
  return [...groups].sort((a, b) => a[0].localeCompare(b[0], 'id'))
})
const templateLabel = (item: any) => `${item.name}${item.model ? ` — ${item.model}` : ''}`
const katalogTerpakai = ref<Record<string, string>>({})

/** Katalog yang pabrikan, model, dan besarannya sama dengan sensor ini (saran utama). */
function katalogSesuai(sensor: any) {
  const key = sensorTemplateKey(sensor)
  return (sensorTemplates.value || []).find(item => sensorTemplateKey(item) === key)
}

// Memilih katalog di dropdown belum menambah sensor: tampil dulu kartu
// konfirmasi berisi apa yang akan terisi, baru ditambah setelah diklik.
const SPESIFIKASI_KATALOG = TEMPLATE_SENSOR_FIELDS.filter(field => !['name', 'sensorType', 'measuredQuantity', 'manufacturer', 'model'].includes(field))
const templateDipilih = computed(() => (sensorTemplates.value || []).find(item => item.id === templateBaru.value))
const spesifikasiTerisi = (template: any) => SPESIFIKASI_KATALOG.filter(field => String(template?.[field] || '').trim()).length
const sensorSejenis = computed(() => {
  if (!templateDipilih.value) return []
  const key = sensorTemplateKey(templateDipilih.value)
  return props.form.sensors.map((sensor: any, index: number) => ({ sensor, index })).filter(({ sensor }: any) => sensorTemplateKey(sensor) === key)
})

function batalTambahKatalog() {
  templateBaru.value = ''
}

async function tambahDariKatalog() {
  const id = templateDipilih.value?.id
  templateBaru.value = ''
  if (!id) return
  const template = await katalogTerbaru(id)
  if (!template) return
  const sensor = addSensor()
  applySensorTemplate(sensor, template, { termasukIdentitas: true })
  katalogTerpakai.value = { ...katalogTerpakai.value, [sensor.id]: template.name }
  tandaiSensor(sensor, `Sensor ${props.form.sensors.length} · ${sensor.name} ditambahkan dari katalog (${spesifikasiTerisi(template)} isian spesifikasi terisi). Lengkapi isian bertanda MANUAL, lalu klik Simpan Perubahan.`)
}

async function isiDariKatalog(sensor: any, templateId: string) {
  if (!templateId) return
  const template = await katalogTerbaru(templateId)
  if (!template) return
  const adaIsi = TEMPLATE_SENSOR_FIELDS.some(field => !['name', 'sensorType', 'measuredQuantity', 'manufacturer', 'model'].includes(field) && String(sensor[field] || '').trim())
  const namaBerubah = Boolean(String(sensor.name || '').trim()) && sensor.name !== template.name
  if ((adaIsi || namaBerubah) && !await confirmDialog({
    title: `Isi "${sensor.name || 'sensor ini'}" dari katalog?`,
    message: `Nama dan spesifikasi sensor akan disamakan dengan katalog "${template.name}".`,
    details: [
      namaBerubah ? `Nama/Label Sensor berubah dari "${sensor.name}" menjadi "${template.name}".` : '',
      'Isian bertanda MANUAL (status, serial number, IMEI, titik pemasangan, ketinggian, flag kualitas, observer, penjelasan) tetap.',
      'Perubahan baru tersimpan setelah Simpan diklik.'
    ].filter(Boolean),
    tone: 'warning',
    confirmLabel: 'Isi dari katalog'
  })) return
  // Nama/label ikut katalog supaya seragam antaraset (revisi pengguna, Nov 2026).
  applySensorTemplate(sensor, template, { termasukIdentitas: true })
  katalogTerpakai.value = { ...katalogTerpakai.value, [sensor.id]: template.name }
  const nomor = props.form.sensors.indexOf(sensor) + 1
  tandaiSensor(sensor, `Sensor ${nomor} · ${sensor.name} diisi dari katalog "${template.name}". Klik Simpan Perubahan untuk menyimpan.`)
}

async function removeSensor(index: number) {
  const sensor = props.form.sensors[index]
  if (!await confirmDialog({
    title: `Hapus Sensor ${index + 1}${sensor?.name ? ` · ${sensor.name}` : ''}?`,
    message: 'Sensor dihapus dari Detail Alat aset ini setelah perubahan disimpan.',
    details: ['Riwayat maintenance dan kalibrasi yang mencatat sensor ini tetap ada.'],
    tone: 'danger',
    confirmLabel: 'Hapus sensor'
  })) return
  props.form.sensors.splice(index, 1)
  if (sensorDisorot.value?.id === sensor?.id) sensorDisorot.value = null
}

function updateSensorModel(sensor: any) {
  const models = sensorModels(sensor)
  if (!models.some(item => item.value === sensor.model)) sensor.model = models[0]?.value || ''
}
</script>

<template>
  <div class="asset-form-sections">
    <fieldset v-show="activeSection === 'overview'" class="form-section">
      <legend>Identitas dan klasifikasi</legend>
      <div class="form-grid">
        <label>
          <span>Kode Aset</span>
          <input v-model.trim="form.code" maxlength="60" :placeholder="isNew ? 'Kosongkan agar dibuat otomatis' : ''" />
          <small>Kode inventaris Direktorat Meteorologi Maritim, misalnya MAWS-001, AWSM-001 (AWS Maritim), MMS1_VAWS_26.</small>
        </label>
        <label>
          <span>Nomor Inventaris</span>
          <input v-model.trim="form.inventoryNumber" maxlength="60" placeholder="-" />
          <small>Nomor dari pihak lain, misalnya ID AWS Center 3000000001 atau kode site radar. Bila tidak ada, isi IMEI; bila tidak ada juga, isi -.</small>
        </label>
        <label>
          <span>WIGOS ID</span>
          <input v-model.trim="form.wigosId" maxlength="40" placeholder="Contoh: 0-22000-0-5301766" />
          <small>WIGOS Station Identifier (WMO-No. 1192, elemen 3-06). Kosongkan bila belum terdaftar.</small>
        </label>
        <label><span>Nama Aset</span><input v-model.trim="form.name" required /></label>
        <label>
          <span>Serial Number</span>
          <input v-model.trim="form.serialNumber" required placeholder="-" />
          <small>Serial number alat utama sesuai label pabrikan. Isi - bila belum diketahui.</small>
        </label>
        <label>
          <span>Kategori</span>
          <FilterSelect v-model="form.category" :options="categoryOptions" :empty-label="null" required />
        </label>
        <label>
          <span>Jenis Alat</span>
          <FilterSelect v-model="form.assetType" :options="assetTypeOptions" :empty-label="null" required />
        </label>
        <label>
          <span>Pabrikan</span>
          <FilterSelect v-model="form.vendor" :options="manufacturers" :empty-label="null" required />
        </label>
        <label>
          <span>Model</span>
          <FilterSelect v-model="form.model" :options="modelOptions" :empty-label="null" required />
        </label>
        <label><span>Negara Asal</span><input :value="form.manufacturerCountry" readonly /></label>
        <label>
          <span>Website Pabrikan</span>
          <input :value="form.manufacturerWebsite" readonly />
          <small><LinkedText :text="form.manufacturerWebsite" /></small>
        </label>
        <label class="span-2"><span>Deskripsi Alat</span><textarea v-model.trim="form.description" rows="4" /></label>
      </div>
    </fieldset>

    <fieldset v-show="activeSection === 'overview'" class="form-section">
      <legend>Status dan kepemilikan</legend>
      <div class="form-grid">
        <label><span>Status Operasional</span><select v-model="form.status"><option v-for="option in statusOptions" :key="option.value" :value="option.value">{{ option.label }}</option></select></label>
        <label><span>Kondisi Fisik</span><select v-model="form.condition"><option v-for="option in conditionOptions" :key="option.value" :value="option.value">{{ option.label }}</option></select></label>
        <label><span>Tingkat Kekritisan</span><select v-model="form.criticality"><option v-for="option in criticalityOptions" :key="option.value" :value="option.value">{{ option.label }}</option></select></label>
        <label><span>Unit Pemilik</span><select v-model="form.ownershipUnit"><option v-for="option in ownershipUnitOptions" :key="option.value" :value="option.value">{{ option.label }}</option></select></label>
        <label><span>Tahun Pengadaan</span><input v-model.number="form.procurementYear" type="number" min="1980" :max="new Date().getFullYear() + 1" /></label>
        <label><span>Tanggal Instalasi</span><input v-model="form.installationDate" type="date" /></label>
        <label>
          <span>Sumber Dana</span>
          <input v-model.trim="form.fundingSource" list="sumber-dana" maxlength="500" placeholder="Contoh: Rupiah Murni (RM)" />
          <datalist id="sumber-dana"><option v-for="option in fundingSuggestions" :key="option" :value="option" /></datalist>
        </label>
      </div>
    </fieldset>

    <fieldset v-show="activeSection === 'overview'" class="form-section">
      <legend>Informasi jaringan observasi</legend>
      <div class="form-grid">
        <label><span>Otoritas Pengelola</span><input v-model.trim="form.networkOperatingAuthority" maxlength="500" placeholder="Contoh: BMKG - Direktorat Meteorologi Maritim" /></label>
        <label><span>Jenis Jaringan</span><select v-model="form.networkType"><option v-for="option in networkTypeOptions" :key="option.value" :value="option.value">{{ option.label }}</option></select></label>
        <label class="span-2"><span>Tujuan Jaringan</span><textarea v-model.trim="form.networkPurpose" rows="3" maxlength="10000" placeholder="Tujuan operasional dan jenis layanan observasi" /></label>
      </div>
    </fieldset>

    <fieldset v-show="activeSection === 'overview'" class="form-section">
      <legend>Lokasi operasi</legend>
      <div class="form-grid">
        <label><span>Lingkungan Operasi</span><select v-model="form.operatingEnvironment"><option v-for="option in environmentOptions" :key="option.value" :value="option.value">{{ option.label }}</option></select></label>
        <label><span>Nama Stasiun/Site</span><input v-model.trim="form.siteName" required /></label>
        <label><span>Provinsi</span><FilterSelect v-model="form.province" :options="provinceOptions" :empty-label="null" required /></label>
        <label><span>Kabupaten/Kota</span><FilterSelect v-model="form.regency" :options="regencyOptions" :empty-label="null" required /></label>
        <label><span>Kecamatan</span><input v-model.trim="form.district" maxlength="500" /></label>
        <label><span>Kelurahan/Desa</span><input v-model.trim="form.village" maxlength="500" /></label>
        <label><span>Latitude</span><input v-model.number="form.latitude" type="number" min="-90" max="90" step="0.000001" required /></label>
        <label><span>Longitude</span><input v-model.number="form.longitude" type="number" min="-180" max="180" step="0.000001" required /></label>
        <label><span>Elevasi dari MSL</span><div class="input-with-unit"><input v-model.number="form.elevationMeters" type="number" step="0.1" /><span>m</span></div></label>
        <label class="span-2"><span>Informasi Administratif Stasiun</span><textarea v-model.trim="form.stationAdministrativeInfo" rows="3" maxlength="10000" placeholder="Kode stasiun, status lahan, izin, atau informasi administratif lainnya" /></label>
        <label class="span-2"><span>Lingkungan Sekitar</span><textarea v-model.trim="form.surroundingsDescription" rows="3" maxlength="10000" placeholder="Deskripsi lingkungan jauh dan sekitar stasiun" /></label>
        <label class="span-2"><span>Halangan/Obstacle</span><textarea v-model.trim="form.obstaclesDescription" rows="3" maxlength="10000" placeholder="Bangunan, vegetasi, topografi, atau penghalang lain" /></label>
        <label class="span-2"><span>Layout Instrumen</span><textarea v-model.trim="form.instrumentLayout" rows="3" maxlength="10000" placeholder="Susunan, orientasi, dan jarak antar-instrumen" /></label>
        <label class="span-2"><span>Instalasi Kabel</span><textarea v-model.trim="form.cablingDescription" rows="3" maxlength="10000" placeholder="Jalur kabel, konektor, grounding, dan proteksi" /></label>
        <label class="span-2"><span>Deskripsi Klimatologis</span><textarea v-model.trim="form.climatologicalDescription" rows="3" maxlength="10000" placeholder="Kondisi iklim dominan di lokasi" /></label>
      </div>
    </fieldset>

    <fieldset v-show="activeSection === 'overview'" class="form-section">
      <legend>Lahan penempatan</legend>
      <div class="form-grid">
        <label><span>Status Lahan</span><input v-model.trim="form.landOwnershipStatus" maxlength="500" placeholder="Contoh: Milik BMKG, Pinjam Pakai, Sewa, Hibah" /></label>
        <label><span>Luas Lahan</span><div class="input-with-unit"><input v-model.number="form.landAreaSqm" type="number" min="0" step="0.01" /><span>m&sup2;</span></div></label>
        <label><span>Pemilik/Pengelola Lahan</span><input v-model.trim="form.landOwnerName" maxlength="500" placeholder="Nama instansi atau perorangan pemilik lahan" /></label>
        <label><span>Nomor Sertifikat/Bukti Lahan</span><input v-model.trim="form.landCertificateNumber" maxlength="500" /></label>
        <label class="span-2"><span>Alamat Lahan</span><textarea v-model.trim="form.landAddress" rows="2" maxlength="10000" placeholder="Alamat lengkap lokasi penempatan aloptama" /></label>
        <label class="span-2"><span>Catatan Lahan</span><textarea v-model.trim="form.landNotes" rows="3" maxlength="10000" placeholder="Batas lahan, akses masuk, kondisi, atau catatan lain" /></label>
      </div>
    </fieldset>

    <fieldset v-show="activeSection === 'overview'" class="form-section">
      <legend>Perjanjian Kerja Sama (PKS)</legend>
      <div class="form-grid">
        <label><span>Nomor PKS</span><input v-model.trim="form.pksNumber" maxlength="500" /></label>
        <label><span>Pihak Kerja Sama</span><input v-model.trim="form.pksPartner" maxlength="500" placeholder="Instansi/pihak yang bekerja sama" /></label>
        <label><span>Tanggal Mulai</span><input v-model="form.pksStartDate" type="date" /></label>
        <label><span>Tanggal Berakhir</span><input v-model="form.pksEndDate" type="date" /></label>
        <label class="span-2"><span>Ruang Lingkup PKS</span><textarea v-model.trim="form.pksScope" rows="3" maxlength="10000" placeholder="Ruang lingkup kerja sama, hak dan kewajiban pokok" /></label>
        <label class="span-2"><span>Catatan PKS</span><textarea v-model.trim="form.pksNotes" rows="3" maxlength="10000" placeholder="Status perpanjangan, addendum, atau catatan lain" /><small>Tautan (Google Drive, Docs, dll.) yang ditulis di sini otomatis dipindah ke Dokumen PKS saat aset disimpan.</small></label>
      </div>
      <AssetPksDocuments ref="pksDocuments" :asset-id="assetId" :asset-name="form.name" />
    </fieldset>

    <fieldset v-show="activeSection === 'equipment'" class="form-section">
      <legend>Sensor dan besaran pengukuran</legend>
      <div class="sensor-editor-heading">
        <p class="muted">
          Catat setiap sensor yang terpasang agar dapat dipilih pada maintenance dan kalibrasi.
          <strong class="sensor-count">{{ form.sensors.length }} sensor</strong>
        </p>
        <div class="sensor-add-actions">
          <label class="sensor-catalog-picker">
            <span class="sr-only">Tambah sensor dari Katalog Sensor</span>
            <select v-model="templateBaru" :disabled="!sensorTemplates?.length">
              <option value="">{{ sensorTemplates?.length ? 'Tambah dari Katalog Sensor…' : 'Katalog Sensor masih kosong' }}</option>
              <optgroup v-for="[pabrikan, daftar] in templateGroups" :key="pabrikan" :label="pabrikan">
                <option v-for="item in daftar" :key="item.id" :value="item.id">{{ templateLabel(item) }}</option>
              </optgroup>
            </select>
          </label>
          <button class="button ghost" type="button" @click="addSensor(true)"><Plus />Tambah Sensor Kosong</button>
        </div>
      </div>
      <div v-if="templateDipilih" class="sensor-add-confirm" role="dialog" aria-label="Konfirmasi tambah sensor dari katalog">
        <div>
          <strong>Tambahkan sensor dari katalog?</strong>
          <p>
            <b>{{ templateDipilih.name }}</b>
            <span class="muted"> · {{ templateDipilih.manufacturerLabel || templateDipilih.manufacturer || 'Pabrikan belum diketahui' }}{{ templateDipilih.model ? ` ${templateDipilih.model}` : '' }} · {{ templateDipilih.measuredQuantityLabel }}</span>
          </p>
          <p class="muted">
            Akan ditambahkan sebagai <b>Sensor {{ form.sensors.length + 1 }}</b> dengan {{ spesifikasiTerisi(templateDipilih) }} dari 12 isian spesifikasi terisi dari katalog.
            Isian bertanda MANUAL (titik pemasangan, ketinggian, serial number, dll.) diisi sendiri.
          </p>
          <p v-if="sensorSejenis.length" class="sensor-add-warning">
            Aset ini sudah punya sensor sejenis:
            <template v-for="(row, i) in sensorSejenis" :key="row.sensor.id">
              <a href="#" @click.prevent="lihatSensor(row.sensor.id)">Sensor {{ row.index + 1 }} · {{ row.sensor.name }}</a><span v-if="Number(i) < sensorSejenis.length - 1">, </span>
            </template>.
            Pastikan sensor ini memang belum tercatat.
          </p>
        </div>
        <div class="sensor-add-confirm-actions">
          <button class="button primary" type="button" @click="tambahDariKatalog"><Plus />Tambahkan Sensor</button>
          <button class="button ghost" type="button" @click="batalTambahKatalog"><X />Batal</button>
        </div>
      </div>
      <p v-if="sensorDisorot" class="success-alert sensor-added-alert" role="status">
        <CheckCircle2 />
        <span>{{ sensorDisorot.pesan }}</span>
        <a href="#" @click.prevent="lihatSensor(sensorDisorot.id)">Lihat sensor</a>
      </p>
      <p class="muted sensor-manual-hint">
        Isian dari Katalog Sensor (Master Data) seragam untuk jenis sensor yang sama. Kolom bertanda <em class="manual-tag">manual</em>
        diisi sesuai kondisi di lapangan.
      </p>
      <div class="sensor-editor-list">
        <section
          v-for="(sensor, index) in form.sensors" :key="sensor.id"
          :data-sensor-id="sensor.id"
          :class="['sensor-editor-item', { 'just-added': sensorDisorot?.id === sensor.id }]"
        >
          <div class="sensor-editor-title">
            <strong>
              Sensor {{ Number(index) + 1 }}<span v-if="sensor.name"> · {{ sensor.name }}</span>
              <span v-if="sensorDisorot?.id === sensor.id" class="catalog-row-badge saved"><CheckCircle2 />Baru ditambahkan/diisi</span>
            </strong>
            <label class="sensor-catalog-picker compact">
              <BookCopy />
              <select :value="''" :disabled="!sensorTemplates?.length" title="Salin isian dari Katalog Sensor" @change="isiDariKatalog(sensor, ($event.target as HTMLSelectElement).value); ($event.target as HTMLSelectElement).value = ''">
                <option value="">{{ katalogTerpakai[sensor.id] ? `Diisi dari katalog: ${katalogTerpakai[sensor.id]}` : 'Isi dari katalog…' }}</option>
                <option v-if="katalogSesuai(sensor)" :value="katalogSesuai(sensor).id">★ Sesuai model: {{ templateLabel(katalogSesuai(sensor)) }}</option>
                <optgroup v-for="[pabrikan, daftar] in templateGroups" :key="pabrikan" :label="pabrikan">
                  <option v-for="item in daftar" :key="item.id" :value="item.id">{{ templateLabel(item) }}</option>
                </optgroup>
              </select>
            </label>
            <button class="icon-button danger-action" type="button" title="Hapus sensor" @click="removeSensor(Number(index))"><Trash2 /></button>
          </div>
          <div class="form-grid sensor-form-grid">
            <label><span>Nama/Label Sensor</span><input v-model.trim="sensor.name" required maxlength="200" placeholder="Contoh: Anemometer Utama" /></label>
            <label><span>Jenis Sensor</span><select v-model="sensor.sensorType" required><option v-for="option in sensorTypeOptions" :key="option.value" :value="option.value">{{ option.label }}</option></select></label>
            <label><span>Status Sensor <em class="manual-tag">manual</em></span><select v-model="sensor.status" required><option v-for="option in sensorStatusOptions" :key="option.value" :value="option.value">{{ option.label }}</option></select></label>
            <label><span>Besaran yang Diukur</span><select v-model="sensor.measuredQuantity"><option value="">Tidak ada (perangkat pendukung)</option><option v-for="option in measuredQuantityOptions" :key="option.value" :value="option.value">{{ option.label }}</option></select></label>
            <label><span>Satuan</span><input :value="quantityUnit(sensor.measuredQuantity)" readonly /></label>
            <label><span>Pabrikan Sensor</span><select v-model="sensor.manufacturer" @change="updateSensorModel(sensor)"><option value="">Belum diketahui</option><option v-for="option in sensorManufacturers(sensor)" :key="option.value" :value="option.value">{{ option.label }}</option></select></label>
            <label><span>Model Sensor</span><select v-model="sensor.model" :disabled="!sensor.manufacturer && !sensor.model"><option value="">Belum diketahui</option><option v-for="option in sensorModels(sensor)" :key="option.value" :value="option.value">{{ option.label }}</option></select></label>
            <label><span>Serial Number Sensor <em class="manual-tag">manual</em></span><input v-model.trim="sensor.serialNumber" maxlength="500" /></label>
            <label><span>IMEI <em class="manual-tag">manual</em></span><input v-model.trim="sensor.imei" maxlength="40" placeholder="Hanya untuk modem GSM/Iridium" /></label>
            <label><span>Rentang Ukur</span><input v-model.trim="sensor.measurementRange" maxlength="500" placeholder="Contoh: 0-60 m/s" /></label>
            <label><span>Akurasi</span><input v-model.trim="sensor.accuracy" maxlength="500" placeholder="Contoh: ±0,3 m/s" /></label>
            <label><span>Resolusi</span><input v-model.trim="sensor.resolution" maxlength="500" placeholder="Contoh: 0,1 m/s" /></label>
            <label><span>Titik Pemasangan <em class="manual-tag">manual</em></span><input v-model.trim="sensor.installationPoint" maxlength="500" placeholder="Contoh: Mast 10 meter" /></label>
            <label><span>Ketinggian dari Permukaan <em class="manual-tag">manual</em></span><div class="input-with-unit"><input v-model.number="sensor.heightAboveGroundCm" type="number" step="0.1" placeholder="Contoh: 130" /><span>cm</span></div></label>
            <label><span>Shielding/Pelindung</span><input v-model.trim="sensor.shielding" maxlength="500" placeholder="Contoh: Radiation shield" /></label>
            <label><span>Flag Kualitas Data <em class="manual-tag">manual</em></span><select v-model="sensor.dataQualityFlag"><option v-for="option in qualityFlagOptions" :key="option.value" :value="option.value">{{ option.label }}</option></select></label>
            <label><span>Ketidakpastian Pengukuran</span><input v-model.trim="sensor.measurementUncertainty" maxlength="500" placeholder="Contoh: +/-0,2 C (k=2)" /></label>
            <label class="span-2"><span>Prinsip Kerja</span><textarea v-model.trim="sensor.operatingPrinciple" rows="3" maxlength="10000" /></label>
            <label class="span-2"><span>Karakteristik Kinerja</span><textarea v-model.trim="sensor.performanceCharacteristics" rows="3" maxlength="10000" placeholder="Stabilitas, response time, drift, atau karakteristik lain" /></label>
            <label class="span-2"><span>Siting dan Exposure</span><textarea v-model.trim="sensor.sitingExposure" rows="3" maxlength="10000" placeholder="Orientasi, exposure, dan kondisi pemasangan" /></label>
            <label><span>Program Pengukuran</span><input v-model.trim="sensor.observationProgramme" maxlength="1000" placeholder="Kontinu, periodik, atau event-based" /></label>
            <label><span>Waktu Observasi</span><input v-model.trim="sensor.observationTimes" maxlength="1000" placeholder="Contoh: kontinu 24 jam" /></label>
            <label><span>Observer/Penanggung Jawab <em class="manual-tag">manual</em></span><input v-model.trim="sensor.observer" maxlength="500" /></label>
            <label><span>Metode Averaging</span><input v-model.trim="sensor.averagingMethod" maxlength="2000" placeholder="Contoh: rata-rata 10 menit" /></label>
            <label class="span-2"><span>Metode dan Algoritma Pemrosesan</span><textarea v-model.trim="sensor.dataProcessingMethod" rows="3" maxlength="10000" /></label>
            <label class="span-2"><span>Penjelasan Sensor <em class="manual-tag">manual</em></span><textarea v-model.trim="sensor.description" rows="3" maxlength="10000" /></label>
          </div>
        </section>
        <p v-if="!form.sensors.length" class="empty-sensor-state">Belum ada sensor. Tambahkan minimal satu sensor sebelum menyimpan aset.</p>
      </div>
    </fieldset>

    <fieldset v-show="activeSection === 'equipment'" class="form-section">
      <legend>Parameter teknis dan telemetri</legend>
      <div class="form-grid">
        <label><span>Interval Sampling</span><div class="input-with-unit"><input v-model.number="form.samplingIntervalSeconds" type="number" min="1" /><span>detik</span></div></label>
        <label><span>Interval Pengiriman</span><div class="input-with-unit"><input v-model.number="form.transmissionIntervalMinutes" type="number" min="1" /><span>menit</span></div></label>
        <label><span>Sumber Daya</span><select v-model="form.powerSource"><option v-for="option in powerSourceOptions" :key="option.value" :value="option.value">{{ option.label }}</option></select></label>
        <label><span>Provider Telemetri</span><select v-model="form.telemetryProvider"><option v-for="option in telemetryProviderOptions" :key="option.value" :value="option.value">{{ option.label }}</option></select></label>
        <label><span>IP Rating</span><select v-model="form.ipRating"><option v-for="option in ipRatingOptions" :key="option.value" :value="option.value">{{ option.label }}</option></select></label>
        <label><span>Versi Firmware</span><input v-model.trim="form.firmwareVersion" /></label>
        <label><span>Interval Kalibrasi</span><div class="input-with-unit"><input v-model.number="form.calibrationIntervalMonths" type="number" min="1" /><span>bulan</span></div></label>
      </div>
      <div class="field-group">
        <span class="field-label">Metode Komunikasi</span>
        <div class="choice-grid compact-choices">
          <label v-for="option in communicationOptions" :key="option.value" class="choice-item">
            <input v-model="form.communicationMethods" type="checkbox" :value="option.value" />
            <span>{{ option.label }}</span>
          </label>
        </div>
      </div>
    </fieldset>

    <fieldset v-show="activeSection === 'monitoring'" class="form-section">
      <legend>Koneksi API monitoring</legend>
      <AssetMonitoringLink :form="form" :asset-id="assetId" />
      <div v-if="!isNew" class="form-grid monitoring-follow-up">
        <label v-if="!isNew" class="span-2">
          <span>Tindak Lanjut Top Issue</span>
          <textarea v-model.trim="form.issueFollowUp" rows="4" maxlength="10000" placeholder="Tindak lanjut yang sudah dilakukan" />
          <small v-if="formatMonitoringAudit()">Terakhir diperbarui {{ formatMonitoringAudit() }}</small>
        </label>
      </div>
    </fieldset>

    <fieldset v-show="activeSection === 'contacts'" class="form-section">
      <legend>Kontak dan penanggung jawab</legend>
      <div class="form-grid">
        <label><span>Penanggung Jawab Aset</span><input v-model.trim="form.custodianName" /></label>
        <label><span>Email Penanggung Jawab</span><input v-model.trim="form.custodianEmail" type="email" /></label>
        <label><span>Kontak Teknis</span><input v-model.trim="form.technicalContactName" /></label>
        <label><span>Email Kontak Teknis</span><input v-model.trim="form.technicalContactEmail" type="email" /></label>
        <label><span>Telepon Kontak Teknis</span><input v-model.trim="form.technicalContactPhone" type="tel" /></label>
        <div class="span-2 contact-editor">
          <div class="sensor-editor-heading">
            <span class="field-label">Kontak Tambahan</span>
            <button class="button ghost" type="button" @click="addContact"><Plus />Tambah Kontak</button>
          </div>
          <p class="muted">Kru kapal, kantor operator, atau petugas lokasi yang dapat dihubungi selain kontak teknis.</p>
          <div v-for="(contact, index) in form.contacts" :key="index" class="contact-editor-row">
            <label><span>Nama</span><input v-model.trim="contact.name" maxlength="500" required /></label>
            <label><span>Peran</span><input v-model.trim="contact.role" maxlength="500" placeholder="Contoh: Kru kapal, Radio Officer" /></label>
            <label><span>Telepon</span><input v-model.trim="contact.phone" type="tel" maxlength="60" /></label>
            <label><span>Email</span><input v-model.trim="contact.email" type="email" maxlength="500" /></label>
            <label><span>Organisasi/Area</span><input v-model.trim="contact.organization" maxlength="500" placeholder="Contoh: DLU Surabaya" /></label>
            <button class="icon-button danger-action" type="button" title="Hapus kontak" @click="removeContact(Number(index))"><Trash2 /></button>
          </div>
        </div>
        <label class="span-2"><span>Catatan Internal</span><textarea v-model.trim="form.notes" rows="3" /></label>
      </div>
    </fieldset>

    <fieldset v-show="activeSection === 'wigos'" class="form-section">
      <legend>Kelengkapan Metadata (WIGOS, WMO-No. 1192)</legend>
      <p class="muted">
        Elemen yang tidak ada di sini diambil dari isian lain: nama, koordinat, dan WIGOS ID dari Data Dasar;
        sensor, interval sampling dan pengiriman dari Detail Alat; kontak dari Kontak &amp; Operasi.
        Nomor di depan label adalah ID elemen pada standar.
      </p>
      <h3 class="wigos-form-heading">Tujuan Observasi dan Stasiun/Platform</h3>
      <div class="form-grid">
        <label><span>2-02 Afiliasi Program/Jaringan <em class="wigos-required">wajib</em></span><input v-model.trim="form.programmeAffiliation" maxlength="500" placeholder="Contoh: Jaringan Observasi Meteorologi Maritim BMKG" /></label>
        <label>
          <span>3-04 Jenis Stasiun/Platform <em class="wigos-required">wajib</em></span>
          <select v-model="form.stationType"><option value="">Belum diisi</option><option v-for="option in STATION_TYPES" :key="option.value" :value="option.value">{{ option.label }}</option></select>
        </label>
        <label><span>3-10 Klaster Stasiun</span><input v-model.trim="form.stationCluster" maxlength="500" placeholder="Contoh: MMS-1 MAWS" /></label>
        <label><span>3-09 Status Operasi Stasiun</span><input :value="operatingStatus" readonly /><small>Otomatis dari Status Operasional.</small></label>
        <label><span>3-01 / 3-02 Region dan Negara</span><input :value="`${WMO_REGION.label}; ${WMO_TERRITORY.label}`" readonly /></label>
        <div class="span-2 field-group">
          <span class="field-label">2-01 Area Aplikasi</span>
          <div class="choice-grid compact-choices">
            <label v-for="option in APPLICATION_AREAS" :key="option.value" class="choice-item">
              <input v-model="form.applicationAreas" type="checkbox" :value="option.value" />
              <span>{{ option.label }}</span>
            </label>
          </div>
        </div>
      </div>

      <h3 class="wigos-form-heading">Lingkungan</h3>
      <div class="form-grid">
        <label>
          <span>4-01 Tutupan Permukaan</span>
          <select v-model="form.surfaceCover"><option value="">Belum diisi</option><option v-for="option in SURFACE_COVER" :key="option.value" :value="option.value">{{ option.label }}</option></select>
          <small>Skema klasifikasi (4-02): {{ SURFACE_COVER_SCHEME }}.</small>
        </label>
        <label>
          <span>4-06 Kekasaran Permukaan</span>
          <select v-model="form.surfaceRoughness"><option value="">Belum diisi</option><option v-for="option in SURFACE_ROUGHNESS" :key="option.value" :value="option.value">{{ option.label }}</option></select>
        </label>
        <label>
          <span>4-07 Zona Iklim (Köppen)</span>
          <select v-model="form.climateZone"><option value="">Belum diisi</option><option v-for="option in CLIMATE_ZONES" :key="option.value" :value="option.value">{{ option.label }}</option></select>
        </label>
        <label>
          <span>1-05 Keterwakilan Observasi</span>
          <select v-model="form.representativeness"><option value="">Belum diisi</option><option v-for="option in REPRESENTATIVENESS" :key="option.value" :value="option.value">{{ option.label }}</option></select>
        </label>
        <label class="span-2"><span>4-03 Topografi/Batimetri</span><textarea v-model.trim="form.topography" rows="2" maxlength="10000" placeholder="Contoh: dataran pantai rendah di tepi dermaga, ketinggian 2 m dpl" /></label>
        <label class="span-2"><span>4-04 Kejadian di Lokasi Observasi</span><textarea v-model.trim="form.eventsAtFacility" rows="2" maxlength="10000" placeholder="Kejadian yang memengaruhi observasi, sertakan tanggal" /></label>
      </div>

      <h3 class="wigos-form-heading">Instrumen, Sampling, dan Pelaporan</h3>
      <div class="form-grid">
        <label class="span-2"><span>5-03 Spesifikasi Instrumen Utama</span><input v-model.trim="form.instrumentSpecifications" maxlength="2000" placeholder="Contoh: frekuensi 26,275 MHz; jangkauan short range" /></label>
        <label>
          <span>6-03 Strategi Sampling</span>
          <select v-model="form.samplingStrategy"><option value="">Belum diisi</option><option v-for="option in SAMPLING_STRATEGIES" :key="option.value" :value="option.value">{{ option.label }}</option></select>
        </label>
        <label><span>6-08 Jadwal Observasi <em class="wigos-required">wajib</em></span><input v-model.trim="form.observationSchedule" maxlength="1000" placeholder="Contoh: Kontinu 24 jam; interval data 10 menit" /></label>
        <label><span>7-07 Format Data</span><input v-model.trim="form.dataFormat" maxlength="500" placeholder="Contoh: CSV" /></label>
        <label>
          <span>7-06 Level Data</span>
          <select v-model="form.dataLevel"><option value="">Belum diisi</option><option v-for="option in DATA_LEVELS" :key="option.value" :value="option.value">{{ option.label }}</option></select>
        </label>
        <label>
          <span>7-10 Acuan Waktu</span>
          <select v-model="form.referenceTime"><option value="">Belum diisi</option><option v-for="option in REFERENCE_TIMES" :key="option.value" :value="option.value">{{ option.label }}</option></select>
        </label>
        <label><span>7-13 Ketepatan Waktu Pelaporan</span><div class="input-with-unit"><input v-model.number="form.reportingLatencyMinutes" type="number" min="0" step="1" /><span>menit</span></div></label>
        <label><span>7-02 Pusat Pemrosesan</span><input v-model.trim="form.processingCentre" maxlength="500" placeholder="Contoh: Pusat Meteorologi Maritim BMKG" /></label>
        <label><span>7-11 Datum Acuan</span><input v-model.trim="form.referenceDatum" maxlength="500" placeholder="Wajib bila ada sensor tinggi muka air, contoh: MSL / LAT rambu pasut" /></label>
        <label><span>7-04 Interval Pelaporan Spasial</span><input v-model.trim="form.spatialReportingInterval" maxlength="500" placeholder="Wajib untuk platform bergerak dan radar" /></label>
      </div>

      <h3 class="wigos-form-heading">Kualitas, Kepemilikan, dan Kebijakan Data</h3>
      <div class="form-grid">
        <label class="span-2"><span>8-04 Sistem Flag Kualitas</span><input v-model.trim="form.qualityFlaggingSystem" maxlength="1000" placeholder="Contoh: flag QC 1 OK, 2 OK?, 3 Ragu, 4 Bad" /></label>
        <label>
          <span>9-02 Kebijakan Data <em class="wigos-required">wajib</em></span>
          <select v-model="form.dataPolicy"><option value="">Belum diisi</option><option v-for="option in DATA_POLICIES" :key="option.value" :value="option.value">{{ option.label }}</option></select>
        </label>
        <label>
          <span>7-14 Pertukaran Internasional <em class="wigos-required">wajib</em></span>
          <select v-model="form.internationalExchange"><option value="">Belum diisi</option><option v-for="option in INTERNATIONAL_EXCHANGE" :key="option.value" :value="option.value">{{ option.label }}</option></select>
        </label>
      </div>
    </fieldset>
  </div>
</template>
