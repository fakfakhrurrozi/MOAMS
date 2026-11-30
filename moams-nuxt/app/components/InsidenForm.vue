<script setup lang="ts">
import { AlertTriangle, CalendarDays, Crosshair, Save, X } from 'lucide-vue-next'
import { CoordinateParseError, formatDms, parseCoordinate } from '~~/shared/coordinate-parser'
import {
  BATAS, JENIS_KEJADIAN, SUMBER, VARIABEL, ZONA_WAKTU, formatWaktu, waktuLokalKeUtc, zonaWaktu
} from '~~/shared/insiden'

const props = defineProps<{
  /** Kasus yang diedit; kosong untuk kasus baru. */
  kasus?: Record<string, any> | null
  /** Isian awal kasus baru, mis. dari halaman Aloptama Terdekat. */
  awal?: Record<string, any> | null
}>()

const emit = defineEmits<{ tersimpan: [kasus: any]; batal: [] }>()
const { confirmDialog } = useConfirmDialog()

function isianAwal() {
  const k = props.kasus
  const a = props.awal || {}
  return {
    judul: k?.judul ?? a.judul ?? '',
    jenis: k?.jenis ?? a.jenis ?? JENIS_KEJADIAN[0],
    namaKapal: k?.namaKapal ?? a.namaKapal ?? '',
    referensi: k?.referensi ?? '',
    deskripsiLokasi: k?.deskripsiLokasi ?? '',
    catatan: k?.catatan ?? '',
    koordinat: k?.koordinatInput ?? a.koordinat ?? '',
    tanggal: k?.waktuInput?.tanggal ?? a.tanggal ?? '',
    jam: k?.waktuInput?.jam ?? a.jam ?? '',
    zonaInput: k?.waktuInput?.zona ?? a.zona ?? 'Asia/Jakarta',
    jendelaSebelumJam: k?.jendelaSebelumJam ?? BATAS.jendelaBawaanJam,
    jendelaSesudahJam: k?.jendelaSesudahJam ?? BATAS.jendelaBawaanJam,
    radiusKm: k?.radiusKm ?? BATAS.radiusBawaanKm,
    unitAngin: k?.unitAngin ?? 'knot',
    sumber: [...(k?.sumber ?? SUMBER.filter(s => s.aktif).map(s => s.kode))],
    variabel: [...(k?.variabel ?? VARIABEL.filter(v => v.bawaan).map(v => v.kode))]
  }
}

const form = reactive(isianAwal())
const awalSnapshot = snapshotForm(form)
const isDirty = computed(() => snapshotForm(form) !== awalSnapshot)

const koordinat = computed(() => {
  if (!form.koordinat.trim()) return null
  try {
    return { ok: true as const, ...parseCoordinate(form.koordinat) }
  } catch (error) {
    return { ok: false as const, error: error instanceof CoordinateParseError ? error.message : 'Koordinat tidak dapat dibaca.' }
  }
})
const titikPeta = computed(() => koordinat.value?.ok ? { lat: koordinat.value.latitude, lon: koordinat.value.longitude } : null)
const pilihDiPeta = ref(false)
function pilihTitik(lat: number, lon: number) {
  form.koordinat = `${lat.toFixed(5)}, ${lon.toFixed(5)}`
}

// Tanggal diketik sebagai dd/mm/yyyy (tidak bergantung pada bahasa browser); disimpan YYYY-MM-DD.
const isoKeTeks = (iso: string) => iso ? iso.split('-').reverse().join('/') : ''
const tanggalTeks = ref(isoKeTeks(form.tanggal))
function teksKeIso(teks: string) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(teks)
  if (!m) return ''
  const iso = `${m[3]}-${m[2]}-${m[1]}`
  const d = new Date(`${iso}T00:00:00Z`)
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : ''
}
function ketikTanggal(event: Event) {
  const input = event.target as HTMLInputElement
  const d = input.value.replace(/\D/g, '').slice(0, 8)
  const teks = d.slice(0, 2) + (d.length > 2 ? `/${d.slice(2, 4)}` : '') + (d.length > 4 ? `/${d.slice(4)}` : '')
  input.value = teks
  tanggalTeks.value = teks
  form.tanggal = teksKeIso(teks)
}
const tanggalSalah = computed(() => tanggalTeks.value.length === 10 && !form.tanggal)
const kalender = ref<HTMLInputElement>()
function bukaKalender() {
  try { kalender.value?.showPicker() } catch { kalender.value?.focus() }
}
function dariKalender(event: Event) {
  form.tanggal = (event.target as HTMLInputElement).value
  tanggalTeks.value = isoKeTeks(form.tanggal)
}

const waktuUtc = computed(() => waktuLokalKeUtc(form.tanggal, form.jam, form.zonaInput))
const jendela = computed(() => {
  if (!waktuUtc.value) return null
  const t = Date.parse(waktuUtc.value)
  return {
    mulai: new Date(t - Number(form.jendelaSebelumJam) * 3600_000).toISOString(),
    akhir: new Date(t + Number(form.jendelaSesudahJam) * 3600_000).toISOString()
  }
})

const menyimpan = ref(false)
const pesanGalat = ref('')

function toggle(list: string[], value: string) {
  const i = list.indexOf(value)
  if (i >= 0) list.splice(i, 1)
  else list.push(value)
}

async function simpan() {
  pesanGalat.value = ''
  if (!koordinat.value?.ok) { pesanGalat.value = koordinat.value?.error || 'Isi koordinat kejadian.'; return }
  if (!waktuUtc.value) { pesanGalat.value = 'Lengkapi tanggal dan jam kejadian.'; return }

  // Mengubah parameter kasus yang sudah punya hasil analisis tidak mengubah hasil
  // lama; analisis perlu dijalankan ulang. Hal ini disampaikan sebelum menyimpan.
  if (props.kasus) {
    const kunci = ['koordinat', 'tanggal', 'jam', 'zonaInput', 'jendelaSebelumJam', 'jendelaSesudahJam', 'radiusKm', 'sumber', 'variabel']
    const awal = JSON.parse(awalSnapshot)
    const ubahParameter = kunci.some(k => JSON.stringify((form as any)[k]) !== JSON.stringify(awal[k]))
    if (ubahParameter) {
      const ok = await confirmDialog({
        title: 'Simpan perubahan parameter?',
        message: 'Hasil analisis dan laporan yang sudah ada tetap memakai parameter lama. Jalankan analisis ulang setelah menyimpan agar hasil mengikuti parameter baru.',
        confirmLabel: 'Simpan',
        tone: 'warning'
      })
      if (!ok) return
    }
  }

  menyimpan.value = true
  try {
    const body = {
      judul: form.judul,
      jenis: form.jenis,
      namaKapal: form.namaKapal,
      referensi: form.referensi,
      deskripsiLokasi: form.deskripsiLokasi,
      catatan: form.catatan,
      koordinat: form.koordinat,
      waktuInput: { tanggal: form.tanggal, jam: form.jam, zona: form.zonaInput },
      jendelaSebelumJam: Number(form.jendelaSebelumJam),
      jendelaSesudahJam: Number(form.jendelaSesudahJam),
      radiusKm: Number(form.radiusKm),
      zonaTampilan: form.zonaInput,
      unitAngin: form.unitAngin,
      sumber: form.sumber,
      variabel: form.variabel
    }
    const hasil: any = props.kasus
      ? await $fetch<any>(`/api/insiden/${props.kasus.id}` as string, { method: 'PUT', body })
      : await $fetch('/api/insiden', { method: 'POST', body })
    emit('tersimpan', hasil.kasus)
  } catch (error: any) {
    pesanGalat.value = error?.data?.statusMessage || 'Kasus gagal disimpan.'
  } finally {
    menyimpan.value = false
  }
}

async function batal() {
  if (isDirty.value) {
    const ok = await confirmDialog({
      title: 'Buang isian?',
      message: 'Isian yang belum disimpan akan hilang.',
      confirmLabel: 'Buang',
      cancelLabel: 'Lanjut mengisi',
      tone: 'warning'
    })
    if (!ok) return
  }
  emit('batal')
}

defineExpose({ isDirty })
</script>

<template>
  <form class="form-panel insiden-form" @submit.prevent="simpan">
    <div class="insiden-form-grid">
      <div class="insiden-form-col">
        <h3>Identitas Kejadian</h3>
        <label><span>Judul kejadian *</span><input v-model="form.judul" maxlength="160" placeholder="Contoh: KM Sinar Bahari tenggelam di Selat Sunda" required /></label>
        <div class="insiden-two">
          <label><span>Jenis kejadian *</span>
            <select v-model="form.jenis"><option v-for="j in JENIS_KEJADIAN" :key="j">{{ j }}</option></select>
          </label>
          <label><span>Nama kapal</span><input v-model="form.namaKapal" maxlength="120" placeholder="Bila diketahui" /></label>
        </div>
        <label><span>Nomor referensi</span><input v-model="form.referensi" maxlength="80" placeholder="Nomor surat / laporan SAR (opsional)" /></label>

        <h3>Lokasi dan Waktu</h3>
        <label>
          <span>Koordinat kejadian *</span>
          <textarea v-model="form.koordinat" rows="2" spellcheck="false" placeholder="5°56'24&quot;S 106°00'00&quot;E atau -5.94, 106.00" />
          <small>Derajat-menit-detik, derajat-menit, atau desimal; bisa juga ditandai pada peta.</small>
        </label>
        <label><span>Deskripsi lokasi</span><input v-model="form.deskripsiLokasi" maxlength="200" placeholder="Contoh: ±1 NM dari dermaga 6 Pelabuhan Merak" /></label>
        <div v-if="koordinat" class="insiden-readout" :class="{ invalid: !koordinat.ok }">
          <template v-if="koordinat.ok">
            <strong>Terbaca sebagai</strong>
            <span>{{ formatDms(koordinat.latitude, 'lat') }} · {{ formatDms(koordinat.longitude, 'lon') }}</span>
            <p v-for="w in koordinat.warnings" :key="w"><AlertTriangle />{{ w }}</p>
          </template>
          <template v-else><strong>Belum dapat dibaca</strong><span>{{ koordinat.error }}</span></template>
        </div>
        <div class="insiden-three">
          <label><span>Tanggal (dd/mm/yyyy) *</span>
            <span class="insiden-tanggal">
              <input :value="tanggalTeks" inputmode="numeric" placeholder="dd/mm/yyyy" maxlength="10" required :class="{ invalid: tanggalSalah }" @input="ketikTanggal" />
              <button type="button" class="insiden-kalender" title="Pilih dari kalender" @click="bukaKalender"><CalendarDays /></button>
              <input ref="kalender" class="insiden-kalender-asli" type="date" tabindex="-1" aria-hidden="true" :value="form.tanggal" @change="dariKalender" />
            </span>
            <small v-if="tanggalSalah" class="insiden-galat">Tanggal tidak valid.</small>
          </label>
          <label><span>Jam *</span><input v-model="form.jam" type="time" required /></label>
          <label><span>Zona waktu *</span>
            <select v-model="form.zonaInput"><option v-for="z in ZONA_WAKTU" :key="z.value" :value="z.value">{{ z.label }}</option></select>
          </label>
        </div>
        <div v-if="waktuUtc" class="insiden-readout">
          <strong>Waktu kejadian dibaca sebagai</strong>
          <span>{{ formatWaktu(waktuUtc, form.zonaInput) }} = <b>{{ formatWaktu(waktuUtc, 'UTC') }}</b></span>
          <small>Zona ini dipakai juga untuk semua waktu di laporan dan grafik.</small>
        </div>
      </div>

      <div class="insiden-form-col">
        <div class="insiden-map">
          <ClientOnly>
            <NearestMap :target="titikPeta" :fixed="[]" :vaws="[]" :pick-enabled="pilihDiPeta" @pick="pilihTitik" @toggle-pick="pilihDiPeta = !pilihDiPeta" />
          </ClientOnly>
        </div>

        <h3>Parameter Analisis</h3>
        <div class="insiden-three">
          <label><span>Jam sebelum</span><input v-model.number="form.jendelaSebelumJam" type="number" min="0" :max="BATAS.jendelaMaksJam" step="1" /></label>
          <label><span>Jam sesudah</span><input v-model.number="form.jendelaSesudahJam" type="number" min="0" :max="BATAS.jendelaMaksJam" step="1" /></label>
          <label><span>Radius (km)</span><input v-model.number="form.radiusKm" type="number" min="1" :max="BATAS.radiusMaksKm" step="1" /></label>
        </div>
        <small v-if="jendela" class="muted">Data dicari {{ formatWaktu(jendela.mulai, form.zonaInput) }} – {{ formatWaktu(jendela.akhir, form.zonaInput) }}.</small>
        <div class="insiden-two">
          <label><span>Unit kecepatan angin</span>
            <select v-model="form.unitAngin"><option value="knot">knot</option><option value="ms">m/s</option></select>
          </label>
        </div>
      </div>
    </div>

    <div class="insiden-choices">
      <fieldset>
        <legend>Sumber data</legend>
        <label v-for="s in SUMBER" :key="s.kode" class="insiden-check" :class="{ disabled: !s.aktif }" :title="s.aktif ? s.keterangan : s.alasanNonaktif">
          <input type="checkbox" :checked="form.sumber.includes(s.kode)" :disabled="!s.aktif" @change="toggle(form.sumber, s.kode)" />
          <span><strong>{{ s.nama }}</strong><small>{{ s.aktif ? s.keterangan : `Belum tersedia — ${s.alasanNonaktif}` }}</small></span>
        </label>
      </fieldset>
      <fieldset>
        <legend>Variabel yang dianalisis</legend>
        <label v-for="v in VARIABEL" :key="v.kode" class="insiden-check">
          <input type="checkbox" :checked="form.variabel.includes(v.kode)" @change="toggle(form.variabel, v.kode)" />
          <span><strong>{{ v.nama }}</strong><small>{{ v.catatan || v.unit }}</small></span>
        </label>
      </fieldset>
    </div>

    <label class="insiden-notes"><span>Catatan</span><textarea v-model="form.catatan" rows="2" maxlength="2000" placeholder="Informasi awal kejadian, sumber laporan, dsb." /></label>

    <p v-if="pesanGalat" class="alert">{{ pesanGalat }}</p>
    <div class="form-actions">
      <button class="button primary" type="submit" :disabled="menyimpan"><span v-if="menyimpan" class="putar" aria-hidden="true" /><Save v-else />{{ menyimpan ? 'Menyimpan...' : kasus ? 'Simpan Perubahan' : 'Simpan Kasus' }}</button>
      <button class="button ghost" type="button" @click="batal"><X />Batal</button>
      <span class="muted insiden-hint"><Crosshair />Analisis dijalankan dari halaman kasus setelah disimpan.</span>
    </div>
  </form>
</template>

<style scoped>
.insiden-form { width: 100%; display: grid; gap: 14px; }
.insiden-form h3 { margin: 6px 0 0; font-size: 14px; color: var(--primary); }
.insiden-form label { display: grid; gap: 5px; }
.insiden-form label > span { font-size: 13px; font-weight: 700; }
.insiden-form small { color: var(--muted); font-size: 12px; }
.insiden-form-grid { display: grid; gap: 20px; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
.insiden-form-col { display: grid; gap: 10px; align-content: start; }
.insiden-tanggal { position: relative; display: block; }
.insiden-tanggal input:first-child { width: 100%; padding-right: 36px; }
.insiden-tanggal input.invalid { border-color: #dc2626; }
.insiden-kalender { position: absolute; top: 50%; right: 6px; display: grid; place-items: center; width: 26px; height: 26px; padding: 0; color: var(--th-text-2, #475569); background: none; border: 0; cursor: pointer; transform: translateY(-50%); }
.insiden-kalender svg { width: 16px; height: 16px; }
.insiden-kalender-asli { position: absolute; right: 0; bottom: 0; width: 1px; height: 1px; padding: 0; border: 0; opacity: 0; pointer-events: none; }
.insiden-galat { color: var(--th-danger-text, #b91c1c); }
.insiden-two { display: grid; gap: 10px; grid-template-columns: 1fr 1fr; }
.insiden-three { display: grid; gap: 10px; grid-template-columns: 1.2fr 1fr 1.3fr; }
.insiden-map { height: 320px; overflow: hidden; border: 1px solid var(--line); border-radius: 8px; }
.insiden-map :deep(.nearest-map-wrap) { min-height: 320px; }
.insiden-readout { display: grid; gap: 3px; padding: 9px 12px; font-size: 13px; background: var(--th-tint-ok, #f0fdf4); border: 1px solid var(--th-tint-ok-line, #bbf7d0); border-radius: 8px; }
.insiden-readout.invalid { background: var(--th-tint-danger, #fef2f2); border-color: var(--th-tint-danger-line, #fecaca); }
.insiden-readout p { display: flex; gap: 6px; margin: 2px 0 0; color: var(--th-warn-text, #b45309); }
.insiden-readout svg { width: 15px; height: 15px; flex: 0 0 auto; }
.insiden-choices { display: grid; gap: 14px; grid-template-columns: 1fr 1fr; }
.insiden-choices fieldset { display: grid; gap: 6px; margin: 0; padding: 12px; border: 1px solid var(--line); border-radius: 8px; }
.insiden-choices legend { padding: 0 6px; font-size: 13px; font-weight: 800; }
.insiden-check { display: flex !important; gap: 10px; align-items: flex-start; padding: 6px 4px; border-radius: 6px; cursor: pointer; }
.insiden-check:hover { background: var(--th-surface-2, #f8fafc); }
.insiden-check input { width: 16px; height: 16px; margin-top: 2px; flex: 0 0 auto; }
.insiden-check span { display: grid; gap: 2px; }
.insiden-check span strong { font-size: 13px; }
.insiden-check.disabled { cursor: not-allowed; opacity: 0.6; }
.insiden-notes { max-width: none; }
.insiden-hint { display: inline-flex; gap: 6px; align-items: center; font-size: 12px; }
.insiden-hint svg { width: 14px; height: 14px; }
@media (max-width: 1000px) {
  .insiden-form-grid, .insiden-choices { grid-template-columns: 1fr; }
}
@media (max-width: 560px) {
  .insiden-two, .insiden-three { grid-template-columns: 1fr; }
}
</style>
