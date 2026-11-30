<script setup lang="ts">
import { X } from 'lucide-vue-next'

/**
 * Form penggunaan aloptama portable.
 * mode "pakai": catat penggunaan baru; "kembali": catat pengembalian penggunaan berjalan;
 * "ubah": sunting catatan (termasuk tanggal kembali).
 */
const props = defineProps<{ mode: 'pakai' | 'kembali' | 'ubah', portable: { id: string, code: string, name: string }, usage?: any | null }>()
const emit = defineEmits<{ cancel: [], saved: [] }>()

const { data: catalogs } = await useFetch<any>('/api/catalogs', OPSI_KATALOG)
const kondisiOptions = computed(() => (catalogs.value?.groups?.ASSET_CONDITION || []) as Array<{ value: string, label: string }>)
const provinsiOptions = computed(() => (catalogs.value?.groups?.PROVINCE || []) as Array<{ value: string, label: string }>)

const hariIni = () => new Date().toISOString().slice(0, 10)
const u = props.usage || {}
const form = reactive<Record<string, any>>({
  startDate: u.startDate || hariIni(),
  plannedEndDate: u.plannedEndDate || '',
  endDate: props.mode === 'kembali' ? hariIni() : u.endDate || '',
  location: u.location || '',
  province: u.province || '',
  latitude: u.latitude ?? '',
  longitude: u.longitude ?? '',
  activity: u.activity || '',
  responsiblePerson: u.responsiblePerson || '',
  contact: u.contact || '',
  notes: u.notes || '',
  returnCondition: u.returnCondition || (props.mode === 'kembali' ? 'GOOD' : ''),
  returnNotes: u.returnNotes || ''
})
const judul = computed(() => ({
  pakai: `Catat Penggunaan ${props.portable.code} · ${props.portable.name}`,
  kembali: `Pengembalian ${props.portable.code} · ${props.portable.name}`,
  ubah: `Ubah Penggunaan ${props.portable.code} · ${props.portable.name}`
})[props.mode])
const tampilKembali = computed(() => props.mode === 'kembali' || (props.mode === 'ubah' && form.endDate))

const saving = ref(false)
const error = ref('')
async function simpan() {
  saving.value = true
  error.value = ''
  try {
    const body = { ...form, assetId: props.portable.id }
    if (props.mode === 'pakai') await $fetch('/api/portable/usage', { method: 'POST', body })
    else await $fetch(`/api/portable/usage/${u.id}`, { method: 'PUT', body })
    emit('saved')
  } catch (e: any) {
    error.value = e?.data?.statusMessage || 'Penggunaan gagal disimpan.'
  } finally {
    saving.value = false
  }
}
const tanggal = (iso?: string | null) => iso ? new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium' }).format(new Date(`${iso}T00:00:00`)) : '-'
</script>

<template>
  <form class="form-panel uf-panel" @submit.prevent="simpan">
    <div class="panel-heading">
      <h2>{{ judul }}</h2>
      <button class="icon-button" type="button" title="Tutup" @click="emit('cancel')"><X /></button>
    </div>
    <div class="form-grid">
      <template v-if="mode !== 'kembali'">
        <label class="span-2"><span>Kegiatan / Keperluan</span><input v-model.trim="form.activity" required maxlength="500" placeholder="Contoh: Survei cuaca maritim Pelabuhan Benoa" /></label>
        <label><span>Lokasi Penggunaan</span><input v-model.trim="form.location" required maxlength="500" placeholder="Nama lokasi / kapal / pelabuhan" /></label>
        <label><span>Provinsi</span><select v-model="form.province"><option value="">-</option><option v-for="o in provinsiOptions" :key="o.value" :value="o.value">{{ o.label }}</option></select></label>
        <label><span>Lintang</span><input v-model="form.latitude" inputmode="decimal" placeholder="Opsional, mis. -8.75" /></label>
        <label><span>Bujur</span><input v-model="form.longitude" inputmode="decimal" placeholder="Opsional, mis. 115.21" /></label>
        <label><span>Penanggung Jawab</span><input v-model.trim="form.responsiblePerson" required maxlength="200" /></label>
        <label><span>Kontak</span><input v-model.trim="form.contact" maxlength="200" placeholder="Telepon / email" /></label>
        <label><span>Tanggal Mulai</span><input v-model="form.startDate" type="date" required /></label>
        <label><span>Rencana Selesai</span><input v-model="form.plannedEndDate" type="date" :min="form.startDate" /></label>
        <label v-if="mode === 'ubah'"><span>Tanggal Dikembalikan</span><input v-model="form.endDate" type="date" :min="form.startDate" /><small>Kosongkan bila masih digunakan.</small></label>
        <label class="span-2"><span>Catatan</span><textarea v-model.trim="form.notes" rows="2" maxlength="2000" /></label>
      </template>
      <template v-if="tampilKembali">
        <p v-if="mode === 'kembali'" class="span-2 muted">Digunakan sejak {{ tanggal(form.startDate) }} di {{ form.location }} untuk {{ form.activity }} (PJ {{ form.responsiblePerson }}).</p>
        <label v-if="mode === 'kembali'"><span>Tanggal Dikembalikan</span><input v-model="form.endDate" type="date" :min="form.startDate" required /></label>
        <label><span>Kondisi Saat Kembali</span><select v-model="form.returnCondition"><option value="">-</option><option v-for="o in kondisiOptions" :key="o.value" :value="o.value">{{ o.label }}</option></select></label>
        <label class="span-2"><span>Catatan Pengembalian</span><textarea v-model.trim="form.returnNotes" rows="2" maxlength="2000" placeholder="Kerusakan, kelengkapan, perlu maintenance/kalibrasi, dll." /></label>
      </template>
    </div>
    <p v-if="error" class="alert">{{ error }}</p>
    <div class="form-actions">
      <button class="button ghost" type="button" @click="emit('cancel')">Batal</button>
      <button class="button primary" type="submit" :disabled="saving"><span v-if="saving" class="putar" aria-hidden="true" />{{ saving ? 'Menyimpan...' : mode === 'kembali' ? 'Catat Pengembalian' : 'Simpan' }}</button>
    </div>
  </form>
</template>

<style scoped>
.uf-panel { width: 100%; margin-bottom: 16px; }
.uf-panel h2 { margin: 0; font-size: 18px; }
</style>
