<script setup lang="ts">
import { ImagePlus, Plus, Trash2, X } from 'lucide-vue-next'

/**
 * Form aloptama portable (tambah/ubah). Datanya tetap disimpan sebagai aset dengan
 * `portable: true` (agar maintenance dan kalibrasi memakai modul yang sama), tetapi diisi
 * dan ditampilkan hanya di halaman Aloptama Portable.
 */
const props = defineProps<{ initial?: any | null }>()
const emit = defineEmits<{ cancel: [], saved: [id: string] }>()

const { data: catalogs } = await useFetch<any>('/api/catalogs', OPSI_KATALOG)
const grup = (nama: string) => (catalogs.value?.groups?.[nama] || []) as Array<{ value: string, label: string, parentValue?: string }>

const awal = props.initial
const form = reactive<Record<string, any>>({
  code: awal?.code || '',
  name: awal?.name || '',
  category: awal?.category || (grup('ASSET_CATEGORY').some(i => i.value === 'MAWS') ? 'MAWS' : grup('ASSET_CATEGORY')[0]?.value) || '',
  assetType: awal?.assetType || '',
  vendor: awal?.vendor || '',
  model: awal?.model || '',
  serialNumber: awal?.serialNumber && awal.serialNumber !== '-' ? awal.serialNumber : '',
  inventoryNumber: awal?.inventoryNumber && awal.inventoryNumber !== '-' ? awal.inventoryNumber : '',
  procurementYear: awal?.procurementYear || new Date().getFullYear(),
  status: awal?.status || 'ACTIVE',
  condition: awal?.condition || 'GOOD',
  ownershipUnit: awal?.ownershipUnit || 'PUSMETMAR',
  siteName: awal?.siteName || '',
  province: awal?.province || '',
  regency: awal?.regency || '',
  calibrationIntervalMonths: awal?.calibrationIntervalMonths || 12,
  description: awal?.description || '',
  notes: awal?.notes || ''
})
// Sensor: baris ringkas; field sensor lain yang sudah ada dipertahankan saat menyimpan.
const sensors = ref<any[]>((awal?.sensors?.length ? awal.sensors : [{}]).map((s: any) => ({
  ...s, name: s.name || '', sensorType: s.sensorType || '', measuredQuantity: s.measuredQuantity || '',
  manufacturer: s.manufacturer || '', model: s.model || '', serialNumber: s.serialNumber || ''
})))
function tambahSensor() {
  sensors.value.push({ name: '', sensorType: '', measuredQuantity: '', manufacturer: '', model: '', serialNumber: '' })
}
const foto = ref<File[]>([])
const pratinjau = ref<Array<{ file: File, url: string }>>([])
watch(foto, (daftar) => {
  pratinjau.value.forEach(p => URL.revokeObjectURL(p.url))
  pratinjau.value = daftar.map(file => ({ file, url: URL.createObjectURL(file) }))
})
onBeforeUnmount(() => pratinjau.value.forEach(p => URL.revokeObjectURL(p.url)))
function pilihFoto(event: Event) {
  const input = event.target as HTMLInputElement
  foto.value = [...foto.value, ...Array.from(input.files || [])].slice(0, 12)
  input.value = ''
}

const jenisAlat = computed(() => grup('ASSET_TYPE').filter(item => item.parentValue === form.category))
const modelAlat = computed(() => grup('MODEL').filter(item => item.parentValue === form.vendor))
const kabupaten = computed(() => grup('REGENCY').filter(item => item.parentValue === form.province))
watch(() => form.category, () => {
  if (!jenisAlat.value.some(i => i.value === form.assetType)) form.assetType = jenisAlat.value[0]?.value || ''
}, { immediate: true })
watch(() => form.vendor, () => { if (form.model && !modelAlat.value.some(i => i.value === form.model)) form.model = '' })
watch(() => form.province, () => { if (form.regency && !kabupaten.value.some(i => i.value === form.regency)) form.regency = '' })

const saving = ref(false)
const error = ref('')
async function simpan() {
  saving.value = true
  error.value = ''
  try {
    const body = {
      ...form,
      portable: true,
      serialNumber: form.serialNumber || '-',
      inventoryNumber: form.inventoryNumber || '-',
      // Status sensor baru diisi server (OPERATIONAL); sensor lama mempertahankan statusnya.
      sensors: sensors.value.map(s => ({ ...s }))
    }
    const hasil: any = awal?.id
      ? await $fetch(`/api/assets/${awal.id}`, { method: 'PUT', body })
      : await $fetch('/api/assets', { method: 'POST', body })
    const id = hasil.id || awal?.id
    if (foto.value.length) {
      try {
        await unggahFotoPortable(id, foto.value)
      } catch (e: any) {
        // Data alat sudah tersimpan; foto dapat diunggah ulang dari halaman detail.
        alert(`Data tersimpan, tetapi foto gagal diunggah: ${e?.data?.statusMessage || e?.message || 'galat'}. Unggah ulang dari halaman detail.`)
      }
    }
    emit('saved', id)
  } catch (e: any) {
    error.value = e?.data?.statusMessage || 'Aloptama portable gagal disimpan.'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <form class="form-panel pf-panel" @submit.prevent="simpan">
    <div class="panel-heading">
      <h2>{{ awal?.id ? `Ubah ${awal.code}` : 'Tambah Aloptama Portable' }}</h2>
      <button class="icon-button" type="button" title="Tutup" @click="emit('cancel')"><X /></button>
    </div>

    <h3 class="pf-sub">Identitas</h3>
    <div class="form-grid">
      <label><span>Nama Alat</span><input v-model.trim="form.name" required maxlength="200" placeholder="Contoh: AWS Portable Survei 1" /></label>
      <label><span>Kode</span><input v-model.trim="form.code" maxlength="60" placeholder="Kosongkan agar dibuat otomatis (PRT-001)" /></label>
      <label><span>Kategori</span><select v-model="form.category" required><option v-for="o in grup('ASSET_CATEGORY')" :key="o.value" :value="o.value">{{ o.label }}</option></select></label>
      <label><span>Jenis Alat</span><select v-model="form.assetType" required><option v-for="o in jenisAlat" :key="o.value" :value="o.value">{{ o.label }}</option></select></label>
      <label><span>Pabrikan</span><select v-model="form.vendor" required><option value="" disabled>Pilih pabrikan</option><option v-for="o in grup('MANUFACTURER')" :key="o.value" :value="o.value">{{ o.label }}</option></select></label>
      <label><span>Model</span><select v-model="form.model" required><option value="" disabled>Pilih model</option><option v-for="o in modelAlat" :key="o.value" :value="o.value">{{ o.label }}</option></select></label>
      <label><span>Serial Number</span><input v-model.trim="form.serialNumber" maxlength="200" placeholder="Kosong = -" /></label>
      <label><span>Nomor Inventaris</span><input v-model.trim="form.inventoryNumber" maxlength="200" placeholder="Kosong = -" /></label>
      <label><span>Tahun Pengadaan</span><input v-model.number="form.procurementYear" type="number" min="1980" :max="new Date().getFullYear() + 1" /></label>
      <label><span>Status Operasional</span><select v-model="form.status"><option v-for="o in grup('ASSET_STATUS')" :key="o.value" :value="o.value">{{ o.label }}</option></select></label>
      <label><span>Kondisi Fisik</span><select v-model="form.condition"><option v-for="o in grup('ASSET_CONDITION')" :key="o.value" :value="o.value">{{ o.label }}</option></select></label>
      <label><span>Interval Kalibrasi (bulan)</span><input v-model.number="form.calibrationIntervalMonths" type="number" min="1" max="120" /></label>
    </div>

    <h3 class="pf-sub">Penyimpanan / Basis</h3>
    <div class="form-grid">
      <label><span>Unit Pemilik</span><select v-model="form.ownershipUnit"><option v-for="o in grup('OWNERSHIP_UNIT')" :key="o.value" :value="o.value">{{ o.label }}</option></select></label>
      <label><span>Tempat Penyimpanan</span><input v-model.trim="form.siteName" maxlength="300" placeholder="Contoh: Gudang Pusat Jakarta" /></label>
      <label><span>Provinsi</span><select v-model="form.province"><option value="">-</option><option v-for="o in grup('PROVINCE')" :key="o.value" :value="o.value">{{ o.label }}</option></select></label>
      <label><span>Kabupaten/Kota</span><select v-model="form.regency" :disabled="!form.province"><option value="">-</option><option v-for="o in kabupaten" :key="o.value" :value="o.value">{{ o.label }}</option></select></label>
    </div>

    <div class="panel-heading pf-sub-baris">
      <h3 class="pf-sub">Sensor</h3>
      <button class="button ghost compact" type="button" @click="tambahSensor"><Plus />Sensor</button>
    </div>
    <div v-for="(s, i) in sensors" :key="s.id || i" class="pf-sensor">
      <label><span>Nama Sensor</span><input v-model.trim="s.name" required minlength="2" maxlength="200" placeholder="Contoh: Anemometer" /></label>
      <label><span>Jenis Sensor</span><select v-model="s.sensorType" required><option value="" disabled>Pilih</option><option v-for="o in grup('SENSOR_TYPE')" :key="o.value" :value="o.value">{{ o.label }}</option></select></label>
      <label><span>Besaran</span><select v-model="s.measuredQuantity"><option value="">-</option><option v-for="o in grup('MEASURED_QUANTITY')" :key="o.value" :value="o.value">{{ o.label }}</option></select></label>
      <label><span>Model Sensor</span><input v-model.trim="s.model" maxlength="200" /></label>
      <label><span>Serial Number</span><input v-model.trim="s.serialNumber" maxlength="200" /></label>
      <button class="icon-button danger-action" type="button" title="Hapus sensor" :disabled="sensors.length === 1" @click="sensors.splice(i, 1)"><Trash2 /></button>
    </div>

    <h3 class="pf-sub">Keterangan</h3>
    <div class="form-grid">
      <label class="span-2"><span>Deskripsi Alat</span><textarea v-model.trim="form.description" rows="3" maxlength="5000" placeholder="Fungsi, kelengkapan (tripod, logger, baterai), cara angkut, dll." /></label>
      <label class="span-2"><span>Catatan</span><textarea v-model.trim="form.notes" rows="2" maxlength="5000" /></label>
    </div>

    <template v-if="!awal?.id">
      <h3 class="pf-sub">Foto Alat</h3>
      <div class="pf-foto">
        <figure v-for="(p, i) in pratinjau" :key="p.url">
          <img :src="p.url" :alt="p.file.name" />
          <button class="icon-button" type="button" title="Batalkan foto ini" @click="foto.splice(i, 1)"><X /></button>
          <figcaption v-if="i === 0">Foto utama</figcaption>
        </figure>
        <label class="pf-foto-tambah">
          <ImagePlus /><span>Tambah foto</span><small>JPG/PNG/WEBP, diperkecil otomatis</small>
          <input type="file" accept="image/*" multiple @change="pilihFoto" />
        </label>
      </div>
    </template>

    <p v-if="error" class="alert">{{ error }}</p>
    <div class="form-actions">
      <button class="button ghost" type="button" @click="emit('cancel')">Batal</button>
      <button class="button primary" type="submit" :disabled="saving"><span v-if="saving" class="putar" aria-hidden="true" />{{ saving ? 'Menyimpan...' : 'Simpan' }}</button>
    </div>
  </form>
</template>

<style scoped>
.pf-panel { width: 100%; margin-bottom: 16px; }
.pf-panel h2 { margin: 0; font-size: 18px; }
.pf-sub { margin: 16px 0 8px; font-size: 15px; }
.pf-sub-baris { margin-top: 8px; }
.pf-sub-baris .pf-sub { margin: 0; }
.pf-sensor { display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr) auto; gap: 8px; align-items: end; margin-bottom: 8px; }
.pf-foto { display: flex; flex-wrap: wrap; gap: 10px; }
.pf-foto figure { position: relative; width: 120px; height: 120px; margin: 0; overflow: hidden; border: 1px solid var(--line); border-radius: 8px; }
.pf-foto img { width: 100%; height: 100%; object-fit: cover; }
.pf-foto figure .icon-button { position: absolute; top: 4px; right: 4px; width: 30px; height: 30px; min-height: 30px; background: var(--th-surface-glass, rgba(255, 255, 255, 0.9)); }
.pf-foto figcaption { position: absolute; bottom: 0; left: 0; right: 0; padding: 2px 6px; color: #fff; font-size: 11px; font-weight: 700; background: rgba(0, 68, 130, 0.8); }
.pf-foto-tambah { position: relative; display: grid; width: 120px; height: 120px; place-content: center; justify-items: center; gap: 2px; padding: 6px; color: var(--primary); text-align: center; border: 2px dashed var(--th-tint-info-line, #b6d7f5); border-radius: 8px; cursor: pointer; }
.pf-foto-tambah svg { width: 24px; height: 24px; }
.pf-foto-tambah span { font-size: 13px; font-weight: 700; }
.pf-foto-tambah small { color: var(--muted); font-size: 10.5px; line-height: 1.2; }
.pf-foto-tambah input { position: absolute; width: 1px; height: 1px; opacity: 0; }
@media (max-width: 900px) {
  .pf-sensor { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); padding: 10px; border: 1px solid var(--line); border-radius: 8px; }
  .pf-sensor > label:first-child { grid-column: 1 / -1; }
}
</style>
