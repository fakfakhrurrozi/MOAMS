<script setup lang="ts">
import { ArrowLeft, Save } from 'lucide-vue-next'
import { punyaIzin } from '~~/shared/peran'
const { user, loadUser } = useAuthSession()
await loadUser()

// Katalog ditunggu di level halaman. Tanpa ini nilai bawaan formulir (jenis
// alat, model, negara asal, kabupaten) masih kosong saat server merender dan
// baru terisi di peramban, sehingga hasil hidrasinya tidak cocok.
await useFetch('/api/catalogs', OPSI_KATALOG)
if (!punyaIzin(user.value?.role, 'aset.ubah')) {
  await navigateTo('/assets')
}
// Tautan lama "Tambah Portable": portable kini ditambahkan di halaman Aloptama Portable.
if (useRoute().query.portable === '1') await navigateTo('/portable?baru=1', { replace: true })

const route = useRoute()
const form = reactive<Record<string, any>>({
  name: '',
  assetType: 'Automatic Weather Station',
  category: 'MAWS',
  vendor: 'Vaisala',
  model: 'AWS310',
  serialNumber: '-',
  code: '',
  inventoryNumber: '-',
  wigosId: '',
  description: '',
  manufacturerCountry: '',
  manufacturerWebsite: '',
  procurementYear: new Date().getFullYear(),
  installationDate: new Date().toISOString().slice(0, 10),
  status: 'ACTIVE',
  condition: 'GOOD',
  criticality: 'IMPORTANT',
  ownershipUnit: 'PUSMETMAR',
  networkOperatingAuthority: 'Badan Meteorologi, Klimatologi, dan Geofisika',
  networkType: 'MARINE_METEOROLOGICAL',
  networkPurpose: 'Observasi meteorologi maritim dan pemantauan kondisi lingkungan laut.',
  operatingEnvironment: 'COASTAL',
  siteName: '',
  province: 'DKI Jakarta',
  regency: 'Jakarta Utara',
  latitude: -6.1048,
  longitude: 106.8806,
  elevationMeters: 0,
  stationAdministrativeInfo: '',
  surroundingsDescription: '',
  obstaclesDescription: '',
  instrumentLayout: '',
  cablingDescription: '',
  climatologicalDescription: '',
  measuredQuantities: ['AIR_TEMPERATURE', 'RELATIVE_HUMIDITY', 'AIR_PRESSURE', 'WIND_SPEED', 'WIND_DIRECTION', 'PRECIPITATION'],
  sensors: [{
    id: crypto.randomUUID(), name: '', sensorType: 'Thermometer', manufacturer: '', model: '',
    serialNumber: '', measuredQuantity: 'AIR_TEMPERATURE', measurementRange: '', accuracy: '', resolution: '',
    installationPoint: '', operatingPrinciple: '', performanceCharacteristics: '', sitingExposure: '', shielding: '',
    heightAboveGroundCm: undefined, observationProgramme: '', observationTimes: '', observer: '', averagingMethod: '',
    dataProcessingMethod: '', dataQualityFlag: 'NOT_EVALUATED', measurementUncertainty: '', status: 'OPERATIONAL', description: ''
  }],
  samplingIntervalSeconds: 60,
  transmissionIntervalMinutes: 10,
  powerSource: 'GRID_SOLAR',
  communicationMethods: ['GSM'],
  telemetryProvider: 'BMKG_NETWORK',
  ipRating: 'IP66',
  firmwareVersion: '',
  calibrationIntervalMonths: 12,
  custodianName: 'Pusat Meteorologi Maritim',
  custodianEmail: '',
  technicalContactName: 'Tim Teknis Maritim',
  technicalContactEmail: '',
  technicalContactPhone: '',
  contacts: [],
  applicationAreas: [],
  stationType: 'landFixed',
  samplingStrategy: 'continuous',
  referenceTime: 'UTC',
  programmeAffiliation: 'Jaringan Observasi Meteorologi Maritim BMKG',
  notes: ''
})

const saving = ref(false)
const formFields = ref<{
  uploadQueuedPks: (assetId: string) => Promise<string[]>
  attachPendingPks: () => Promise<string>
  pksPending: () => { tambah: string[]; hapus: string[]; adaIsian: boolean }
} | null>(null)
const { confirmDialog } = useConfirmDialog()
const { catalogLabel } = useSystemCatalogs()
const errorMessage = ref('')
const activeSection = ref('overview')
const formSections = [
  { value: 'overview', label: 'Data Dasar' },
  { value: 'equipment', label: 'Detail Alat' },
  { value: 'monitoring', label: 'Koneksi Monitoring' },
  { value: 'contacts', label: 'Kontak & Operasi' },
  { value: 'wigos', label: 'Kelengkapan Metadata' }
]

// Keluar lewat Kembali, menu, atau tombol kembali peramban saat formulir sudah
// diisi meminta konfirmasi agar isian tidak hilang tanpa sengaja.
const snapshotAwal = ref('')
onMounted(() => nextTick(() => nextTick(() => { snapshotAwal.value = snapshotForm(form) })))
const { izinkanKeluar, jagaLagi } = useUnsavedChangesGuard(
  () => Boolean(snapshotAwal.value) && snapshotForm(form) !== snapshotAwal.value,
  'Isian aset baru yang belum disimpan akan hilang.'
)

async function save() {
  errorMessage.value = ''
  // Berkas/tautan PKS yang belum diklik "Lampirkan" ikut diantrekan.
  const pksGalat = await formFields.value?.attachPendingPks()
  if (pksGalat) {
    activeSection.value = 'overview'
    errorMessage.value = `Aset belum disimpan: ${pksGalat}`
    return
  }
  const pks = formFields.value?.pksPending?.()
  if (!await confirmDialog({
    title: 'Simpan aset baru?',
    message: `${form.name || '(nama belum diisi)'} akan ditambahkan ke Asset Registry.`,
    details: [
      `Kode Aset: ${form.code || 'dibuat otomatis'} · Kategori: ${catalogLabel('ASSET_CATEGORY', form.category)}`,
      `Lokasi: ${[form.siteName, form.regency, form.province].filter(Boolean).join(', ') || '-'}`,
      `${(form.sensors || []).length} sensor di Detail Alat${(form.contacts || []).length ? `, ${form.contacts.length} kontak tambahan` : ''}`,
      pks?.tambah.length ? `Dokumen PKS: ${pks.tambah.join(', ')}` : ''
    ].filter(Boolean),
    tone: 'primary',
    confirmLabel: 'Ya, simpan',
    cancelLabel: 'Periksa lagi'
  })) return
  saving.value = true
  try {
    const asset = await $fetch<any>('/api/assets', { method: 'POST', body: form })
    izinkanKeluar()
    // Lampiran PKS yang dipilih sebelum aset tersimpan diunggah sekarang.
    const gagal = await formFields.value?.uploadQueuedPks(asset.id)
    await navigateTo({ path: `/assets/${asset.id}`, query: gagal?.length ? { pksGagal: gagal.length } : {} })
  } catch (error: any) {
    errorMessage.value = error?.data?.statusMessage || 'Aset gagal disimpan.'
    jagaLagi()
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <section class="section-header">
    <div>
      <h1>Tambah Aset</h1>
      <p>Metadata alat observasi maritim.</p>
    </div>
  </section>

  <form class="form-panel asset-form-panel" novalidate @submit.prevent="save">
    <div class="tab-strip asset-form-tabs" role="tablist">
      <button v-for="section in formSections" :key="section.value" type="button" role="tab" :aria-selected="activeSection === section.value" :class="{ active: activeSection === section.value }" @click="activeSection = section.value">
        {{ section.label }}
      </button>
    </div>
    <AssetFormFields ref="formFields" :form="form" :active-section="activeSection" is-new />
    <p v-if="errorMessage" class="alert">{{ errorMessage }}</p>
    <div class="form-actions">
      <button class="button primary" type="submit" :disabled="saving"><span v-if="saving" class="putar" aria-hidden="true" /><Save v-else />{{ saving ? 'Menyimpan...' : 'Simpan Aset' }}</button>
      <NuxtLink class="button ghost" to="/assets"><ArrowLeft />Kembali</NuxtLink>
    </div>
  </form>
</template>
