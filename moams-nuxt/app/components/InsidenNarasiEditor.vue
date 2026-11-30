<script setup lang="ts">
import { ArrowLeft, CheckCircle2, Download, Eye, FileText, PencilLine, RefreshCw, RotateCcw } from 'lucide-vue-next'

/**
 * Penyusun laporan dalam tiga langkah:
 *  1. Analis memilih aloptama dan lintasan satelit yang diplot dan dinarasikan.
 *  2. Pratinjau DOCX: per subbab tampil plotnya lalu teks analisis yang dapat
 *     diedit (urutan sama dengan DOCX). Editan disimpan otomatis sebagai draft.
 *  3. DOCX dibuat sebagai versi Draft, diunduh untuk diperiksa, lalu disahkan FINAL.
 * Satu baris = satu bullet; **teks** dicetak tebal.
 */
const props = defineProps<{
  runId: string
  nomorRun: number
  bolehUbah: boolean
  layananSiap: boolean
  /** Versi laporan yang dibuat dari run ini (urut dari yang lama). */
  versi: any[]
  /** Id versi yang sedang disahkan oleh halaman induk. */
  mengesahkan?: string
}>()
const emit = defineEmits<{ dibuat: [laporan: any]; sahkan: [laporan: any] }>()
const { confirmDialog } = useConfirmDialog()

const NAMA_INDUK: Record<string, string> = {
  VAWS: 'VAWS', MAWS: 'MAWS', 'HF Radar Array': 'HF_RADAR_ARRAY', 'HF Radar Monopoles': 'HF_RADAR_MONOPOLES', 'Radar X-Band': 'XBAND', SATELIT: 'COPERNICUS_L3'
}

const memuat = ref(true)
const galat = ref('')
const pesan = ref('')
const bawaan = ref<any>(null)
const sumber = ref<string[]>([])
const tahap = ref<'pilih' | 'pratinjau' | 'selesai'>('pilih')
const form = reactive({
  narasi: {} as Record<string, string>,
  shipName: '',
  deskripsiLokasi: '',
  namaAnalis: '',
  waktuAcuanMenit: 60,
  catatanAnalis: '',
  /** Aloptama dan lintasan satelit yang diplot dan dinarasikan, per sumber. */
  pilihan: {} as Record<string, string[]>
})
const snapshot = ref('')
const berubah = computed(() => JSON.stringify(form) !== snapshot.value)

const keTeks = (baris?: string[]) => (baris || []).join('\n')
const keBaris = (teks: string) => teks.split('\n').map(b => b.trim()).filter(Boolean)

async function muat() {
  memuat.value = true
  galat.value = ''
  gambar.value = []
  try {
    const r = await $fetch<any>(`/api/insiden/run/${props.runId}/narasi`)
    bawaan.value = r.bawaan
    sumber.value = r.sumber || []
    const d = r.draft
    const n = r.bawaan?.narasi || {}
    form.narasi = Object.fromEntries(Object.keys(n).map(k => [k, keTeks(d?.narasi?.[k] ?? n[k])]))
    form.shipName = d?.isian?.Ship_Name || ''
    form.deskripsiLokasi = d?.isian?.Accident_Location_Desc || ''
    form.namaAnalis = d?.namaAnalis || r.bawaan?.isian?.Analyst_Name || ''
    form.waktuAcuanMenit = d?.waktuAcuanMenit || 60
    form.catatanAnalis = d?.catatanAnalis || ''
    form.pilihan = pilihanDariKandidat(r.bawaan?.kandidat)
    parameterTerapan.value = parameterSekarang()
    snapshot.value = JSON.stringify(form)
    // Run baru berhenti di pemilihan aloptama. Draft yang belum dijadikan DOCX dibuka di
    // pratinjau; bila DOCX sudah dibuat dan narasinya tidak berubah lagi, langsung langkah 3.
    const v = versiTerakhir.value
    if (d && v && (!d.diubahPada || d.diubahPada <= v.dibuatPada)) tahap.value = 'selesai'
    else if (d) {
      tahap.value = 'pratinjau'
      if (props.layananSiap) muatGambar()
    } else tahap.value = 'pilih'
  } catch (e: any) {
    galat.value = e?.data?.statusMessage || 'Narasi laporan gagal dimuat.'
  } finally {
    memuat.value = false
  }
}

// Bagian ditampilkan sesuai sumber yang diminta; nomor mengikuti urutan template.
const daftarBagian = computed(() => {
  const semua = (bawaan.value?.bagian || []) as Array<{ kunci: string; induk: string; judul: string }>
  const tampil = semua.filter((b) => { const kode = NAMA_INDUK[b.induk]; return !kode || sumber.value.includes(kode) })
  const nomorInduk: Record<string, number> = {}
  const nomorAnak: Record<string, number> = {}
  let n = 0
  return tampil.map((b) => {
    const baru = !nomorInduk[b.induk]
    if (baru) { nomorInduk[b.induk] = ++n; nomorAnak[b.induk] = 0 }
    const anak = b.judul ? (nomorAnak[b.induk] = (nomorAnak[b.induk] ?? 0) + 1) : 0
    return {
      ...b,
      judulInduk: baru ? `${nomorInduk[b.induk]}. ${b.induk}` : '',
      judulAnak: b.judul ? `${nomorInduk[b.induk]}.${anak} ${b.judul}` : ''
    }
  })
})

// Tabel lintasan satelit (bila total lintasan altimeter + scatterometer > 1); nomor melanjutkan Tabel 1 ringkasan.
const tabelSatelit = computed(() => {
  const t = bawaan.value?.tabel || {}
  let nomor = t.ringkasan ? 1 : 0
  return (['satelit'] as const).filter(k => t[k]?.baris?.length).map(k => ({ kunci: k, data: t[k], nomor: ++nomor }))
})

// ------------------------------------------------------------ Langkah 1: pilihan
const KELOMPOK: Record<string, { nama: string; sumber: string; maks: number }> = {
  VAWS: { nama: 'Kapal VAWS', sumber: 'VAWS', maks: 5 },
  // MAWS mencakup stasiun AWS Maritim (kode AWSM-).
  MAWS: { nama: 'Stasiun MAWS', sumber: 'MAWS', maks: 5 },
  SAT_SWH: { nama: 'Lintasan altimeter (tinggi gelombang)', sumber: 'COPERNICUS_L3', maks: 3 },
  SAT_ANGIN: { nama: 'Lintasan scatterometer (angin)', sumber: 'COPERNICUS_L3', maks: 3 },
  HF_RADAR_ARRAY: { nama: 'HF Radar Array', sumber: 'HF_RADAR_ARRAY', maks: 5 },
  HF_RADAR_MONOPOLES: { nama: 'HF Radar Monopoles', sumber: 'HF_RADAR_MONOPOLES', maks: 5 },
  XBAND: { nama: 'Radar X-Band', sumber: 'XBAND', maks: 5 }
}
const RADAR = ['HF_RADAR_ARRAY', 'HF_RADAR_MONOPOLES', 'XBAND']
const daftarKandidat = computed(() => Object.entries(bawaan.value?.kandidat || {})
  .filter(([s, daftar]: any) => KELOMPOK[s] && sumber.value.includes(KELOMPOK[s].sumber) && daftar.length) as Array<[string, any[]]>)
const kandidatStasiun = computed(() => daftarKandidat.value.filter(([s]) => !s.startsWith('SAT_') && !RADAR.includes(s)))
const kandidatRadar = computed(() => daftarKandidat.value.filter(([s]) => RADAR.includes(s)))
// Sumber radar yang dipilih pada kasus tetapi tidak punya data arus lolos QC di dalam radius.
const radarKosong = computed(() => RADAR.filter(s => sumber.value.includes(s) && !kandidatRadar.value.some(([k]) => k === s)).map(s => KELOMPOK[s]!.nama))
const kandidatSatelit = computed(() => daftarKandidat.value.filter(([s]) => s.startsWith('SAT_')))

function pilihanDariKandidat(kandidat: Record<string, any[]> | undefined) {
  return Object.fromEntries(Object.entries(kandidat || {}).map(([s, daftar]) => [s, daftar.filter(k => k.terpilih).map(k => k.id)]))
}

function togglePilihan(s: string, id: string) {
  const daftar = form.pilihan[s] || (form.pilihan[s] = [])
  const i = daftar.indexOf(id)
  if (i >= 0) daftar.splice(i, 1)
  else if (daftar.length < (KELOMPOK[s]?.maks || 5)) daftar.push(id)
}

const jamTeks = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toLocaleString('id-ID')} jam`

// Narasi otomatis bergantung pada pilihan dan waktu acuan; bila keduanya berubah, teks disusun ulang.
const parameterSekarang = () => JSON.stringify({ pilihan: form.pilihan, waktuAcuanMenit: form.waktuAcuanMenit })
const parameterTerapan = ref('')

const menerapkan = ref(false)
/** Menyusun ulang teks otomatis; bagian yang sudah diedit analis tidak diganti. */
async function terapkanPilihan() {
  const lama = bawaan.value?.narasi || {}
  const r = await $fetch<any>(`/api/insiden/run/${props.runId}/narasi`, {
    method: 'POST', body: { pilihan: form.pilihan, waktuAcuanMenit: form.waktuAcuanMenit }
  })
  const baru = r.bawaan?.narasi || {}
  let tetap = 0
  for (const k of Object.keys(baru)) {
    if (form.narasi[k] === undefined || form.narasi[k] === keTeks(lama[k])) form.narasi[k] = keTeks(baru[k])
    else if (form.narasi[k] !== keTeks(baru[k])) tetap++
  }
  bawaan.value = r.bawaan
  form.pilihan = pilihanDariKandidat(r.bawaan?.kandidat)
  parameterTerapan.value = parameterSekarang()
  return tetap
}

// ------------------------------------------------------------ Langkah 2: pratinjau DOCX
const gambar = ref<Array<{ bagian: string; keterangan: string; png: string }>>([])
const memuatGambar = ref(false)
async function muatGambar() {
  memuatGambar.value = true
  try {
    const r = await $fetch<any>(`/api/insiden/run/${props.runId}/pratinjau`, { method: 'POST', body: isiKiriman() })
    gambar.value = r.gambar || []
  } catch (e: any) {
    galat.value = e?.data?.statusMessage || 'Plot pratinjau gagal dibuat.'
  } finally {
    memuatGambar.value = false
  }
}

/** Gambar per bagian dengan nomor urut seperti di DOCX. */
const gambarBagian = computed(() => {
  const keluar: Record<string, Array<{ nomor: number; keterangan: string; png: string }>> = {}
  let nomor = 0
  for (const b of daftarBagian.value) {
    keluar[b.kunci] = gambar.value.filter(g => g.bagian === b.kunci).map(g => ({ ...g, nomor: ++nomor }))
  }
  return keluar
})

const menyiapkan = ref(false)
async function kePratinjau() {
  menyiapkan.value = true
  galat.value = ''
  pesan.value = ''
  try {
    if (parameterSekarang() !== parameterTerapan.value) {
      const tetap = await terapkanPilihan()
      if (tetap) pesan.value = `Teks otomatis disusun ulang sesuai pilihan; ${tetap} bagian yang sudah Anda edit tidak diubah.`
    }
    tahap.value = 'pratinjau'
    simpanOtomatis()
    await muatGambar()
  } catch (e: any) {
    galat.value = e?.data?.statusMessage || 'Pratinjau DOCX gagal disiapkan.'
  } finally {
    menyiapkan.value = false
  }
}

function kePilihan() {
  pesan.value = ''
  galat.value = ''
  tahap.value = 'pilih'
}

/** Dari langkah 3 kembali mengedit; DOCX berikutnya menjadi versi baru. */
function editLagi() {
  pesan.value = ''
  galat.value = ''
  tahap.value = 'pratinjau'
  if (!gambar.value.length && props.layananSiap) muatGambar()
}

const versiTerakhir = computed(() => props.versi?.length ? props.versi[props.versi.length - 1] : null)

// Tinggi kotak teks mengikuti panjang isi (±95 karakter per baris tampilan).
const barisTeks = (teks?: string) => Math.max(3, (teks || '').split('\n').reduce((n, b) => n + Math.max(1, Math.ceil(b.length / 95)), 0) + 1)

const diedit = (kunci: string) => form.narasi[kunci] !== keTeks(bawaan.value?.narasi?.[kunci])

async function kembalikan(kunci: string) {
  if (!await confirmDialog({ title: 'Kembalikan ke teks otomatis?', message: 'Editan pada bagian ini akan diganti teks yang disusun dari hasil analisis.', confirmLabel: 'Kembalikan', tone: 'warning' })) return
  form.narasi[kunci] = keTeks(bawaan.value?.narasi?.[kunci])
}

function isiKiriman() {
  return {
    narasi: Object.fromEntries(Object.entries(form.narasi).map(([k, v]) => [k, keBaris(v)])),
    isian: {
      ...(form.shipName.trim() ? { Ship_Name: form.shipName.trim() } : {}),
      ...(form.deskripsiLokasi.trim() ? { Accident_Location_Desc: form.deskripsiLokasi.trim() } : {})
    },
    namaAnalis: form.namaAnalis,
    waktuAcuanMenit: Number(form.waktuAcuanMenit),
    catatanAnalis: form.catatanAnalis,
    pilihan: form.pilihan
  }
}

// ------------------------------------------------------------ Simpan otomatis
// Editan di pratinjau disimpan sendiri sebagai draft (±2 detik setelah berhenti mengetik).
const statusSimpan = ref<'' | 'menyimpan' | 'tersimpan' | 'gagal'>('')
const waktuSimpan = ref('')
let timerSimpan: ReturnType<typeof setTimeout> | null = null

async function simpanOtomatis() {
  if (timerSimpan) { clearTimeout(timerSimpan); timerSimpan = null }
  if (!props.bolehUbah) return
  const isi = JSON.stringify(form)
  statusSimpan.value = 'menyimpan'
  try {
    await $fetch(`/api/insiden/run/${props.runId}/narasi`, { method: 'PUT', body: isiKiriman() })
    snapshot.value = isi
    statusSimpan.value = 'tersimpan'
    waktuSimpan.value = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
  } catch {
    statusSimpan.value = 'gagal'
  }
}

watch(form, () => {
  if (tahap.value !== 'pratinjau' || !props.bolehUbah || !berubah.value) return
  if (timerSimpan) clearTimeout(timerSimpan)
  timerSimpan = setTimeout(simpanOtomatis, 2000)
}, { deep: true })
onBeforeUnmount(() => { if (timerSimpan) clearTimeout(timerSimpan) })

const membuat = ref(false)
async function buatDocx() {
  membuat.value = true
  pesan.value = ''
  galat.value = ''
  if (timerSimpan) { clearTimeout(timerSimpan); timerSimpan = null }
  try {
    const r = await $fetch<any>(`/api/insiden/run/${props.runId}/laporan`, { method: 'POST', body: isiKiriman() })
    snapshot.value = JSON.stringify(form)
    tahap.value = 'selesai'
    emit('dibuat', r.laporan)
  } catch (e: any) {
    galat.value = e?.data?.statusMessage || 'Laporan gagal dibuat.'
  } finally {
    membuat.value = false
  }
}

// Dipasang setelah semua state dideklarasikan karena muat() langsung berjalan.
watch(() => props.runId, muat, { immediate: true })

// Peringatan saat meninggalkan halaman dengan editan narasi yang belum disimpan.
useUnsavedChangesGuard(() => props.bolehUbah && berubah.value, 'Editan narasi laporan yang belum disimpan akan hilang.')

defineExpose({ berubah })
</script>

<template>
  <div class="narasi-editor">
    <div v-if="memuat" class="skel-halaman" role="status" aria-label="Menyusun narasi dari hasil analisis">
      <p class="muted"><span class="putar" aria-hidden="true" />Menyusun narasi dari hasil analisis...</p>
      <div class="skel-tombol"><SkeletonBlok w="120px" h="26px" r="999px" /><SkeletonBlok w="150px" h="26px" r="999px" /><SkeletonBlok w="140px" h="26px" r="999px" /></div>
      <div class="skel-form"><div v-for="n in 4" :key="n" class="skel-field"><SkeletonBlok w="40%" h="10px" /><SkeletonBlok h="38px" r="8px" /></div></div>
      <div class="skel-dua"><div class="skel-panel"><SkeletonBlok v-for="n in 4" :key="n" h="14px" /></div><div class="skel-panel"><SkeletonBlok v-for="n in 4" :key="n" h="14px" /></div></div>
    </div>
    <p v-else-if="galat && !bawaan" class="alert">{{ galat }}</p>
    <template v-else-if="bawaan">
      <ol class="narasi-langkah">
        <li :class="{ aktif: tahap === 'pilih' }"><b>1</b> Pilih aloptama</li>
        <li :class="{ aktif: tahap === 'pratinjau' }"><b>2</b> Pratinjau &amp; edit DOCX</li>
        <li :class="{ aktif: tahap === 'selesai' }"><b>3</b> Buat DOCX &amp; sahkan</li>
      </ol>

      <!-- Langkah 1 -->
      <template v-if="tahap === 'pilih'">
        <p class="muted narasi-intro">
          Analisis Run #{{ nomorRun }} selesai. Pilih aloptama dan lintasan satelit yang akan diplot dan dinarasikan, lalu klik
          <strong>Pratinjau DOCX</strong>. Pilihan bawaan sudah dicentang otomatis.
        </p>

        <div class="narasi-isian">
          <label><span>Nama kapal (judul laporan)</span><input v-model="form.shipName" :placeholder="bawaan.isian.Ship_Name" :disabled="!bolehUbah" maxlength="120" /></label>
          <label><span>Deskripsi lokasi</span><input v-model="form.deskripsiLokasi" :placeholder="bawaan.isian.Accident_Location_Desc === '-' ? 'Contoh: ±1 NM dari dermaga 6 Pelabuhan Merak' : bawaan.isian.Accident_Location_Desc" :disabled="!bolehUbah" maxlength="200" /></label>
          <label><span>Disusun oleh</span><input v-model="form.namaAnalis" :disabled="!bolehUbah" maxlength="120" /></label>
          <label><span>Waktu acuan sebelum/sesudah</span>
            <select v-model.number="form.waktuAcuanMenit" :disabled="!bolehUbah">
              <option :value="30">± 30 menit</option><option :value="60">± 1 jam</option><option :value="120">± 2 jam</option><option :value="180">± 3 jam</option>
            </select>
          </label>
        </div>

        <div v-if="kandidatStasiun.length" class="narasi-pilihan">
          <div class="narasi-kepala">
            <strong>Aloptama</strong>
            <span class="muted">Bawaan: 2 kapal VAWS dan 3 stasiun terdekat yang memiliki data angin lolos QC. Maks. 5 per sumber. Hapus semua centang pada satu sumber bila aloptamanya tidak representatif; laporan lalu menyatakan tidak ada data observasi yang representatif.</span>
          </div>
          <div class="narasi-pilihan-grid">
            <fieldset v-for="[s, daftar] in kandidatStasiun" :key="s">
              <legend>{{ KELOMPOK[s]?.nama || s }}</legend>
              <label v-for="k in daftar" :key="k.id" class="narasi-cek">
                <input type="checkbox" :checked="(form.pilihan[s] || []).includes(k.id)" :disabled="!bolehUbah" @change="togglePilihan(s, k.id)" />
                <span>{{ k.nama }} <small>{{ k.jarakKm.toLocaleString('id-ID') }} km · {{ k.jumlah }} data</small></span>
              </label>
            </fieldset>
          </div>
        </div>

        <div v-if="kandidatRadar.length || radarKosong.length" class="narasi-pilihan">
          <div class="narasi-kepala">
            <strong>Radar (arus permukaan)</strong>
            <span class="muted">Bawaan: semua radar yang memiliki data arus lolos QC di dalam radius. Maks. 5 per sumber. Hapus semua centang pada satu sumber bila radarnya tidak representatif; laporan lalu menyatakan data radar tersebut tidak digunakan.</span>
          </div>
          <div v-if="kandidatRadar.length" class="narasi-pilihan-grid satelit">
            <fieldset v-for="[s, daftar] in kandidatRadar" :key="s">
              <legend>{{ KELOMPOK[s]?.nama || s }}</legend>
              <label v-for="k in daftar" :key="k.id" class="narasi-cek">
                <input type="checkbox" :checked="(form.pilihan[s] || []).includes(k.id)" :disabled="!bolehUbah" @change="togglePilihan(s, k.id)" />
                <span>{{ k.nama }} <small>titik grid {{ k.jarakKm.toLocaleString('id-ID') }} km · {{ k.jumlah }} data · {{ k.nilai }}</small></span>
              </label>
            </fieldset>
          </div>
          <p v-if="radarKosong.length" class="muted">Tidak ada data arus lolos QC di dalam radius dan jendela analisis untuk: {{ radarKosong.join(', ') }}. Bagian laporannya akan menyebutkan hal ini beserta penyebabnya.</p>
        </div>

        <div v-if="kandidatSatelit.length" class="narasi-pilihan">
          <div class="narasi-kepala">
            <strong>Lintasan satelit</strong>
            <span class="muted">Bawaan: satu lintasan yang waktunya paling dekat dengan kejadian (bila hampir sama, yang lebih dekat jaraknya). Maks. 3 per jenis.</span>
          </div>
          <div class="narasi-pilihan-grid satelit">
            <fieldset v-for="[s, daftar] in kandidatSatelit" :key="s">
              <legend>{{ KELOMPOK[s]?.nama || s }}</legend>
              <label v-for="k in daftar" :key="k.id" class="narasi-cek">
                <input type="checkbox" :checked="(form.pilihan[s] || []).includes(k.id)" :disabled="!bolehUbah" @change="togglePilihan(s, k.id)" />
                <span>{{ k.nama }} <small>{{ k.waktu }} (Δt {{ jamTeks(k.selisihJam) }}) · {{ k.jarakKm.toLocaleString('id-ID') }} km · {{ k.nilai }}</small></span>
              </label>
            </fieldset>
          </div>
        </div>
        <p v-else-if="sumber.includes('COPERNICUS_L3')" class="muted narasi-intro">Tidak ada lintasan satelit di dalam radius dan jendela analisis.</p>

        <p v-if="galat" class="alert">{{ galat }}</p>
        <div class="narasi-aksi">
          <button class="button primary" type="button" :disabled="menyiapkan || !layananSiap" @click="kePratinjau">
            <span v-if="menyiapkan" class="putar" aria-hidden="true" /><Eye v-else />{{ menyiapkan ? 'Menyiapkan pratinjau...' : 'Pratinjau DOCX' }}
          </button>
          <span v-if="!layananSiap" class="muted">Layanan analisis belum berjalan.</span>
        </div>
      </template>

      <!-- Langkah 3 -->
      <template v-else-if="tahap === 'selesai' && versiTerakhir">
        <div class="narasi-selesai" :class="{ final: versiTerakhir.status === 'FINAL' }">
          <template v-if="versiTerakhir.status === 'FINAL'">
            <strong><CheckCircle2 />Versi {{ versiTerakhir.versi }} sudah FINAL dan dikunci.</strong>
            <span>Bila masih ada perbaikan, klik <b>Edit lagi</b>; DOCX berikutnya dibuat sebagai versi baru.</span>
          </template>
          <template v-else>
            <strong><FileText />Versi {{ versiTerakhir.versi }} (Draft) sudah dibuat.</strong>
            <span>Unduh dan periksa berkasnya. Bila sudah benar, klik <b>Sahkan FINAL</b>; bila masih ada perbaikan, klik <b>Edit lagi</b> lalu buat DOCX lagi (menjadi versi baru).</span>
          </template>
          <div class="narasi-aksi">
            <a class="button ghost" :href="`/api/insiden/laporan/${versiTerakhir.id}/unduh`"><Download />Unduh v{{ versiTerakhir.versi }}</a>
            <button v-if="bolehUbah && versiTerakhir.status !== 'FINAL'" class="button primary" type="button" :disabled="Boolean(mengesahkan)" @click="emit('sahkan', versiTerakhir)">
              <CheckCircle2 />{{ mengesahkan === versiTerakhir.id ? 'Mengesahkan...' : 'Sahkan FINAL' }}
            </button>
            <button v-if="bolehUbah" class="button ghost" type="button" @click="editLagi"><PencilLine />Edit lagi</button>
          </div>
        </div>
      </template>

      <!-- Langkah 2 -->
      <template v-else>
        <div class="narasi-aksi">
          <button class="button ghost compact" type="button" @click="kePilihan"><ArrowLeft />Ubah pilihan aloptama</button>
          <button class="button ghost compact" type="button" :disabled="memuatGambar || !layananSiap" @click="muatGambar"><RefreshCw />Muat ulang plot</button>
          <span class="muted narasi-intro">Urutan sama dengan DOCX: plot lalu analisis. Satu baris = satu poin; tulis <code>**teks**</code> untuk huruf tebal.</span>
        </div>
        <p v-if="pesan" class="success-alert">{{ pesan }}</p>

        <div class="narasi-dok">
          <h4 class="narasi-dok-judul">ANALISIS KECELAKAAN {{ (form.shipName || bawaan.isian.Ship_Name || '').toUpperCase() }}</h4>
          <section v-if="bawaan?.tabel?.ringkasan" class="narasi-bagian">
            <h4 class="narasi-h1">RINGKASAN EKSEKUTIF <small class="muted">(otomatis dari aloptama terpilih)</small></h4>
            <InsidenTabelLaporan :data="bawaan.tabel.ringkasan" :nomor="1" />
          </section>
          <section v-for="b in daftarBagian" :key="b.kunci" class="narasi-bagian">
            <h4 v-if="b.judulInduk" class="narasi-h1">{{ b.judulInduk }}</h4>
            <h5 v-if="b.judulAnak" class="narasi-h2">{{ b.judulAnak }}</h5>
            <div v-if="memuatGambar && (b.kunci !== 'radar')" class="narasi-plot-muat skel-halaman" role="status" aria-label="Membuat plot">
              <SkeletonBlok h="240px" r="8px" />
              <SkeletonBlok w="60%" h="12px" />
            </div>
            <template v-else>
              <figure v-for="g in gambarBagian[b.kunci]" :key="g.nomor" class="narasi-fig">
                <img :src="`data:image/png;base64,${g.png}`" :alt="g.keterangan" />
                <figcaption><strong>Gambar {{ g.nomor }}.</strong> {{ g.keterangan }}</figcaption>
              </figure>
            </template>
            <template v-if="b.kunci === 'satelit'">
              <InsidenTabelLaporan v-for="t in tabelSatelit" :key="t.kunci" :data="t.data" :nomor="t.nomor" />
            </template>
            <div class="narasi-kepala">
              <span class="muted">Analisis</span>
              <span v-if="diedit(b.kunci)" class="narasi-badge">Diedit</span>
              <button v-if="bolehUbah && diedit(b.kunci)" type="button" class="button ghost compact" @click="kembalikan(b.kunci)"><RotateCcw />Teks otomatis</button>
            </div>
            <textarea v-model="form.narasi[b.kunci]" :rows="barisTeks(form.narasi[b.kunci])" :disabled="!bolehUbah" />
          </section>

          <section class="narasi-bagian">
            <h4 class="narasi-h1">Catatan Analis (opsional)</h4>
            <textarea v-model="form.catatanAnalis" rows="3" maxlength="4000" :disabled="!bolehUbah" placeholder="Interpretasi analis. Dicetak pada bagian CATATAN ANALIS." />
          </section>

          <!-- Bagian tetap di akhir DOCX; ditampilkan supaya pratinjau sama dengan dokumennya. -->
          <section v-if="bawaan?.lampiran" class="narasi-bagian">
            <h4 class="narasi-h1">Keterbatasan dan Sumber Data <small class="muted">(tetap, tidak diedit)</small></h4>
            <ul class="narasi-tetap"><li v-for="c in bawaan.lampiran.keterbatasan" :key="c">{{ c }}</li></ul>
          </section>
          <section v-if="bawaan?.lampiran?.istilah?.length" class="narasi-bagian">
            <h4 class="narasi-h1">Daftar Istilah <small class="muted">(tetap, tidak diedit)</small></h4>
            <ul class="narasi-tetap"><li v-for="[istilah, arti] in bawaan.lampiran.istilah" :key="istilah"><strong>{{ istilah }}</strong>: {{ arti }}</li></ul>
          </section>
        </div>

        <p v-if="galat" class="alert">{{ galat }}</p>
        <div v-if="bolehUbah" class="narasi-aksi">
          <button class="button primary" type="button" :disabled="membuat || !layananSiap" @click="buatDocx">
            <span v-if="membuat" class="putar" aria-hidden="true" /><FileText v-else />{{ membuat ? 'Membuat DOCX (±10 dtk)...' : 'Buat DOCX dari Pratinjau Ini' }}
          </button>
          <span class="muted narasi-belum">
            <template v-if="statusSimpan === 'menyimpan'">Menyimpan draft...</template>
            <template v-else-if="statusSimpan === 'gagal'">Draft gagal disimpan otomatis; editan tetap ada di halaman ini.</template>
            <template v-else-if="berubah">Editan disimpan otomatis...</template>
            <template v-else-if="statusSimpan === 'tersimpan'">Draft tersimpan otomatis pukul {{ waktuSimpan }}</template>
            <template v-else>Editan disimpan otomatis sebagai draft.</template>
          </span>
        </div>
      </template>
    </template>
  </div>
</template>

<style scoped>
.narasi-editor { display: grid; gap: 12px; }
.narasi-intro { margin: 0; font-size: 13px; line-height: 1.5; }
.narasi-intro code { padding: 1px 4px; background: var(--th-surface-3, #f1f5f9); border-radius: 4px; }
.narasi-langkah { display: flex; flex-wrap: wrap; gap: 6px; margin: 0; padding: 0; list-style: none; }
.narasi-langkah li { display: inline-flex; gap: 6px; align-items: center; padding: 4px 10px 4px 4px; color: var(--muted); font-size: 12px; font-weight: 700; background: var(--th-surface-3, #f1f5f9); border-radius: 999px; }
.narasi-langkah b { display: inline-grid; place-items: center; width: 20px; height: 20px; color: #fff; font-size: 11px; background: #64748b; border-radius: 50%; }
.narasi-langkah li.aktif { color: var(--th-info-text, #0b4f8a); background: var(--th-tint-info, #e0efff); }
.narasi-langkah li.aktif b { background: #0b4f8a; }
.narasi-isian { display: grid; gap: 10px; grid-template-columns: repeat(4, minmax(0, 1fr)); }
.narasi-isian label, .narasi-bagian { display: grid; gap: 6px; }
.narasi-isian span { font-size: 12px; font-weight: 700; }
.narasi-kepala { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; font-size: 13px; }
.narasi-badge { padding: 2px 8px; color: var(--th-warn-text, #92400e); font-size: 11px; font-weight: 800; background: var(--th-tint-warn, #fef3c7); border-radius: 999px; }
.narasi-bagian textarea { width: 100%; font-size: 13px; line-height: 1.5; resize: vertical; }
.narasi-aksi { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
.narasi-belum { display: inline-flex; gap: 6px; align-items: center; font-size: 12px; }
.narasi-selesai { display: grid; gap: 8px; padding: 14px 16px; font-size: 13px; background: var(--th-tint-warn, #fffbeb); border: 1px solid var(--th-tint-warn-line, #fde68a); border-radius: 8px; }
.narasi-selesai.final { background: var(--th-tint-ok, #f0fdf4); border-color: var(--th-tint-ok-line, #bbf7d0); }
.narasi-selesai strong { display: inline-flex; gap: 6px; align-items: center; font-size: 14px; }
.narasi-selesai strong svg { width: 16px; height: 16px; }
.compact { min-height: 28px; padding: 3px 9px; font-size: 12px; }
.compact svg { width: 13px; height: 13px; }
.narasi-pilihan { display: grid; gap: 8px; padding: 12px; background: var(--th-surface-2, #f8fafc); border: 1px solid var(--th-line, #e8edf4); border-radius: 8px; }
.narasi-pilihan-grid { display: grid; gap: 10px; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); }
.narasi-pilihan-grid.satelit { grid-template-columns: repeat(auto-fit, minmax(380px, 1fr)); }
.narasi-pilihan fieldset { display: grid; gap: 4px; align-content: start; margin: 0; padding: 8px 10px; background: var(--th-surface, #fff); border: 1px solid var(--line); border-radius: 8px; }
.narasi-pilihan legend { padding: 0 4px; font-size: 12px; font-weight: 800; }
.narasi-cek { display: flex; gap: 8px; align-items: center; font-size: 13px; cursor: pointer; }
.narasi-cek input { width: 15px; height: 15px; min-height: 0; margin: 0; flex: 0 0 auto; }
.narasi-cek small { color: var(--muted); }
.narasi-dok { display: grid; gap: 18px; max-width: 900px; padding: 22px 26px; background: var(--th-surface, #fff); border: 1px solid var(--line); border-radius: 8px; box-shadow: 0 1px 3px rgb(15 23 42 / 6%); }
.narasi-dok-judul { margin: 0; font-size: 15px; text-align: center; }
.narasi-h1 { margin: 6px 0 0; color: var(--th-info-text, #0b4f8a); font-size: 15px; }
.narasi-h2 { margin: 0; font-size: 14px; }
.narasi-h1 small { font-size: 12px; font-weight: 500; }
.narasi-tetap { margin: 0; padding-left: 20px; display: grid; gap: 4px; font-size: 13.5px; line-height: 1.5; }
.narasi-fig { display: grid; gap: 6px; justify-items: center; margin: 0; }
.narasi-fig img { width: 100%; max-width: 680px; height: auto; border: 1px solid var(--th-line, #e8edf4); }
.narasi-fig figcaption { font-size: 12px; color: var(--th-text-2, #334155); text-align: center; }
.narasi-plot-muat { margin: 0; padding: 30px; font-size: 13px; text-align: center; background: var(--th-surface-2, #f8fafc); border-radius: 6px; }
@media (max-width: 900px) { .narasi-isian { grid-template-columns: 1fr 1fr; } }
@media (max-width: 560px) { .narasi-isian { grid-template-columns: 1fr; } .narasi-dok { padding: 14px; } }
</style>
