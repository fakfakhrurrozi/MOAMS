<script setup lang="ts">
import { CheckCircle2, CopyCheck, DownloadCloud, Pencil, Plus, Power, PowerOff, Trash2, X } from 'lucide-vue-next'
import { TEMPLATE_SENSOR_FIELDS } from '~~/shared/sensor-template'

/**
 * Katalog Sensor (Master Data). Isian yang seragam untuk satu jenis sensor
 * diisi sekali di sini, lalu disalin ke Detail Alat aset: lewat dropdown saat
 * menambah sensor, atau sekaligus ke semua aset lewat "Terapkan ke aset".
 * Kolom kondisi lapangan (titik pemasangan, ketinggian, serial number, dll.)
 * tidak ada di sini karena diisi manual per lokasi.
 *
 * Formulir edit terbuka tepat di bawah baris yang diedit; baris itu ditandai
 * "Sedang diedit", dan setelah disimpan ditandai "Tersimpan" beserta isian
 * yang berubah.
 */
const props = defineProps<{ catalogs: any }>()

const { data: templates, refresh } = await useFetch<any[]>('/api/sensor-templates', { query: { includeInactive: '1' } })

const kosong = () => Object.fromEntries(TEMPLATE_SENSOR_FIELDS.map(field => [field, ''])) as Record<string, string>
const form = reactive<Record<string, string>>(kosong())
const original = ref<Record<string, string>>(kosong())
const editingId = ref('')
const showForm = ref(false)
const saving = ref(false)
const error = ref('')
const search = ref('')
const formRef = ref<any>(null)
// Baris yang baru disimpan disorot beberapa detik, lengkap dengan apa yang berubah.
const tersimpan = ref<{ id: string; pesan: string } | null>(null)
let timerTersimpan: ReturnType<typeof setTimeout> | undefined

const sensorTypeDefault = computed(() => (props.catalogs?.groups?.SENSOR_TYPE || []).find((item: any) => item.active)?.value || '')

const filtered = computed(() => {
  const kata = search.value.trim().toLowerCase()
  return (templates.value || []).filter(item => !kata || `${item.name} ${item.manufacturer} ${item.model} ${item.measuredQuantityLabel}`.toLowerCase().includes(kata))
})

const SPEK = ['measurementRange', 'accuracy', 'resolution', 'shielding', 'operatingPrinciple', 'performanceCharacteristics', 'sitingExposure', 'observationProgramme', 'observationTimes', 'averagingMethod', 'dataProcessingMethod', 'measurementUncertainty']
const jumlahSpek = (item: any) => SPEK.filter(field => String(item[field] || '').trim()).length

const formAktif = () => (Array.isArray(formRef.value) ? formRef.value[0] : formRef.value)
const daftarDiubah = (): string[] => formAktif()?.daftarDiubah || []

function gulirKe(selector: string, block: ScrollLogicalPosition = 'center') {
  nextTick(() => document.querySelector(selector)?.scrollIntoView({ behavior: 'smooth', block }))
}

const { confirmDialog } = useConfirmDialog()

async function buangPerubahanDitolak() {
  const ubah = showForm.value ? daftarDiubah() : []
  return ubah.length > 0 && !await confirmDialog({
    title: 'Buang perubahan katalog?',
    message: `Ada ${ubah.length} isian yang belum disimpan pada katalog "${original.value.name || 'baru'}".`,
    details: [`Isian yang diubah: ${ubah.join(', ')}.`],
    tone: 'danger',
    confirmLabel: 'Buang perubahan',
    cancelLabel: 'Lanjut mengedit'
  })
}

async function bukaBaru() {
  if (await buangPerubahanDitolak()) return
  Object.assign(form, kosong(), { sensorType: sensorTypeDefault.value })
  original.value = { ...form }
  editingId.value = ''
  showForm.value = true
  error.value = ''
  gulirKe('.sensor-catalog-form', 'start')
}

async function bukaEdit(item: any) {
  if (editingId.value === item.id) return
  if (await buangPerubahanDitolak()) return
  Object.assign(form, kosong(), Object.fromEntries(TEMPLATE_SENSOR_FIELDS.map(field => [field, item[field] || ''])))
  original.value = { ...form }
  editingId.value = item.id
  showForm.value = true
  error.value = ''
  tersimpan.value = null
  gulirKe(`[data-catalog-id="${item.id}"]`, 'start')
}

function tutupForm() {
  showForm.value = false
  editingId.value = ''
  error.value = ''
}

function tandaiTersimpan(id: string, pesan: string) {
  tersimpan.value = { id, pesan }
  clearTimeout(timerTersimpan)
  timerTersimpan = setTimeout(() => { tersimpan.value = null }, 10000)
  gulirKe(`[data-catalog-id="${id}"]`)
}

async function simpan() {
  const ubah = daftarDiubah()
  if (!await confirmDialog({
    title: editingId.value ? `Simpan perubahan katalog "${original.value.name}"?` : `Tambah katalog "${form.name}"?`,
    message: editingId.value
      ? 'Sensor aset yang sudah diisi dari katalog ini tidak ikut berubah. Gunakan Terapkan ke aset bila ingin menyamakannya.'
      : 'Katalog baru langsung muncul di dropdown Tambah dari Katalog Sensor pada Detail Alat.',
    details: ubah.length ? [`Isian yang diubah: ${ubah.join(', ')}.`] : [],
    tone: 'primary',
    confirmLabel: 'Ya, simpan',
    cancelLabel: 'Periksa lagi'
  })) return
  saving.value = true
  error.value = ''
  try {
    const body = { ...form }
    const berubah = daftarDiubah()
    const hasil: any = editingId.value
      ? await $fetch(`/api/sensor-templates/${editingId.value}`, { method: 'PUT', body })
      : await $fetch('/api/sensor-templates', { method: 'POST', body })
    const jam = new Intl.DateTimeFormat('id-ID', { timeStyle: 'short' }).format(new Date())
    const pesan = editingId.value
      ? `Tersimpan pukul ${jam}. Isian yang diubah: ${berubah.join(', ')}.`
      : `Katalog baru tersimpan pukul ${jam}.`
    tutupForm()
    search.value = ''
    await refresh()
    tandaiTersimpan(hasil.id, pesan)
  } catch (err: any) {
    error.value = err?.data?.statusMessage || 'Katalog sensor gagal disimpan.'
  } finally {
    saving.value = false
  }
}

async function toggle(item: any) {
  if (item.active && !await confirmDialog({
    title: `Nonaktifkan katalog "${item.name}"?`,
    message: 'Katalog tidak muncul lagi di dropdown Detail Alat. Sensor aset yang sudah diisi dari katalog ini tidak berubah.',
    tone: 'warning',
    confirmLabel: 'Nonaktifkan'
  })) return
  await $fetch(`/api/sensor-templates/${item.id}`, { method: 'PUT', body: { active: !item.active } })
  await refresh()
}

async function hapus(item: any) {
  if (!await confirmDialog({
    title: `Hapus katalog "${item.name}"?`,
    message: 'Katalog dihapus permanen. Sensor aset yang dulu diisi dari katalog ini tidak berubah.',
    details: [`Jenis sensor ini dipakai ${item.matchingSensorCount} sensor di ${item.matchingAssetCount} aset.`, 'Pilih Nonaktifkan bila hanya ingin menyembunyikannya.'],
    tone: 'danger',
    confirmLabel: 'Hapus katalog'
  })) return
  await $fetch(`/api/sensor-templates/${item.id}`, { method: 'DELETE' })
  if (editingId.value === item.id) tutupForm()
  await refresh()
}

// ---------------------------------------------------------------- terapkan ke aset
const terapkan = reactive({ item: null as any, mode: 'empty' as 'empty' | 'overwrite', preview: null as any, busy: false, hasil: '' })

async function hitungPratinjau() {
  terapkan.preview = await $fetch(`/api/sensor-templates/${terapkan.item.id}/apply`, { method: 'POST', body: { mode: terapkan.mode, preview: true } })
}

async function bukaTerapkan(item: any) {
  Object.assign(terapkan, { item, mode: 'empty', preview: null, busy: false, hasil: '' })
  await hitungPratinjau()
}

async function jalankanTerapkan() {
  terapkan.busy = true
  try {
    const hasil: any = await $fetch(`/api/sensor-templates/${terapkan.item.id}/apply`, { method: 'POST', body: { mode: terapkan.mode } })
    terapkan.hasil = hasil.saved
      ? `${hasil.sensorsChanged} sensor di ${hasil.assetsChanged} aset diisi dari katalog. Data sebelumnya sudah dicadangkan.`
      : 'Tidak ada sensor yang berubah.'
    await refresh()
  } catch (err: any) {
    terapkan.hasil = err?.data?.statusMessage || 'Gagal menerapkan katalog.'
  } finally {
    terapkan.busy = false
  }
}
watch(() => terapkan.mode, () => { if (terapkan.item) hitungPratinjau() })

// ---------------------------------------------------------------- ambil dari aset acuan
const { data: daftarAset } = useFetch<any[]>('/api/assets', { server: false, default: () => [] })
const asetAcuanOpsi = computed(() => (daftarAset.value || [])
  .slice()
  .sort((a: any, b: any) => `${a.category} ${a.name}`.localeCompare(`${b.category} ${b.name}`, 'id')))
const acuan = reactive({ open: false, assetId: '', mode: 'empty' as 'empty' | 'overwrite', applyToAssets: false, preview: null as any, busy: false, hasil: '', gagal: false })

async function hitungAcuan() {
  acuan.preview = null
  try {
    acuan.preview = await $fetch('/api/sensor-templates/from-asset', {
      method: 'POST', body: { assetId: acuan.assetId || undefined, mode: acuan.mode, applyToAssets: acuan.applyToAssets, preview: true }
    })
    if (!acuan.assetId) acuan.assetId = acuan.preview.asset.id
  } catch (err: any) {
    acuan.gagal = true
    acuan.hasil = err?.data?.statusMessage || 'Aset acuan tidak dapat dibaca.'
  }
}

async function bukaAcuan() {
  Object.assign(acuan, { open: true, assetId: '', mode: 'empty', applyToAssets: false, preview: null, busy: false, hasil: '', gagal: false })
  await hitungAcuan()
}

async function jalankanAcuan() {
  acuan.busy = true
  try {
    const hasil: any = await $fetch('/api/sensor-templates/from-asset', {
      method: 'POST', body: { assetId: acuan.assetId, mode: acuan.mode, applyToAssets: acuan.applyToAssets }
    })
    acuan.gagal = false
    acuan.hasil = hasil.saved
      ? `${hasil.created} katalog dibuat dan ${hasil.updated} katalog diperbarui dari ${hasil.asset.name}`
        + (acuan.applyToAssets ? `; ${hasil.sensorsChanged} sensor di ${hasil.assetsChanged} aset lain ikut diisi` : '')
        + '. Data sebelumnya sudah dicadangkan.'
      : 'Tidak ada yang berubah: katalog sudah sama dengan aset acuan.'
    await refresh()
  } catch (err: any) {
    acuan.gagal = true
    acuan.hasil = err?.data?.statusMessage || 'Gagal mengambil katalog dari aset acuan.'
  } finally {
    acuan.busy = false
  }
}
watch(() => [acuan.assetId, acuan.mode, acuan.applyToAssets], (baru, lama) => {
  if (acuan.open && !acuan.hasil && lama?.[0]) hitungAcuan()
})
</script>

<template>
  <div class="sensor-catalog">
    <div class="panel-heading">
      <h2>Katalog Sensor (Detail Alat)</h2>
      <div class="panel-heading-actions">
        <button class="button ghost" type="button" @click="bukaAcuan"><DownloadCloud />Ambil dari Aset Acuan</button>
        <button class="button primary" type="button" @click="bukaBaru"><Plus />Katalog Sensor</button>
      </div>
    </div>
    <p class="muted">
      Isi sekali untuk setiap jenis sensor. Di Detail Alat aset, pilih katalog dari dropdown dan semua isian ini langsung tersalin.
      Titik pemasangan, ketinggian, serial number, IMEI, status, flag kualitas, observer, dan penjelasan tetap diisi manual per lokasi.
    </p>

    <SensorCatalogForm
      v-if="showForm && !editingId"
      ref="formRef"
      :form="form" :original="original" :catalogs="catalogs" :editing="false" :saving="saving" :error="error"
      @submit="simpan" @cancel="tutupForm"
    />

    <div class="table-filters master-search">
      <input v-model="search" type="search" placeholder="Cari nama, pabrikan, model, atau besaran" />
      <span class="muted">{{ filtered.length }} dari {{ templates?.length || 0 }} katalog</span>
    </div>
    <div class="master-list">
      <template v-for="item in filtered" :key="item.id">
        <div
          :data-catalog-id="item.id"
          :class="['master-row sensor-catalog-row', { inactive: !item.active, editing: editingId === item.id, 'just-saved': tersimpan?.id === item.id }]"
        >
          <div>
            <strong>
              {{ item.name }}
              <span v-if="editingId === item.id" class="catalog-row-badge editing"><Pencil />Sedang diedit</span>
              <span v-else-if="tersimpan?.id === item.id" class="catalog-row-badge saved"><CheckCircle2 />Tersimpan</span>
            </strong>
            <small>{{ item.manufacturerLabel || item.manufacturer || 'Pabrikan belum diketahui' }} · {{ item.model || 'Model belum diketahui' }} · {{ item.measuredQuantityLabel }}</small>
            <small>Dipakai {{ item.matchingSensorCount }} sensor di {{ item.matchingAssetCount }} aset · spesifikasi terisi {{ jumlahSpek(item) }}/12</small>
            <small v-if="tersimpan?.id === item.id" class="catalog-saved-note">{{ tersimpan?.pesan }}</small>
          </div>
          <span class="status-pill" :class="item.active ? 'ACTIVE' : 'INACTIVE'">{{ item.active ? 'Aktif' : 'Nonaktif' }}</span>
          <div class="row-actions">
            <button class="icon-button" type="button" title="Terapkan ke aset" :disabled="!item.matchingSensorCount" @click="bukaTerapkan(item)"><CopyCheck /></button>
            <button class="icon-button" :class="{ active: editingId === item.id }" type="button" title="Edit katalog" @click="bukaEdit(item)"><Pencil /></button>
            <button class="icon-button" type="button" :title="item.active ? 'Nonaktifkan' : 'Aktifkan'" @click="toggle(item)"><PowerOff v-if="item.active" /><Power v-else /></button>
            <button class="icon-button danger-action" type="button" title="Hapus katalog" @click="hapus(item)"><Trash2 /></button>
          </div>
        </div>
        <SensorCatalogForm
          v-if="showForm && editingId === item.id"
          ref="formRef"
          :form="form" :original="original" :catalogs="catalogs" :editing="true" :saving="saving" :error="error"
          @submit="simpan" @cancel="tutupForm"
        />
      </template>
      <p v-if="!filtered.length" class="muted">Belum ada katalog sensor yang cocok.</p>
    </div>

    <Teleport to="body">
      <div v-if="terapkan.item" class="alert-modal-backdrop" @click.self="terapkan.item = null">
        <section class="alert-modal apply-template-modal" role="dialog" aria-modal="true">
          <header class="normal">
            <CopyCheck />
            <div><h2>Terapkan ke aset</h2><small>{{ terapkan.item.name }}</small></div>
            <button class="icon-button" type="button" title="Tutup" @click="terapkan.item = null"><X /></button>
          </header>
          <div class="alert-modal-body">
            <p>
              Isian katalog disalin ke semua sensor aset yang jenisnya sama (pabrikan, model, dan besaran sama; perangkat tanpa
              pabrikan dan model dicocokkan lewat namanya): <strong>{{ terapkan.item.matchingSensorCount }} sensor di {{ terapkan.item.matchingAssetCount }} aset</strong>.
              Titik pemasangan, ketinggian, serial number, dan isian manual lain tidak diubah. Mode timpa juga menyamakan nama/label sensor dengan katalog.
            </p>
            <label class="radio-option"><input v-model="terapkan.mode" type="radio" value="empty" /><span><strong>Isi kolom yang masih kosong saja</strong> (isian yang sudah ada di aset dipertahankan)</span></label>
            <label class="radio-option"><input v-model="terapkan.mode" type="radio" value="overwrite" /><span><strong>Timpa dengan isian katalog</strong> (samakan semua aset dengan katalog, termasuk nama/label sensor)</span></label>
            <p v-if="terapkan.preview" class="muted">Akan mengubah <strong>{{ terapkan.preview.sensorsChanged }}</strong> sensor di <strong>{{ terapkan.preview.assetsChanged }}</strong> aset.</p>
            <p v-if="terapkan.hasil" class="success-alert">{{ terapkan.hasil }}</p>
          </div>
          <footer>
            <button class="button ghost" type="button" @click="terapkan.item = null">Tutup</button>
            <button class="button primary" type="button" :disabled="terapkan.busy || !terapkan.preview?.sensorsChanged || Boolean(terapkan.hasil)" @click="jalankanTerapkan">
              <span v-if="terapkan.busy" class="putar" aria-hidden="true" /><CopyCheck v-else />{{ terapkan.busy ? 'Menerapkan...' : 'Terapkan' }}
            </button>
          </footer>
        </section>
      </div>

      <div v-if="acuan.open" class="alert-modal-backdrop" @click.self="acuan.open = false">
        <section class="alert-modal apply-template-modal catalog-reference-modal" role="dialog" aria-modal="true">
          <header class="normal">
            <DownloadCloud />
            <div><h2>Ambil dari Aset Acuan</h2><small>Katalog disamakan dengan sensor di aset acuan</small></div>
            <button class="icon-button" type="button" title="Tutup" @click="acuan.open = false"><X /></button>
          </header>
          <div class="alert-modal-body">
            <p>
              Setiap sensor di aset acuan menjadi satu katalog, dengan nama dan isian persis seperti di aset itu.
              Lengkapi Detail Alat aset acuan (mis. MAWS Bajoe) lebih dulu, lalu ambil ke katalog di sini.
            </p>
            <label><span>Aset acuan</span>
              <select v-model="acuan.assetId" :disabled="Boolean(acuan.hasil)">
                <option v-for="item in asetAcuanOpsi" :key="item.id" :value="item.id">{{ item.code }} · {{ item.name }}</option>
              </select>
            </label>
            <label class="radio-option"><input v-model="acuan.mode" type="radio" value="empty" :disabled="Boolean(acuan.hasil)" /><span><strong>Isi kolom katalog yang masih kosong saja</strong> (isian katalog yang sudah ada dipertahankan)</span></label>
            <label class="radio-option"><input v-model="acuan.mode" type="radio" value="overwrite" :disabled="Boolean(acuan.hasil)" /><span><strong>Samakan katalog persis dengan aset acuan</strong> (isian katalog ditimpa)</span></label>
            <label class="radio-option"><input v-model="acuan.applyToAssets" type="checkbox" :disabled="Boolean(acuan.hasil)" /><span><strong>Sekaligus isi sensor sejenis di aset lain</strong> (hanya kolom yang masih kosong; titik pemasangan, ketinggian, serial number, dan isian manual lain tidak diubah)</span></label>
            <div v-if="acuan.preview && !acuan.hasil" class="catalog-reference-preview">
              <p class="muted">
                Dari <strong>{{ acuan.preview.asset.name }}</strong>: <strong>{{ acuan.preview.created }}</strong> katalog baru,
                <strong>{{ acuan.preview.updated }}</strong> diperbarui, {{ acuan.preview.unchanged }} sudah sama<span v-if="acuan.applyToAssets">;
                  <strong>{{ acuan.preview.sensorsChanged }}</strong> sensor di <strong>{{ acuan.preview.assetsChanged }}</strong> aset lain ikut diisi</span>.
              </p>
              <ul>
                <li v-for="row in acuan.preview.rincian" :key="row.id" :class="row.action">
                  <span>{{ row.action === 'created' ? 'Baru' : row.action === 'updated' ? 'Diperbarui' : 'Sudah sama' }}</span>{{ row.name }}
                </li>
              </ul>
            </div>
            <p v-else-if="!acuan.hasil" class="muted"><span class="putar" aria-hidden="true" />Menghitung...</p>
            <p v-if="acuan.hasil" :class="acuan.gagal ? 'alert' : 'success-alert'">{{ acuan.hasil }}</p>
          </div>
          <footer>
            <button class="button ghost" type="button" @click="acuan.open = false">Tutup</button>
            <button
              class="button primary" type="button"
              :disabled="acuan.busy || Boolean(acuan.hasil) || !acuan.preview || !(acuan.preview.created || acuan.preview.updated || acuan.preview.sensorsChanged)"
              @click="jalankanAcuan"
            >
              <span v-if="acuan.busy" class="putar" aria-hidden="true" /><DownloadCloud v-else />{{ acuan.busy ? 'Memproses...' : 'Ambil ke Katalog' }}
            </button>
          </footer>
        </section>
      </div>
    </Teleport>
  </div>
</template>
