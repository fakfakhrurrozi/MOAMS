<script setup lang="ts">
import { Save, X } from 'lucide-vue-next'
import { TEMPLATE_SENSOR_FIELDS } from '~~/shared/sensor-template'

/**
 * Formulir satu Katalog Sensor. Isian yang berbeda dari yang tersimpan diberi
 * tanda "diubah" dan jumlahnya tampil di samping tombol Simpan, agar jelas
 * apa saja yang akan tersimpan.
 */
const props = defineProps<{
  form: Record<string, string>
  original: Record<string, string>
  catalogs: any
  editing: boolean
  saving: boolean
  error: string
}>()
const emit = defineEmits<{ submit: []; cancel: [] }>()

const opsi = (group: string, parentValue?: string) => (props.catalogs?.groups?.[group] || [])
  .filter((item: any) => item.active && (parentValue === undefined || item.parentValue === parentValue))
  .map((item: any) => ({ value: item.value, label: item.label, unit: item.metadata?.unit }))
const withStored = (options: any[], value?: string) => !value || options.some(item => item.value === value) ? options : [...options, { value, label: `${value} (di luar master data)` }]
const sensorTypeOptions = computed(() => withStored(opsi('SENSOR_TYPE'), props.form.sensorType))
const quantityOptions = computed(() => opsi('MEASURED_QUANTITY'))
const manufacturerOptions = computed(() => withStored(opsi('MANUFACTURER'), props.form.manufacturer))
const modelOptions = computed(() => withStored(opsi('MODEL', props.form.manufacturer || undefined), props.form.model))
const satuan = computed(() => quantityOptions.value.find((item: any) => item.value === props.form.measuredQuantity)?.unit || '-')

const LABEL: Record<string, string> = {
  name: 'Nama/Label Sensor', sensorType: 'Jenis Sensor', measuredQuantity: 'Besaran yang Diukur', manufacturer: 'Pabrikan',
  model: 'Model', measurementRange: 'Rentang Ukur', accuracy: 'Akurasi', resolution: 'Resolusi', shielding: 'Shielding/Pelindung',
  measurementUncertainty: 'Ketidakpastian Pengukuran', operatingPrinciple: 'Prinsip Kerja', performanceCharacteristics: 'Karakteristik Kinerja',
  sitingExposure: 'Siting dan Exposure', observationProgramme: 'Program Pengukuran', observationTimes: 'Waktu Observasi',
  averagingMethod: 'Metode Averaging', dataProcessingMethod: 'Metode dan Algoritma Pemrosesan'
}
const diubah = (field: string) => props.editing && String(props.form[field] ?? '').trim() !== String(props.original[field] ?? '').trim()
const daftarDiubah = computed(() => TEMPLATE_SENSOR_FIELDS.filter(field => diubah(field)).map(field => LABEL[field]))
defineExpose({ daftarDiubah })

const { confirmDialog } = useConfirmDialog()

async function batal() {
  if (daftarDiubah.value.length && !await confirmDialog({
    title: 'Buang perubahan katalog?',
    message: `Ada ${daftarDiubah.value.length} isian yang diubah dan belum disimpan.`,
    details: [`Isian yang diubah: ${daftarDiubah.value.join(', ')}.`],
    tone: 'danger',
    confirmLabel: 'Buang perubahan',
    cancelLabel: 'Lanjut mengedit'
  })) return
  emit('cancel')
}
</script>

<template>
  <section class="sensor-editor-item sensor-catalog-form" :class="{ editing }">
    <div class="sensor-editor-title">
      <strong>{{ editing ? `Mengedit katalog: ${original.name}` : 'Katalog sensor baru' }}</strong>
      <button class="icon-button" type="button" title="Tutup" @click="batal"><X /></button>
    </div>
    <form class="form-grid sensor-form-grid" @submit.prevent="emit('submit')">
      <label :class="{ changed: diubah('name') }"><span>Nama/Label Sensor</span><input v-model.trim="form.name" required maxlength="200" placeholder="Contoh: Ventus Ultrasonic Wind Sensor (Kecepatan Angin)" /></label>
      <label :class="{ changed: diubah('sensorType') }"><span>Jenis Sensor</span><select v-model="form.sensorType" required><option v-for="option in sensorTypeOptions" :key="option.value" :value="option.value">{{ option.label }}</option></select></label>
      <label :class="{ changed: diubah('measuredQuantity') }"><span>Besaran yang Diukur</span><select v-model="form.measuredQuantity"><option value="">Tidak ada (perangkat pendukung)</option><option v-for="option in quantityOptions" :key="option.value" :value="option.value">{{ option.label }}</option></select></label>
      <label><span>Satuan</span><input :value="satuan" readonly /></label>
      <label :class="{ changed: diubah('manufacturer') }"><span>Pabrikan Sensor</span><select v-model="form.manufacturer"><option value="">Belum diketahui</option><option v-for="option in manufacturerOptions" :key="option.value" :value="option.value">{{ option.label }}</option></select></label>
      <label :class="{ changed: diubah('model') }"><span>Model Sensor</span><select v-model="form.model"><option value="">Belum diketahui</option><option v-for="option in modelOptions" :key="option.value" :value="option.value">{{ option.label }}</option></select></label>
      <label :class="{ changed: diubah('measurementRange') }"><span>Rentang Ukur</span><input v-model.trim="form.measurementRange" maxlength="500" placeholder="Contoh: 0-60 m/s" /></label>
      <label :class="{ changed: diubah('accuracy') }"><span>Akurasi</span><input v-model.trim="form.accuracy" maxlength="500" placeholder="Contoh: ±0,3 m/s" /></label>
      <label :class="{ changed: diubah('resolution') }"><span>Resolusi</span><input v-model.trim="form.resolution" maxlength="500" placeholder="Contoh: 0,1 m/s" /></label>
      <label :class="{ changed: diubah('shielding') }"><span>Shielding/Pelindung</span><input v-model.trim="form.shielding" maxlength="500" placeholder="Contoh: Radiation shield" /></label>
      <label :class="{ changed: diubah('measurementUncertainty') }"><span>Ketidakpastian Pengukuran</span><input v-model.trim="form.measurementUncertainty" maxlength="500" placeholder="Contoh: +/-0,2 C (k=2)" /></label>
      <span />
      <label class="span-2" :class="{ changed: diubah('operatingPrinciple') }"><span>Prinsip Kerja</span><textarea v-model.trim="form.operatingPrinciple" rows="4" maxlength="10000" /></label>
      <label class="span-2" :class="{ changed: diubah('performanceCharacteristics') }"><span>Karakteristik Kinerja</span><textarea v-model.trim="form.performanceCharacteristics" rows="4" maxlength="10000" placeholder="Stabilitas, response time, drift, atau karakteristik lain" /></label>
      <label class="span-2" :class="{ changed: diubah('sitingExposure') }"><span>Siting dan Exposure</span><textarea v-model.trim="form.sitingExposure" rows="4" maxlength="10000" placeholder="Orientasi, exposure, dan kondisi pemasangan" /></label>
      <label :class="{ changed: diubah('observationProgramme') }"><span>Program Pengukuran</span><input v-model.trim="form.observationProgramme" maxlength="1000" placeholder="Kontinu, periodik, atau event-based" /></label>
      <label :class="{ changed: diubah('observationTimes') }"><span>Waktu Observasi</span><input v-model.trim="form.observationTimes" maxlength="1000" placeholder="Contoh: kontinu 24 jam" /></label>
      <label :class="{ changed: diubah('averagingMethod') }"><span>Metode Averaging</span><input v-model.trim="form.averagingMethod" maxlength="2000" placeholder="Contoh: rata-rata 10 menit" /></label>
      <label class="span-2" :class="{ changed: diubah('dataProcessingMethod') }"><span>Metode dan Algoritma Pemrosesan</span><textarea v-model.trim="form.dataProcessingMethod" rows="3" maxlength="10000" /></label>
      <div class="form-actions span-2">
        <button class="button primary" type="submit" :disabled="saving || (editing && !daftarDiubah.length)"><span v-if="saving" class="putar" aria-hidden="true" /><Save v-else />{{ saving ? 'Menyimpan...' : 'Simpan Katalog' }}</button>
        <button class="button ghost" type="button" @click="batal"><X />Batal</button>
        <span v-if="editing" class="catalog-change-count" :class="{ none: !daftarDiubah.length }">
          {{ daftarDiubah.length ? `${daftarDiubah.length} isian diubah: ${daftarDiubah.join(', ')}` : 'Belum ada isian yang diubah' }}
        </span>
      </div>
    </form>
    <p v-if="error" class="alert">{{ error }}</p>
  </section>
</template>
