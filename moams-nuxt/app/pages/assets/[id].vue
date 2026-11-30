<script setup lang="ts">
import { ArrowRight, ExternalLink, FileText, Link2, Pencil, Save, Trash2, X } from 'lucide-vue-next'

const route = useRoute()
const { user, loadUser } = useAuthSession()
await loadUser()
const { data, refresh } = await useFetch<any>(() => `/api/assets/${route.params.id}`)
// Aloptama portable punya halaman sendiri; tautan lama ke /assets/:id dialihkan ke sana.
if (data.value?.asset?.portable) await navigateTo(`/portable/${route.params.id}`, { replace: true })
// Katalog dimuat sebelum render agar isian turunan formulir (negara dan situs
// produsen) sudah terisi di server. Tanpa ini, membuka mode edit langsung dari
// tautan (?edit=1) membuat hasil render server dan peramban berbeda.
await useFetch('/api/catalogs', OPSI_KATALOG)
const activeTab = ref('overview')
const { boleh } = useIzin()
const canEdit = computed(() => boleh('aset.ubah'))
const editing = ref(route.query.edit === '1' && canEdit.value)
// ?section= membuka langsung bagian formulir tertentu, misalnya dari kartu
// Top Issues di Dashboard untuk menautkan aset ke API monitoring.
const bagianFormulir = ['overview', 'equipment', 'monitoring', 'contacts', 'wigos']
const activeEditSection = ref(bagianFormulir.includes(String(route.query.section)) ? String(route.query.section) : 'overview')
const saving = ref(false)
const errorMessage = ref('')
const form = reactive<Record<string, any>>({})

// Formulir memegang SALINAN data aset: tanpa salinan, daftar sensor/kontak
// berbagi objek dengan data halaman sehingga isian yang belum disimpan ikut
// mengubah tampilan dan sulit dikembalikan saat Batal.
const salinanAset = () => JSON.parse(JSON.stringify(data.value?.asset || {}))
function isiUlangForm() {
  for (const key of Object.keys(form)) delete form[key]
  Object.assign(form, salinanAset())
}

watchEffect(() => {
  if (data.value?.asset && !editing.value) isiUlangForm()
})

watchEffect(() => {
  if (!canEdit.value && editing.value) editing.value = false
})

if (data.value?.asset) isiUlangForm()

const formFields = ref<{
  attachPendingPks: () => Promise<string>
  uploadQueuedPks: (assetId: string) => Promise<string[]>
  pksPending: () => { tambah: string[]; hapus: string[]; adaIsian: boolean }
} | null>(null)
const pksWarning = ref('')

// ---------------------------------------------------------------- konfirmasi
// Isi formulir saat mulai edit menjadi pembanding: Batal/pindah halaman hanya
// bertanya bila ada perubahan, dan Simpan selalu menampilkan ringkasan perubahan.
const { confirmDialog } = useConfirmDialog()
const { hapusAset, menghapus: menghapusAset, galat: galatHapusAset } = useHapusAset()
async function hapusIni() {
  if (await hapusAset(String(route.params.id))) await navigateTo('/assets')
}
const { catalogLabel } = useSystemCatalogs()
const snapshotAwal = ref('')
const isiAwal = ref<Record<string, any> | null>(null)
function ambilSnapshot() {
  nextTick(() => nextTick(() => {
    snapshotAwal.value = snapshotForm(form)
    isiAwal.value = JSON.parse(snapshotAwal.value)
  }))
}
function pksBelumDisimpan() {
  const pks = formFields.value?.pksPending?.()
  return Boolean(pks && (pks.tambah.length || pks.hapus.length || pks.adaIsian))
}
const isDirty = computed(() => editing.value && Boolean(snapshotAwal.value) && (snapshotForm(form) !== snapshotAwal.value || pksBelumDisimpan()))
useUnsavedChangesGuard(() => isDirty.value, 'Perubahan aset yang belum disimpan akan hilang.')
onMounted(() => { if (editing.value) ambilSnapshot() })

/** Perubahan yang berdampak ke data lain (ditampilkan lebih dulu). */
function dampakSimpanAset() {
  const awal = isiAwal.value
  if (!awal) return []
  const dampak: string[] = []
  const sensorBaru = new Set((form.sensors || []).map((sensor: any) => sensor.id))
  const dihapus = (awal.sensors || []).filter((sensor: any) => !sensorBaru.has(sensor.id))
  if (dihapus.length) {
    dampak.push(`${dihapus.length} sensor dihapus dari Detail Alat: ${dihapus.map((sensor: any) => sensor.name).join(', ')}. Riwayat maintenance dan kalibrasinya tetap ada, tetapi sensor tidak lagi bisa dipilih.`)
  }
  if (awal.status !== form.status) {
    dampak.push(`Status aset berubah dari ${catalogLabel('ASSET_STATUS', awal.status)} menjadi ${catalogLabel('ASSET_STATUS', form.status)} (tercatat di riwayat status).`)
  }
  if ((awal.code || '') !== (form.code || '')) {
    dampak.push(`Kode Aset berubah dari ${awal.code || '-'} menjadi ${form.code || '(dibuat otomatis)'}. Kode ini dipakai di daftar aset, laporan, dan nama folder Google Drive.`)
  }
  if (awal.category !== form.category) {
    dampak.push(`Kategori berubah dari ${catalogLabel('ASSET_CATEGORY', awal.category)} menjadi ${catalogLabel('ASSET_CATEGORY', form.category)}; pemantauan dan folder Google Drive mengikuti kategori baru.`)
  }
  if ((awal.name || '') !== (form.name || '')) {
    dampak.push(`Nama aset berubah dari "${awal.name}" menjadi "${form.name}".`)
  }
  return dampak
}

/** Ringkasan semua perubahan untuk dialog Simpan. */
function ringkasanSimpanAset() {
  const awal = isiAwal.value
  const baris = [...dampakSimpanAset()]
  if (awal) {
    const sudah = new Set(['Kode Aset', 'Kategori', 'Nama Aset', 'Status Operasional', 'Sensor'])
    const isian = isianBerubah(awal, form, LABEL_ASET).filter(label => !sudah.has(label))
    if (isian.length) baris.push(`Isian yang diubah: ${kalimatIsian(isian)}.`)
    baris.push(...ringkasSensor(awal.sensors, form.sensors, LABEL_SENSOR))
  }
  const pks = formFields.value?.pksPending?.()
  if (pks?.tambah.length) baris.push(`Dokumen PKS ditambahkan: ${pks.tambah.join(', ')}.`)
  if (pks?.hapus.length) baris.push(`Dokumen PKS dihapus: ${pks.hapus.join(', ')} (berkas di Google Drive dipindah ke sampah).`)
  return baris
}

async function cancelEdit() {
  if (isDirty.value && !await confirmDialog({
    title: 'Batalkan perubahan aset?',
    message: 'Semua perubahan yang belum disimpan pada formulir ini akan dibuang, termasuk lampiran dan penghapusan dokumen PKS.',
    details: ringkasanSimpanAset(),
    tone: 'danger',
    confirmLabel: 'Buang perubahan',
    cancelLabel: 'Lanjut mengedit'
  })) return
  isiUlangForm()
  errorMessage.value = ''
  editing.value = false
  snapshotAwal.value = ''
}

async function save() {
  errorMessage.value = ''
  pksWarning.value = ''
  // Berkas/tautan PKS yang sudah dipilih tetapi belum diklik "Lampirkan" ikut ditampung.
  const pksGalat = await formFields.value?.attachPendingPks()
  if (pksGalat) {
    activeEditSection.value = 'overview'
    errorMessage.value = `Perubahan belum disimpan: ${pksGalat}`
    return
  }
  const ringkasan = ringkasanSimpanAset()
  const berdampak = dampakSimpanAset().length > 0 || Boolean(formFields.value?.pksPending?.().hapus.length)
  if (!await confirmDialog({
    title: 'Simpan perubahan aset?',
    message: ringkasan.length ? `Perubahan pada ${data.value?.asset?.name || 'aset ini'}:` : 'Tidak ada isian yang berubah. Simpan tetap dilanjutkan?',
    details: ringkasan,
    tone: berdampak ? 'warning' : 'primary',
    confirmLabel: 'Ya, simpan',
    cancelLabel: 'Periksa lagi'
  })) return
  saving.value = true
  try {
    await $fetch(`/api/assets/${route.params.id}`, { method: 'PUT', body: form })
    const gagal = await formFields.value?.uploadQueuedPks(String(route.params.id)) || []
    if (gagal.length) pksWarning.value = `Aset tersimpan, tetapi dokumen PKS berikut gagal diproses: ${gagal.join(', ')}. Coba lagi dari Edit Aset.`
    editing.value = false
    snapshotAwal.value = ''
    activeTab.value = activeEditSection.value === 'equipment'
      ? 'measurements'
      : ['contacts', 'wigos'].includes(activeEditSection.value) ? activeEditSection.value : 'overview'
    await refresh()
  } catch (error: any) {
    errorMessage.value = error?.data?.statusMessage || 'Perubahan aset gagal disimpan.'
  } finally {
    saving.value = false
  }
}

function startEdit() {
  if (!canEdit.value) return
  activeEditSection.value = activeTab.value === 'measurements'
    ? 'equipment'
    : activeTab.value === 'contacts'
      ? 'contacts'
      : activeTab.value === 'status-history'
        ? 'monitoring'
        : activeTab.value === 'wigos' ? 'wigos' : 'overview'
  editing.value = true
  ambilSnapshot()
}

// Status masa berlaku kalibrasi terakhir, memakai ambang yang sama dengan
// calibrationStatus() di server (kadaluarsa / <= 30 hari / masih berlaku).
const calibrationStatus = computed(() => {
  const expiry = data.value?.asset?.latestCalibration?.expiryDate
  if (!expiry) return null
  const daysLeft = Math.ceil((new Date(`${expiry}T00:00:00`).getTime() - Date.now()) / 86400000)
  if (daysLeft < 0) return { label: 'Kadaluarsa', className: 'expired' }
  if (daysLeft <= 30) return { label: `${daysLeft} hari lagi`, className: 'warning' }
  return { label: 'Masih Berlaku', className: 'valid' }
})

// Sensor pengukur ditampilkan lengkap dengan metadata WMO; perangkat pendukung
// (DCP, modem, catu daya, papan elektronik) cukup identitasnya.
const measuringSensors = computed(() => (data.value?.asset?.sensorsDetailed || []).filter((sensor: any) => !sensor.isSupportDevice))
const supportDevices = computed(() => (data.value?.asset?.sensorsDetailed || []).filter((sensor: any) => sensor.isSupportDevice))

function identityText(identity: Record<string, string> | undefined) {
  if (!identity) return '-'
  return [
    [identity.manufacturer, identity.model].filter(Boolean).join(' '),
    identity.serialNumber ? `SN ${identity.serialNumber}` : 'SN belum tercatat',
    identity.imei ? `IMEI ${identity.imei}` : ''
  ].filter(Boolean).join(' · ')
}

// Metadata WIGOS dikelompokkan per kategori WMO-No. 1192 untuk tab tersendiri.
const wigosCategories = computed(() => {
  const groups = new Map<number, { id: number; label: string; elements: any[] }>()
  for (const element of data.value?.asset?.wigosMetadata?.elements || []) {
    if (!groups.has(element.category)) groups.set(element.category, { id: element.category, label: element.categoryLabel, elements: [] })
    groups.get(element.category)!.elements.push(element)
  }
  return [...groups.values()]
})

const pksGagal = Number(route.query.pksGagal || 0)

const pksDocuments = computed(() =>
  (data.value?.documents || []).filter((document: any) => document.category === 'PKS'))

const pksPeriodLabel = computed(() => {
  const start = data.value?.asset?.pksStartDate
  const end = data.value?.asset?.pksEndDate
  if (!start && !end) return '-'
  return `${start || '?'} s/d ${end || '?'}`
})

const pksStatus = computed(() => {
  const end = data.value?.asset?.pksEndDate
  if (!end) return null
  const daysLeft = Math.ceil((new Date(`${end}T00:00:00`).getTime() - Date.now()) / 86400000)
  if (daysLeft < 0) return { label: 'Kadaluarsa', className: 'expired' }
  if (daysLeft <= 90) return { label: `Berakhir dalam ${daysLeft} hari`, className: 'warning' }
  return { label: 'Masih Berlaku', className: 'valid' }
})

function formatDateTime(value?: string) {
  if (!value) return '-'
  return new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}

const tabs = ['overview', 'measurements', 'wigos', 'status-history', 'contacts', 'maintenance', 'calibration', 'documents', 'photos']
const tabLabels: Record<string, string> = {
  overview: 'Data Dasar',
  measurements: 'Detail Alat',
  wigos: 'Kelengkapan Metadata',
  'status-history': 'Riwayat Status',
  contacts: 'Kontak & Operasi',
  maintenance: 'Maintenance',
  calibration: 'Kalibrasi',
  documents: 'Dokumen',
  photos: 'Foto'
}
const formSections = [
  { value: 'overview', label: 'Data Dasar' },
  { value: 'equipment', label: 'Detail Alat' },
  { value: 'monitoring', label: 'Koneksi Monitoring' },
  { value: 'contacts', label: 'Kontak & Operasi' },
  { value: 'wigos', label: 'Kelengkapan Metadata' }
]
</script>

<template>
  <div v-if="data?.asset">
    <section class="asset-profile">
      <div>
        <span class="eyebrow">Profil Aset</span>
        <h1>{{ data.asset.name }}</h1>
        <div class="profile-meta">
          <span class="status-pill" :class="data.asset.status">{{ data.asset.statusLabel }}</span>
          <span>{{ data.asset.code }}</span>
          <span>{{ data.asset.categoryLabel }}</span>
          <span>{{ data.asset.provinceLabel }}, {{ data.asset.regencyLabel }}</span>
          <span>Instalasi {{ data.asset.installationDate?.slice(0, 4) || '-' }}</span>
        </div>
      </div>
      <div class="profile-actions">
        <template v-if="!editing">
          <button v-if="canEdit" class="button ghost" type="button" @click="startEdit"><Pencil />Edit</button>
          <button v-if="boleh('hapus')" class="button danger" type="button" :disabled="menghapusAset" @click="hapusIni"><span v-if="menghapusAset" class="putar" aria-hidden="true" /><Trash2 v-else />{{ menghapusAset ? 'Menghapus...' : 'Hapus' }}</button>
        </template>
        <template v-else>
          <button class="button ghost" type="button" @click="cancelEdit"><X />Batal</button>
          <button class="button primary" type="button" :disabled="saving" @click="save"><span v-if="saving" class="putar" aria-hidden="true" /><Save v-else />{{ saving ? 'Menyimpan...' : 'Simpan' }}</button>
        </template>
      </div>
    </section>
    <p v-if="galatHapusAset" class="alert">{{ galatHapusAset }}</p>

    <section class="profile-kpi">
      <div><span>Maintenance Terakhir</span><strong>{{ data.asset.latestMaintenance?.maintenanceDate || '-' }}</strong></div>
      <div><span>Kalibrasi Terakhir</span><strong>{{ data.asset.latestCalibration?.calibrationDate || '-' }}</strong></div>
      <div>
        <span>Kalibrasi Berikutnya</span>
        <strong>{{ data.asset.latestCalibration?.expiryDate || '-' }}</strong>
        <span v-if="calibrationStatus" class="status-pill kpi-status-pill" :class="calibrationStatus.className">{{ calibrationStatus.label }}</span>
      </div>
      <div>
        <span>Jumlah Sensor</span>
        <strong>{{ measuringSensors.length }}</strong>
        <small v-if="supportDevices.length" class="muted">+ {{ supportDevices.length }} perangkat pendukung</small>
      </div>
    </section>

    <form v-if="editing" class="form-panel asset-form-panel edit-asset-panel" novalidate @submit.prevent="save">
      <div class="tab-strip asset-form-tabs" role="tablist">
        <button v-for="section in formSections" :key="section.value" type="button" role="tab" :aria-selected="activeEditSection === section.value" :class="{ active: activeEditSection === section.value }" @click="activeEditSection = section.value">
          {{ section.label }}
        </button>
      </div>
      <AssetFormFields ref="formFields" :form="form" :active-section="activeEditSection" :asset-id="data.asset.id" />
      <p v-if="errorMessage" class="alert">{{ errorMessage }}</p>
      <div class="form-actions">
        <button class="button primary" type="submit" :disabled="saving"><span v-if="saving" class="putar" aria-hidden="true" /><Save v-else />{{ saving ? 'Menyimpan...' : 'Simpan Perubahan' }}</button>
        <button class="button ghost" type="button" @click="cancelEdit"><X />Batal</button>
      </div>
    </form>

    <section v-if="!editing" class="tabbed-panel">
      <div class="tab-strip" role="tablist">
        <button v-for="tab in tabs" :key="tab" type="button" role="tab" :aria-selected="activeTab === tab" :class="{ active: activeTab === tab }" @click="activeTab = tab">
          {{ tabLabels[tab] }}
        </button>
      </div>

      <div class="tab-pane" :class="{ active: activeTab === 'overview' }">
        <div class="overview-grid">
          <div class="info-card">
            <h2>Identitas Alat</h2>
            <dl class="detail-list">
              <div><dt>Kode Aset</dt><dd>{{ data.asset.code }}</dd></div>
              <div><dt>Nomor Inventaris</dt><dd>{{ data.asset.inventoryNumber || '-' }}</dd></div>
              <div><dt>WIGOS ID</dt><dd>{{ data.asset.wigosId || '-' }}</dd></div>
              <div><dt>Jenis Alat</dt><dd>{{ data.asset.assetTypeLabel }}</dd></div>
              <div><dt>Kategori</dt><dd>{{ data.asset.categoryLabel }}</dd></div>
              <div><dt>Serial Number</dt><dd>{{ data.asset.serialNumber || '-' }}</dd></div>
              <div><dt>Tahun Pengadaan</dt><dd>{{ data.asset.procurementYear || '-' }}</dd></div>
            </dl>
          </div>
          <div class="info-card">
            <h2>Pabrikan dan Model</h2>
            <dl class="detail-list">
              <div><dt>Pabrikan</dt><dd>{{ data.asset.vendorLabel }}</dd></div>
              <div><dt>Model</dt><dd>{{ data.asset.modelLabel }}</dd></div>
              <div><dt>Negara Asal</dt><dd>{{ data.asset.manufacturerCountry || '-' }}</dd></div>
              <div><dt>Website</dt><dd><a v-if="data.asset.manufacturerWebsite" class="detail-link" :href="data.asset.manufacturerWebsite" target="_blank" rel="noreferrer">Buka website <ExternalLink /></a><span v-else>-</span></dd></div>
              <div><dt>Versi Firmware</dt><dd>{{ data.asset.firmwareVersion || '-' }}</dd></div>
              <div><dt>IP Rating</dt><dd>{{ data.asset.ipRatingLabel }}</dd></div>
            </dl>
          </div>
          <div class="info-card">
            <h2>Lokasi</h2>
            <dl class="detail-list">
              <div><dt>Site/Stasiun</dt><dd>{{ data.asset.siteName || '-' }}</dd></div>
              <div><dt>Lingkungan</dt><dd>{{ data.asset.operatingEnvironmentLabel }}</dd></div>
              <div><dt>Provinsi</dt><dd>{{ data.asset.provinceLabel }}</dd></div>
              <div><dt>Kabupaten/Kota</dt><dd>{{ data.asset.regencyLabel }}</dd></div>
              <div><dt>Kecamatan</dt><dd>{{ data.asset.district || '-' }}</dd></div>
              <div><dt>Kelurahan/Desa</dt><dd>{{ data.asset.village || '-' }}</dd></div>
              <div><dt>Koordinat</dt><dd>{{ data.asset.latitude }}, {{ data.asset.longitude }}</dd></div>
              <div><dt>Elevasi</dt><dd>{{ data.asset.elevationMeters ?? '-' }} m MSL</dd></div>
            </dl>
          </div>
          <div class="info-card">
            <h2>Status Aset</h2>
            <dl class="detail-list">
              <div><dt>Operasional</dt><dd><span class="status-pill" :class="data.asset.status">{{ data.asset.statusLabel }}</span></dd></div>
              <div><dt>Kondisi</dt><dd>{{ data.asset.conditionLabel }}</dd></div>
              <div><dt>Kekritisan</dt><dd>{{ data.asset.criticalityLabel }}</dd></div>
              <div><dt>Unit Pemilik</dt><dd>{{ data.asset.ownershipUnitLabel }}</dd></div>
              <div><dt>Tanggal Instalasi</dt><dd>{{ data.asset.installationDate || '-' }}</dd></div>
              <div><dt>Sumber Dana</dt><dd>{{ data.asset.fundingSource || '-' }}</dd></div>
            </dl>
          </div>
          <div class="info-card span-2">
            <h2>Deskripsi</h2>
            <p class="detail-description">{{ data.asset.description || '-' }}</p>
            <dl class="detail-list audit-list">
              <div><dt>Dibuat</dt><dd>{{ formatDateTime(data.asset.createdAt) }}</dd></div>
              <div><dt>Diperbarui</dt><dd>{{ formatDateTime(data.asset.updatedAt) }}</dd></div>
            </dl>
          </div>
          <div class="info-card">
            <h2>Jaringan Observasi</h2>
            <dl class="detail-list">
              <div><dt>Otoritas</dt><dd>{{ data.asset.networkOperatingAuthority || '-' }}</dd></div>
              <div><dt>Jenis Jaringan</dt><dd>{{ data.asset.networkTypeLabel || '-' }}</dd></div>
              <div><dt>Tujuan</dt><dd>{{ data.asset.networkPurpose || '-' }}</dd></div>
            </dl>
          </div>
          <div class="info-card">
            <h2>Administrasi Stasiun</h2>
            <p class="detail-description">{{ data.asset.stationAdministrativeInfo || '-' }}</p>
          </div>

          <div class="info-card">
            <h2>Lahan Penempatan</h2>
            <dl class="detail-list">
              <div><dt>Status Lahan</dt><dd>{{ data.asset.landOwnershipStatus || '-' }}</dd></div>
              <div><dt>Luas Lahan</dt><dd>{{ data.asset.landAreaSqm != null ? `${data.asset.landAreaSqm} m²` : '-' }}</dd></div>
              <div><dt>Pemilik/Pengelola</dt><dd>{{ data.asset.landOwnerName || '-' }}</dd></div>
              <div><dt>No. Sertifikat</dt><dd>{{ data.asset.landCertificateNumber || '-' }}</dd></div>
              <div><dt>Alamat</dt><dd>{{ data.asset.landAddress || '-' }}</dd></div>
              <div v-if="data.asset.landNotes"><dt>Catatan</dt><dd><LinkedText :text="data.asset.landNotes" /></dd></div>
            </dl>
          </div>

          <div class="info-card">
            <h2>Perjanjian Kerja Sama (PKS)</h2>
            <dl class="detail-list">
              <div><dt>Nomor PKS</dt><dd>{{ data.asset.pksNumber || '-' }}</dd></div>
              <div><dt>Pihak Kerja Sama</dt><dd>{{ data.asset.pksPartner || '-' }}</dd></div>
              <div><dt>Masa Berlaku</dt><dd>{{ pksPeriodLabel }}</dd></div>
              <div><dt>Status</dt><dd>
                <span v-if="pksStatus" class="status-pill" :class="pksStatus.className">{{ pksStatus.label }}</span>
                <template v-else>-</template>
              </dd></div>
              <div v-if="data.asset.pksScope"><dt>Ruang Lingkup</dt><dd><LinkedText :text="data.asset.pksScope" /></dd></div>
              <div v-if="data.asset.pksNotes"><dt>Catatan</dt><dd><LinkedText :text="data.asset.pksNotes" /></dd></div>
            </dl>
            <h3 class="pks-document-heading">Dokumen PKS</h3>
            <ul v-if="pksDocuments.length" class="pks-link-list">
              <li v-for="document in pksDocuments" :key="document.id">
                <component :is="document.externalUrl ? Link2 : FileText" />
                <div>
                  <a :href="document.externalUrl || document.fileUrl" target="_blank" rel="noreferrer noopener">{{ document.title }}</a>
                  <small>{{ document.externalUrl || document.originalFileName || document.description }}</small>
                  <DriveBadge :state="document.driveState" :error="document.driveError" />
                </div>
                <a class="icon-button" :href="document.externalUrl || document.fileUrl" target="_blank" rel="noreferrer noopener" title="Buka dokumen"><ExternalLink /></a>
              </li>
            </ul>
            <p v-else class="muted">Belum ada dokumen PKS terlampir. Lampirkan berkas atau tautan melalui Edit Aset (bagian Perjanjian Kerja Sama) atau menu Documents dengan kategori PKS.</p>
            <p v-if="pksGagal" class="alert">{{ pksGagal }} dokumen PKS gagal diunggah saat aset dibuat. Lampirkan ulang melalui Edit Aset.</p>
            <p v-if="pksWarning" class="alert">{{ pksWarning }}</p>
          </div>
          <div class="info-card span-2">
            <h2>Lingkungan dan Fasilitas Stasiun</h2>
            <dl class="detail-list wmo-detail-list">
              <div><dt>Lingkungan Sekitar</dt><dd>{{ data.asset.surroundingsDescription || '-' }}</dd></div>
              <div><dt>Halangan/Obstacle</dt><dd>{{ data.asset.obstaclesDescription || '-' }}</dd></div>
              <div><dt>Layout Instrumen</dt><dd>{{ data.asset.instrumentLayout || '-' }}</dd></div>
              <div><dt>Instalasi Kabel</dt><dd>{{ data.asset.cablingDescription || '-' }}</dd></div>
              <div><dt>Deskripsi Klimatologis</dt><dd>{{ data.asset.climatologicalDescription || '-' }}</dd></div>
            </dl>
          </div>
          <div class="info-card map-card">
            <h2>Peta Lokasi</h2>
            <ClientOnly><AssetMap :assets="[data.asset]" height="320px" /></ClientOnly>
          </div>
        </div>
      </div>

      <div class="tab-pane" :class="{ active: activeTab === 'measurements' }">
        <div class="overview-grid">
          <div class="info-card span-2">
            <div class="panel-heading compact-heading">
              <h2>Ringkasan Sensor dan Kalibrasi</h2>
              <span class="muted">{{ measuringSensors.length }} sensor · {{ supportDevices.length }} perangkat pendukung</span>
            </div>
            <div class="table-wrap">
              <table class="sensor-summary-table">
                <thead>
                  <tr><th>Sensor/Perangkat</th><th>Pabrikan/Model</th><th>Serial Number</th><th>Terpasang Sejak</th><th>Kalibrasi Terakhir</th></tr>
                </thead>
                <tbody>
                  <tr v-for="sensor in data.asset.sensorsDetailed" :key="sensor.id">
                    <td><strong>{{ sensor.name }}</strong><small class="cell-sub">{{ sensor.measuredQuantityLabel }}</small></td>
                    <td>{{ [sensor.manufacturer, sensor.model].filter(Boolean).join(' ') || '-' }}</td>
                    <td>{{ sensor.serialNumber || '-' }}<small v-if="sensor.imei" class="cell-sub">IMEI {{ sensor.imei }}</small></td>
                    <td>{{ sensor.installedSince || '-' }}<small v-if="sensor.replacementCount" class="cell-sub">diganti {{ sensor.replacementCount }}×</small></td>
                    <td>
                      <span v-if="sensor.isSupportDevice" class="muted">Tidak dikalibrasi</span>
                      <template v-else-if="sensor.latestCalibration && sensor.calibrationIsForCurrentUnit">
                        <NuxtLink :to="`/calibration/${sensor.latestCalibration.id}`">{{ sensor.latestCalibration.calibrationDate }}</NuxtLink>
                        <small class="cell-sub">
                          <span class="status-pill" :class="sensor.latestCalibrationStatus">{{ sensor.latestCalibrationStatusLabel }}</span>
                          s/d {{ sensor.latestCalibration.expiryDate }}
                        </small>
                      </template>
                      <template v-else-if="sensor.latestCalibration">
                        <span class="calibration-gap">Belum sejak penggantian</span>
                        <small class="cell-sub">Terakhir {{ sensor.latestCalibration.calibrationDate }} untuk unit lama</small>
                      </template>
                      <span v-else class="calibration-gap">Belum pernah</span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p v-if="!data.asset.sensorsDetailed.length" class="muted">Belum ada detail sensor.</p>
          </div>

          <div class="info-card span-2">
            <div class="panel-heading compact-heading">
              <h2>Log Penggantian Sensor</h2>
              <NuxtLink v-if="boleh('maintenance.ubah')" :to="`/maintenance/new?assetId=${data.asset.id}`">Catat lewat Maintenance</NuxtLink>
            </div>
            <div class="replacement-log">
              <article v-for="item in data.asset.sensorReplacementLog" :key="item.id" class="replacement-log-item">
                <time>{{ item.maintenanceDate }}</time>
                <div>
                  <h3>{{ item.sensorNames.join(', ') }}</h3>
                  <p class="replacement-identity-line">
                    <span>{{ identityText(item.previous) }}</span>
                    <ArrowRight />
                    <strong>{{ identityText(item.replacement) }}</strong>
                  </p>
                  <p class="muted">
                    {{ item.maintenanceTypeLabel }} · {{ item.technicianLabel }}<template v-if="item.reason"> · {{ item.reason }}</template>
                  </p>
                </div>
                <NuxtLink class="button ghost" :to="`/maintenance/${item.maintenanceId}`"><ExternalLink />{{ item.maintenanceDisplayId }}</NuxtLink>
              </article>
              <p v-if="!data.asset.sensorReplacementLog.length" class="muted">
                Belum ada penggantian sensor. Penggantian dicatat pada form maintenance, bagian Penggantian Sensor.
              </p>
            </div>
          </div>

          <div class="info-card span-2">
            <h2>Daftar Sensor Terpasang</h2>
            <div class="sensor-detail-list">
              <article v-for="sensor in measuringSensors" :key="sensor.id" class="sensor-detail-item">
                <div class="sensor-detail-head">
                  <div><h3>{{ sensor.name }}</h3><p>{{ sensor.sensorTypeLabel }} · {{ sensor.measuredQuantityLabel }}</p></div>
                  <span class="status-pill" :class="sensor.status">{{ sensor.statusLabel }}</span>
                </div>
                <div class="sensor-detail-grid">
                  <div><span>Pabrikan/Model</span><strong>{{ [sensor.manufacturer, sensor.model].filter(Boolean).join(' / ') || '-' }}</strong></div>
                  <div><span>Serial Number</span><strong>{{ sensor.serialNumber || '-' }}</strong></div>
                  <div><span>Terpasang Sejak</span><strong>{{ sensor.installedSince || '-' }}</strong></div>
                  <div><span>Besaran dan Satuan</span><strong>{{ sensor.measuredQuantityLabel }} ({{ sensor.unit }})</strong></div>
                  <div><span>Rentang Ukur</span><strong>{{ sensor.measurementRange || '-' }}</strong></div>
                  <div><span>Akurasi</span><strong>{{ sensor.accuracy || '-' }}</strong></div>
                  <div><span>Resolusi</span><strong>{{ sensor.resolution || '-' }}</strong></div>
                  <div><span>Titik Pemasangan</span><strong>{{ sensor.installationPoint || '-' }}</strong></div>
                  <div><span>Ketinggian dari Permukaan</span><strong>{{ sensor.heightAboveGroundCm ?? '-' }} cm</strong></div>
                  <div><span>Shielding/Pelindung</span><strong>{{ sensor.shielding || '-' }}</strong></div>
                  <div><span>Flag Kualitas</span><strong>{{ sensor.dataQualityFlagLabel || '-' }}</strong></div>
                  <div><span>Ketidakpastian</span><strong>{{ sensor.measurementUncertainty || '-' }}</strong></div>
                  <div>
                    <span>Kalibrasi Terakhir</span>
                    <strong v-if="sensor.latestCalibration && sensor.calibrationIsForCurrentUnit">{{ sensor.latestCalibration.calibrationDate }} (berlaku s/d {{ sensor.latestCalibration.expiryDate }})</strong>
                    <strong v-else-if="sensor.latestCalibration" class="calibration-gap">Belum sejak penggantian</strong>
                    <strong v-else class="calibration-gap">Belum pernah</strong>
                  </div>
                  <div class="span-2"><span>Prinsip Kerja</span><strong>{{ sensor.operatingPrinciple || '-' }}</strong></div>
                  <div class="span-2"><span>Karakteristik Kinerja</span><strong>{{ sensor.performanceCharacteristics || '-' }}</strong></div>
                  <div class="span-2"><span>Siting dan Exposure</span><strong>{{ sensor.sitingExposure || '-' }}</strong></div>
                  <div><span>Program Pengukuran</span><strong>{{ sensor.observationProgramme || '-' }}</strong></div>
                  <div><span>Waktu Observasi</span><strong>{{ sensor.observationTimes || '-' }}</strong></div>
                  <div><span>Observer</span><strong>{{ sensor.observer || '-' }}</strong></div>
                  <div><span>Metode Averaging</span><strong>{{ sensor.averagingMethod || '-' }}</strong></div>
                  <div class="span-2"><span>Metode/Algoritma Pemrosesan</span><strong>{{ sensor.dataProcessingMethod || '-' }}</strong></div>
                  <div class="span-2"><span>Penjelasan</span><strong>{{ sensor.description || '-' }}</strong></div>
                </div>
              </article>
              <p v-if="!measuringSensors.length" class="muted">Belum ada sensor pengukur.</p>
            </div>
          </div>
          <div v-if="supportDevices.length" class="info-card span-2">
            <h2>Perangkat Pendukung</h2>
            <div class="table-wrap">
              <table class="sensor-summary-table">
                <thead><tr><th>Perangkat</th><th>Jenis</th><th>Pabrikan/Model</th><th>Serial Number</th><th>IMEI</th><th>Status</th></tr></thead>
                <tbody>
                  <tr v-for="device in supportDevices" :key="device.id">
                    <td><strong>{{ device.name }}</strong><small v-if="device.description" class="cell-sub">{{ device.description }}</small></td>
                    <td>{{ device.sensorTypeLabel }}</td>
                    <td>{{ [device.manufacturer, device.model].filter(Boolean).join(' ') || '-' }}</td>
                    <td>{{ device.serialNumber || '-' }}</td>
                    <td>{{ device.imei || '-' }}</td>
                    <td><span class="status-pill" :class="device.status">{{ device.statusLabel }}</span></td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
          <div class="info-card">
            <h2>Parameter Akuisisi</h2>
            <dl class="detail-list">
              <div><dt>Interval Sampling</dt><dd>{{ data.asset.samplingIntervalSeconds || '-' }} detik</dd></div>
              <div><dt>Interval Pengiriman</dt><dd>{{ data.asset.transmissionIntervalMinutes || '-' }} menit</dd></div>
              <div><dt>Interval Kalibrasi</dt><dd>{{ data.asset.calibrationIntervalMonths || '-' }} bulan</dd></div>
            </dl>
          </div>
          <div class="info-card">
            <h2>Catu Daya dan Telemetri</h2>
            <dl class="detail-list">
              <div><dt>Sumber Daya</dt><dd>{{ data.asset.powerSourceLabel }}</dd></div>
              <div><dt>Provider</dt><dd>{{ data.asset.telemetryProviderLabel }}</dd></div>
              <div><dt>Komunikasi</dt><dd><div class="tag-list"><span v-for="method in data.asset.communicationMethodsDetailed" :key="method.value" class="data-tag">{{ method.label }}</span></div></dd></div>
            </dl>
          </div>
        </div>
      </div>

      <div class="tab-pane" :class="{ active: activeTab === 'wigos' }">
        <div class="wigos-summary">
          <div>
            <span>Elemen wajib terisi</span>
            <strong>{{ data.asset.wigosMetadata.requiredFilled }}/{{ data.asset.wigosMetadata.requiredTotal }}</strong>
            <div class="wigos-progress"><i :style="{ width: `${data.asset.wigosMetadata.percent}%` }" /></div>
          </div>
          <div>
            <span>Seluruh elemen terisi</span>
            <strong>{{ data.asset.wigosMetadata.allFilled }}/{{ data.asset.wigosMetadata.allTotal }}</strong>
          </div>
          <p class="muted">
            Mengacu {{ data.asset.wigosMetadata.standard }}. <b>M</b> wajib, <b>C</b> bersyarat (dihitung wajib bila
            syaratnya berlaku untuk aset ini), <b>O</b> opsional. Indikator ini menunjukkan kelengkapan pengisian, bukan
            sertifikasi WMO.
          </p>
        </div>
        <div v-if="data.asset.wigosMetadata.missingRequired.length" class="wigos-missing">
          <strong>Elemen wajib yang belum terisi:</strong> {{ data.asset.wigosMetadata.missingRequired.join(', ') }}
        </div>
        <div v-for="group in wigosCategories" :key="group.id" class="info-card wigos-category">
          <h2>{{ group.id }}. {{ group.label }}</h2>
          <div class="table-wrap">
            <table class="sensor-summary-table wigos-table">
              <thead><tr><th>ID</th><th>Elemen</th><th>Status</th><th>Nilai</th><th>Sumber</th></tr></thead>
              <tbody>
                <tr v-for="element in group.elements" :key="element.id" :class="{ 'wigos-empty': !element.filled && element.required }">
                  <td>{{ element.id }}</td>
                  <td><strong>{{ element.label }}</strong><small class="cell-sub">{{ element.name }}</small></td>
                  <td>
                    <span class="wigos-badge" :class="element.status">{{ element.status }}</span>
                    <small v-if="element.condition" class="cell-sub">{{ element.condition }}</small>
                  </td>
                  <td>
                    <span v-if="element.value">{{ element.value }}</span>
                    <span v-else-if="element.required" class="calibration-gap">Belum diisi</span>
                    <span v-else class="muted">-</span>
                  </td>
                  <td><small>{{ element.source }}</small></td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div class="tab-pane" :class="{ active: activeTab === 'status-history' }">
        <div class="panel-heading"><h2>Riwayat Aloptama Tidak Aktif</h2><span>{{ data.operationalStatusLogs.length }} kejadian</span></div>
        <div class="status-log-list">
          <article v-for="log in data.operationalStatusLogs" :key="log.id" class="status-log-item" :class="{ open: log.active }">
            <div class="status-log-date">
              <strong>{{ log.startedOn }}</strong>
              <span>{{ log.recoveredOn ? `Pulih ${log.recoveredOn}` : 'Masih berlangsung' }}</span>
            </div>
            <div>
              <header>
                <h3>{{ log.stationName }}</h3>
                <span class="status-pill" :class="log.active ? 'INACTIVE' : 'ACTIVE'">{{ log.active ? 'Belum Pulih' : 'Sudah Pulih' }}</span>
              </header>
              <p>{{ log.monitoringSystem }} | Status: {{ log.statuses.join(', ') }}</p>
              <dl class="status-log-meta">
                <div><dt>Hari tidak aktif</dt><dd>{{ log.durationDays }}</dd></div>
                <div><dt>Terakhir tidak aktif</dt><dd>{{ log.lastInactiveOn }}</dd></div>
                <div><dt>Performance terakhir</dt><dd>{{ log.availabilityPercent ?? '-' }}%</dd></div>
                <div><dt>Terdeteksi sistem</dt><dd>{{ formatDateTime(log.detectedAt) }}</dd></div>
              </dl>
            </div>
          </article>
          <p v-if="!data.operationalStatusLogs.length" class="muted">Belum ada riwayat tidak aktif yang tercatat sejak fitur log diaktifkan.</p>
        </div>
      </div>

      <div class="tab-pane" :class="{ active: activeTab === 'contacts' }">
        <div class="overview-grid">
          <div class="info-card">
            <h2>Penanggung Jawab Aset</h2>
            <dl class="detail-list">
              <div><dt>Nama/Unit</dt><dd>{{ data.asset.custodianName || '-' }}</dd></div>
              <div><dt>Email</dt><dd><a v-if="data.asset.custodianEmail" class="detail-link" :href="`mailto:${data.asset.custodianEmail}`">{{ data.asset.custodianEmail }}</a><span v-else>-</span></dd></div>
              <div><dt>Unit Pemilik</dt><dd>{{ data.asset.ownershipUnitLabel }}</dd></div>
            </dl>
          </div>
          <div class="info-card">
            <h2>Kontak Teknis</h2>
            <dl class="detail-list">
              <div><dt>Nama/Tim</dt><dd>{{ data.asset.technicalContactName || '-' }}</dd></div>
              <div><dt>Email</dt><dd><a v-if="data.asset.technicalContactEmail" class="detail-link" :href="`mailto:${data.asset.technicalContactEmail}`">{{ data.asset.technicalContactEmail }}</a><span v-else>-</span></dd></div>
              <div><dt>Telepon</dt><dd>{{ data.asset.technicalContactPhone || '-' }}</dd></div>
            </dl>
          </div>
          <div class="info-card span-2">
            <h2>Kontak Tambahan</h2>
            <div v-if="data.asset.contacts?.length" class="table-wrap">
              <table class="sensor-summary-table">
                <thead><tr><th>Nama</th><th>Peran</th><th>Telepon</th><th>Email</th><th>Organisasi/Area</th></tr></thead>
                <tbody>
                  <tr v-for="(contact, index) in data.asset.contacts" :key="index">
                    <td><strong>{{ contact.name }}</strong></td>
                    <td>{{ contact.role || '-' }}</td>
                    <td><a v-if="contact.phone" class="detail-link" :href="`tel:${contact.phone.replace(/[^+\d]/g, '')}`">{{ contact.phone }}</a><span v-else>-</span></td>
                    <td><a v-if="contact.email" class="detail-link" :href="`mailto:${contact.email}`">{{ contact.email }}</a><span v-else>-</span></td>
                    <td>{{ contact.organization || '-' }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p v-else class="muted">Belum ada kontak tambahan. Tambahkan melalui Edit Aset, tab Kontak &amp; Operasi.</p>
          </div>
          <div class="info-card span-2">
            <h2>Catatan Internal</h2>
            <p class="detail-description">{{ data.asset.notes || '-' }}</p>
          </div>
        </div>
      </div>

      <div class="tab-pane" :class="{ active: activeTab === 'maintenance' }">
        <div class="panel-heading"><h2>Riwayat Maintenance</h2><NuxtLink v-if="boleh('maintenance.ubah')" :to="`/maintenance/new?assetId=${data.asset.id}`">Tambah</NuxtLink></div>
        <div class="timeline">
          <article v-for="log in data.maintenance" :key="log.id" class="timeline-item">
            <time>{{ log.maintenanceDate }}</time>
            <div>
              <h3>{{ log.maintenanceTypeLabel }} Maintenance</h3>
              <p>Teknisi: {{ log.technicianLabel }} | Durasi: {{ log.durationHours || '-' }} jam</p>
              <p v-if="log.maintainedSensors?.length">Sensor: {{ log.maintainedSensors.map((sensor: any) => sensor.name).join(', ') }}</p>
              <ul><li v-for="item in log.checklistLabels" :key="item">{{ item }}</li></ul>
              <NuxtLink class="button ghost" :to="`/maintenance/${log.id}`"><ExternalLink />Lihat Detail</NuxtLink>
            </div>
          </article>
          <p v-if="!data.maintenance.length" class="muted">Belum ada maintenance.</p>
        </div>
      </div>

      <div class="tab-pane" :class="{ active: activeTab === 'calibration' }">
        <div class="panel-heading"><h2>Riwayat Kalibrasi</h2><NuxtLink v-if="boleh('kalibrasi.ubah')" :to="`/calibration/new?assetId=${data.asset.id}`">Tambah</NuxtLink></div>
        <div class="timeline">
          <article v-for="calibration in data.calibration" :key="calibration.id" class="timeline-item">
            <time>{{ calibration.calibrationDate }}</time>
            <div>
              <h3>{{ calibration.calibrationTypeLabel }}</h3>
              <p>{{ calibration.vendorLabel }} | {{ calibration.certificateNumber }}</p>
              <p v-if="calibration.calibratedSensors?.length">Sensor: {{ calibration.calibratedSensors.map((sensor: any) => sensor.name).join(', ') }}</p>
              <p v-if="calibration.calibratedSensorTypesDetailed?.length">Jenis Sensor: {{ calibration.calibratedSensorTypesDetailed.map((type: any) => type.label).join(', ') }}</p>
              <p>Berlaku sampai {{ calibration.expiryDate }} | <span class="status-pill" :class="calibration.status">{{ calibration.statusLabel }}</span></p>
              <NuxtLink class="button ghost" :to="`/calibration/${calibration.id}`"><ExternalLink />Lihat Detail</NuxtLink>
            </div>
          </article>
          <p v-if="!data.calibration.length" class="muted">Belum ada kalibrasi.</p>
        </div>
      </div>

      <div class="tab-pane" :class="{ active: activeTab === 'documents' }">
        <div class="panel-heading"><h2>Dokumen Aset</h2><NuxtLink v-if="boleh('dokumen.ubah')" to="/documents">Upload</NuxtLink></div>
        <div class="document-gallery">
          <a v-for="document in data.documents" :key="document.id" class="document-tile" :href="document.fileUrl" target="_blank" rel="noreferrer noopener">
            <span>{{ document.categoryLabel }}</span><DriveBadge :state="document.driveState" :error="document.driveError" /><strong>{{ document.title }}</strong><small><LinkedText :text="document.description" /></small>
          </a>
          <p v-if="!data.documents.length" class="muted">Belum ada dokumen.</p>
        </div>
      </div>

      <div class="tab-pane" :class="{ active: activeTab === 'photos' }">
        <div class="panel-heading"><h2>Foto Aset</h2></div>
        <div class="photo-gallery">
          <article v-for="photo in data.photos" :key="photo.id" class="photo-tile">
            <a class="photo-open-button" :href="photo.fileUrl" target="_blank" rel="noreferrer">
              <img :src="photo.fileUrl" :alt="photo.title" />
            </a>
          </article>
          <p v-if="!data.photos?.length" class="muted">Belum ada foto aset atau foto maintenance.</p>
        </div>
      </div>
    </section>
  </div>
</template>
