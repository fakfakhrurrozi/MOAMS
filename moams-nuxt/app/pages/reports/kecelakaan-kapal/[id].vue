<script setup lang="ts">
import {
  Archive, ArchiveRestore, ArrowLeft, Trash2, BarChart3, CheckCircle2, Download, FileText, History, MapPinned, Pencil,
  Play, RefreshCw, ShieldAlert
} from 'lucide-vue-next'
import { formatDms } from '~~/shared/coordinate-parser'
import {
  LABEL_STATUS_LAPORAN, LABEL_STATUS_RUN, LABEL_STATUS_SUMBER, SUMBER, VARIABEL, namaSumber, normalisasiSumber, formatWaktu, kecepatanAngin,
  labelUnitAngin, layakAnalisis, mataAngin, zonaWaktu, type StatusQc
} from '~~/shared/insiden'

const route = useRoute()
const router = useRouter()
const { user } = useAuthSession()
const { confirmDialog } = useConfirmDialog()
const { boleh } = useIzin()
const bolehUbah = computed(() => boleh('laporan.ubah'))
const id = String(route.params.id)

const { data, refresh, error } = await useFetch<any>(`/api/insiden/${id}`)
const { data: layanan, refresh: refreshLayanan } = await useFetch<any>('/api/insiden/layanan')
const kasus = computed(() => data.value?.kasus)
useHead({ title: computed(() => `${kasus.value?.nomor || 'Kasus'} - Laporan Kecelakaan Kapal`) })

const zona = computed(() => kasus.value?.waktuInput?.zona || kasus.value?.zonaTampilan || 'Asia/Jakarta')
const zonaSingkat = computed(() => zonaWaktu(zona.value)?.short || 'UTC')
const unitAngin = computed(() => kasus.value?.unitAngin || 'ms')

// ------------------------------------------------------------ Edit / arsip
const mengedit = ref(false)
const pesan = ref('')
const pesanGalat = ref('')

async function tersimpan() {
  mengedit.value = false
  pesan.value = 'Kasus disimpan. Jalankan analisis ulang bila parameter berubah.'
  await refresh()
}

// Hapus kasus salah input beserta seluruh run, hasil, dan berkas laporannya.
const menghapus = ref(false)
async function hapusKasus() {
  const jumlahRun = data.value?.run?.length || 0
  const laporan = data.value?.laporan || []
  const final = laporan.filter((l: any) => l.status === 'FINAL').length
  const ok = await confirmDialog({
    title: `Hapus kasus ${kasus.value.nomor}?`,
    message: 'Kasus dihapus permanen dan tidak dapat dikembalikan. Untuk menyembunyikan tanpa menghapus, gunakan Arsipkan.',
    details: [
      `${jumlahRun} run analisis beserta hasilnya`,
      `${laporan.length} versi laporan DOCX${final ? ` (termasuk ${final} FINAL)` : ''}`,
      'Draft narasi laporan'
    ],
    confirmLabel: 'Hapus Permanen', tone: 'danger'
  })
  if (!ok) return
  menghapus.value = true
  pesanGalat.value = ''
  try {
    await $fetch<any>(`/api/insiden/${id}` as string, { method: 'DELETE' })
    await router.push('/reports/kecelakaan-kapal')
  } catch (e: any) {
    pesanGalat.value = e?.data?.statusMessage || 'Kasus gagal dihapus.'
  } finally {
    menghapus.value = false
  }
}

async function ubahArsip(arsip: boolean) {
  if (arsip && !await confirmDialog({
    title: 'Arsipkan kasus?', message: 'Kasus disembunyikan dari daftar utama. Hasil analisis dan laporan tetap tersimpan dan dapat dibuka kembali.',
    confirmLabel: 'Arsipkan', tone: 'warning'
  })) return
  await $fetch<any>(`/api/insiden/${id}` as string, { method: 'PUT', body: { arsip } })
  await refresh()
}

// ------------------------------------------------------------ Run
const runDipilih = ref<string>('')
const hasilRun = ref<any>(null)
const memuatRun = ref(false)
let timer: ReturnType<typeof setTimeout> | null = null

watch(() => data.value?.run, (runs) => {
  if (!runs?.length) return
  if (!runDipilih.value || !runs.some((r: any) => r.id === runDipilih.value)) runDipilih.value = runs[0].id
}, { immediate: true })

async function muatRun() {
  if (!runDipilih.value) return
  if (timer) { clearTimeout(timer); timer = null }
  memuatRun.value = !hasilRun.value || hasilRun.value.run?.id !== runDipilih.value
  try {
    const r = await $fetch<any>(`/api/insiden/run/${runDipilih.value}`)
    hasilRun.value = r
    if (r.run.status === 'RUNNING') timer = setTimeout(muatRun, 2000)
    else if (data.value?.run?.find((x: any) => x.id === r.run.id)?.status === 'RUNNING') await refresh()
  } finally {
    memuatRun.value = false
  }
}
watch(runDipilih, muatRun, { immediate: true })
onBeforeUnmount(() => { if (timer) clearTimeout(timer) })

const menjalankan = ref(false)
const sumberSelesai = computed(() => (run.value?.sumber || []).filter((x: any) => x.status !== 'PENDING' && x.status !== 'RUNNING').length)
const kemajuanRun = computed(() => run.value?.sumber?.length ? Math.round(sumberSelesai.value / run.value.sumber.length * 100) : null)
async function jalankan() {
  const adaRun = data.value?.run?.length
  if (adaRun && !await confirmDialog({
    title: 'Jalankan analisis ulang?',
    message: 'Run baru dibuat dengan parameter kasus saat ini. Run dan laporan sebelumnya tetap tersimpan tanpa perubahan.',
    confirmLabel: 'Jalankan', tone: 'primary'
  })) return
  menjalankan.value = true
  pesanGalat.value = ''
  try {
    const r = await $fetch<any>(`/api/insiden/${id}/run`, { method: 'POST' })
    await refresh()
    runDipilih.value = r.run.id
    hasilRun.value = null
    await muatRun()
  } catch (e: any) {
    pesanGalat.value = e?.data?.statusMessage || 'Analisis gagal dijalankan.'
  } finally {
    menjalankan.value = false
  }
}

const run = computed(() => hasilRun.value?.run)
const hasil = computed(() => hasilRun.value?.hasil)
const parameterRun = computed(() => hasil.value?.parameter || run.value?.parameter)
const parameterBerbeda = computed(() => {
  if (!kasus.value || !parameterRun.value) return false
  const p = parameterRun.value
  const k = kasus.value
  return p.waktuKejadianUtc !== k.waktuUtc || p.latitude !== k.latitude || p.longitude !== k.longitude
    || p.radiusKm !== k.radiusKm || p.jendelaSebelumJam !== k.jendelaSebelumJam || p.jendelaSesudahJam !== k.jendelaSesudahJam
    || JSON.stringify(normalisasiSumber(p.sumber)) !== JSON.stringify(normalisasiSumber(k.sumber)) || JSON.stringify(p.variabel) !== JSON.stringify(k.variabel)
})

// ------------------------------------------------------------ Tampilan hasil
const angka = (v: number | null | undefined, d = 1) => v === null || v === undefined || !Number.isFinite(v) ? '-' : v.toLocaleString('id-ID', { maximumFractionDigits: d, minimumFractionDigits: d })
const angin = (ms: number | null | undefined) => angka(kecepatanAngin(ms ?? null, unitAngin.value))
const ANGIN = new Set(['wind_speed', 'wind_gust'])
const unitVar = (kode: string) => ANGIN.has(kode) ? labelUnitAngin(unitAngin.value) : kode === 'wind_direction' ? '°' : VARIABEL.find(v => v.kode === kode)?.unit || ''
const namaVar = (kode: string) => VARIABEL.find(v => v.kode === kode)?.nama || kode
const nilaiVar = (kode: string, v: number | null) => ANGIN.has(kode) ? kecepatanAngin(v, unitAngin.value) : v

function selisih(menit: number | null | undefined) {
  if (menit === null || menit === undefined) return '-'
  const m = Math.abs(menit)
  const tanda = menit > 0 ? '+' : menit < 0 ? '−' : '±'
  return m >= 60 ? `${tanda}${Math.floor(m / 60)} j ${String(m % 60).padStart(2, '0')} m` : `${tanda}${m} m`
}

function kelasSumber(status: string) {
  return ({ SUCCESS: 'ACTIVE', NO_DATA: 'MAINTENANCE', PARTIAL: 'MAINTENANCE', SKIPPED: 'monitoring-tidak-ada-di-api', UNAVAILABLE: 'INACTIVE', ERROR: 'INACTIVE', RUNNING: 'MAINTENANCE', PENDING: 'MAINTENANCE' } as any)[status] || ''
}
function kelasRun(status?: string) {
  return ({ SUCCEEDED: 'ACTIVE', PARTIAL: 'MAINTENANCE', FAILED: 'INACTIVE', RUNNING: 'MAINTENANCE' } as any)[status || ''] || ''
}

function statistikTeks(p: any, kode: string) {
  const s = p.statistik?.[kode]
  if (!s) return '-'
  if (kode === 'wind_direction' || kode === 'current_direction') {
    const a = s.arah
    if (!a?.n) return 'tidak ada data layak'
    if (a.meanDeg === null) return `tersebar (n=${a.n})`
    return `${angka(a.meanDeg, 0)}° ${mataAngin(a.meanDeg)} · R ${angka(a.resultant, 2)} · n=${a.n}`
  }
  const r = s.ringkasan
  if (!r?.n) return 'tidak ada data layak'
  const f = (v: number | null) => angka(nilaiVar(kode, v), kode === 'water_level' ? 2 : 1)
  return `med ${f(r.median)} · maks ${f(r.max)} · min ${f(r.min)} · n=${r.n}`
}

function qcTeks(p: any, kode: string) {
  const q = p.statistik?.[kode]?.qc
  if (!q) return ''
  const bagian = [`${q.pass + q.warn + q.unknown} lolos`]
  if (q.fail) bagian.push(`${q.fail} ditolak`)
  if (q.missing) bagian.push(`${q.missing} kosong`)
  return bagian.join(' · ')
}

const sumberTampil = computed(() => (hasil.value?.sumber || []).filter((s: any) => s.status !== 'SKIPPED' || s.platform?.length))
const tabSumber = ref('')
watch(sumberTampil, (list) => {
  if (!list.some((s: any) => s.sumber === tabSumber.value)) tabSumber.value = list.find((s: any) => s.platform?.length)?.sumber || list[0]?.sumber || ''
}, { immediate: true })
const sumberAktif = computed(() => sumberTampil.value.find((s: any) => s.sumber === tabSumber.value))

const MAKS_SERI = 8
function seriGrafik(sumber: any, kode: string) {
  const platform = (sumber.platform || []).slice(0, MAKS_SERI)
  const per = new Map<string, any[]>(platform.map((p: any) => [p.id, []]))
  for (const r of hasil.value?.rekaman || []) {
    if (r.sumber !== sumber.sumber || !per.has(r.platformId)) continue
    const v = r.nilai?.[kode]
    if (v === null || v === undefined || !layakAnalisis(r.qc?.[kode] as StatusQc)) continue
    per.get(r.platformId)!.push({ x: Date.parse(r.waktuUtc), y: nilaiVar(kode, v) })
  }
  return platform.map((p: any) => {
    const titik = per.get(p.id)!.sort((a, b) => a.x - b.x)
    const interval = p.interval?.diharapkanMenit || p.interval?.aktualMenit || null
    const keluar: any[] = []
    for (let i = 0; i < titik.length; i++) {
      // Selang yang jauh lebih besar dari interval normal adalah celah, bukan garis lurus.
      if (i > 0 && interval && (titik[i].x - titik[i - 1].x) / 60000 > interval * 1.5) keluar.push({ x: titik[i - 1].x + 1, y: null })
      keluar.push(titik[i])
    }
    return { label: `${p.nama} (${angka(p.jarakMinKm, 0)} km)`, titik: keluar }
  }).filter((s: any) => s.titik.length)
}

const grafikSumber = computed(() => {
  if (!sumberAktif.value || !hasil.value) return []
  return (parameterRun.value?.variabel || []).map((kode: string) => ({ kode, seri: seriGrafik(sumberAktif.value, kode) })).filter((g: any) => g.seri.length)
})

// ------------------------------------------------------------ Laporan
// Alur: pilih aloptama → pratinjau dan edit (tersimpan otomatis) → "Buat DOCX" (versi Draft) → "Sahkan FINAL"
// membuat ulang berkas versi itu dengan tanda FINAL lalu menguncinya.
async function laporanDibuat() {
  await refresh()
}

const mengesahkan = ref('')
async function sahkanFinal(laporan: any) {
  if (!await confirmDialog({
    title: `Sahkan versi ${laporan.versi} sebagai FINAL?`,
    message: 'Berkas versi ini dibuat ulang dengan tanda FINAL (tanpa tulisan DRAFT) dari narasi yang sama, lalu dikunci. Perbaikan berikutnya dibuat sebagai versi baru.',
    confirmLabel: 'Sahkan FINAL', tone: 'danger'
  })) return
  mengesahkan.value = laporan.id
  pesanGalat.value = ''
  try {
    await $fetch(`/api/insiden/laporan/${laporan.id}`, { method: 'PUT', body: { status: 'FINAL' } })
    pesan.value = `Versi ${laporan.versi} disahkan FINAL.`
    await refresh()
  } catch (e: any) {
    pesanGalat.value = e?.data?.statusMessage || 'Laporan gagal disahkan.'
  } finally {
    mengesahkan.value = ''
  }
}

const LABEL_AUDIT: Record<string, string> = {
  KASUS_DIBUAT: 'Kasus dibuat', KASUS_DIUBAH: 'Kasus diubah', KASUS_DIARSIPKAN: 'Kasus diarsipkan', KASUS_DIBUKA: 'Arsip dibuka',
  RUN_DIMULAI: 'Analisis dijalankan', LAPORAN_DIBUAT: 'Laporan dibuat', LAPORAN_DIUNDUH: 'Laporan diunduh',
  LAPORAN_IN_REVIEW: 'Laporan diajukan tinjauan', LAPORAN_DRAFT: 'Laporan dikembalikan ke draft', LAPORAN_FINAL: 'Laporan disahkan FINAL'
}
</script>

<template>
  <div v-if="error" class="alert">Kasus tidak ditemukan atau tidak dapat dimuat.</div>
  <template v-else-if="kasus">
    <section class="section-header">
      <div>
        <NuxtLink to="/reports/kecelakaan-kapal" class="insiden-back"><ArrowLeft />Laporan Kecelakaan Kapal</NuxtLink>
        <h1>{{ kasus.judul }}</h1>
        <p>{{ kasus.nomor }} · {{ kasus.jenis }}{{ kasus.namaKapal ? ` · ${kasus.namaKapal}` : '' }}<span v-if="kasus.arsip"> · diarsipkan</span></p>
      </div>
      <div v-if="bolehUbah" class="insiden-actions">
        <button v-if="!mengedit" class="button ghost" type="button" @click="mengedit = true"><Pencil />Ubah</button>
        <button class="button ghost" type="button" @click="ubahArsip(!kasus.arsip)"><component :is="kasus.arsip ? ArchiveRestore : Archive" />{{ kasus.arsip ? 'Buka Arsip' : 'Arsipkan' }}</button>
        <button v-if="boleh('hapus')" class="button ghost insiden-hapus" type="button" :disabled="menghapus" @click="hapusKasus"><span v-if="menghapus" class="putar" aria-hidden="true" /><Trash2 v-else />{{ menghapus ? 'Menghapus...' : 'Hapus' }}</button>
        <button class="button primary" type="button" :disabled="menjalankan || run?.status === 'RUNNING'" @click="jalankan">
          <span v-if="menjalankan || run?.status === 'RUNNING'" class="putar" aria-hidden="true" /><Play v-else />{{ run?.status === 'RUNNING' ? 'Analisis berjalan...' : data?.run?.length ? 'Jalankan Ulang' : 'Jalankan Analisis' }}
        </button>
      </div>
    </section>

    <p v-if="pesan" class="success-alert insiden-msg">{{ pesan }}</p>
    <p v-if="pesanGalat" class="alert insiden-msg">{{ pesanGalat }}</p>

    <InsidenForm v-if="mengedit" :kasus="kasus" class="insiden-block" @tersimpan="tersimpan" @batal="mengedit = false" />

    <div v-else class="insiden-summary">
      <div><span>Waktu kejadian</span><strong>{{ formatWaktu(kasus.waktuUtc, zona) }}</strong><small>{{ formatWaktu(kasus.waktuUtc, 'UTC') }}</small></div>
      <div><span>Koordinat</span><strong>{{ formatDms(kasus.latitude, 'lat') }}</strong><small>{{ formatDms(kasus.longitude, 'lon') }}</small></div>
      <div><span>Jendela analisis</span><strong>−{{ kasus.jendelaSebelumJam }} j / +{{ kasus.jendelaSesudahJam }} j</strong><small>radius {{ kasus.radiusKm }} km</small></div>
      <div><span>Tampilan</span><strong>{{ zonaSingkat }} · {{ labelUnitAngin(unitAngin) }}</strong><small>angin FROM · arus TO</small></div>
      <div><span>Sumber</span><strong>{{ kasus.sumber.join(', ') }}</strong><small>{{ kasus.variabel.length }} variabel</small></div>
    </div>
    <p v-if="!mengedit && kasus.catatan" class="muted insiden-catatan">{{ kasus.catatan }}</p>

    <!-- ===================================================== HASIL -->
    <div class="info-card insiden-block">
      <div class="panel-heading">
        <h2 class="insiden-h2"><BarChart3 />Hasil Analisis</h2>
        <div v-if="data?.run?.length" class="insiden-run-pick">
          <select v-model="runDipilih">
            <option v-for="r in data.run" :key="r.id" :value="r.id">Run #{{ r.nomorRun }} · {{ formatWaktu(r.dimulai, zona) }} · {{ LABEL_STATUS_RUN[r.status as keyof typeof LABEL_STATUS_RUN] }}</option>
          </select>
          <button class="button ghost compact" type="button" title="Muat ulang" @click="muatRun"><RefreshCw /></button>
        </div>
      </div>

      <p v-if="!data?.run?.length" class="muted">
        Belum ada analisis. {{ bolehUbah ? 'Tekan "Jalankan Analisis" untuk mengambil data observasi di sekitar kejadian.' : '' }}
      </p>
      <div v-else-if="memuatRun" class="skel-halaman" role="status" aria-label="Memuat hasil analisis">
        <div class="skel-tombol"><SkeletonBlok w="210px" h="70px" r="8px" /><SkeletonBlok w="210px" h="70px" r="8px" /><SkeletonBlok w="210px" h="70px" r="8px" /></div>
        <SkeletonBlok w="120px" h="14px" />
        <SkeletonBlok h="340px" r="8px" />
        <SkeletonTabel :baris="3" :kolom="6" />
      </div>
      <template v-else-if="run">
        <div class="insiden-run-head">
          <span class="status-pill" :class="kelasRun(run.status)">{{ LABEL_STATUS_RUN[run.status as keyof typeof LABEL_STATUS_RUN] }}</span>
          <span class="muted">Dijalankan {{ run.dijalankanOleh }} · {{ formatWaktu(run.dimulai, zona) }}<template v-if="run.selesai"> · selesai {{ formatWaktu(run.selesai, zona, { detik: true }) }}</template> · {{ run.pipelineVersion }}</span>
        </div>
        <p v-if="parameterBerbeda" class="insiden-banner"><ShieldAlert />Parameter kasus sudah diubah sejak run ini. Hasil di bawah memakai parameter lama; jalankan ulang untuk parameter baru.</p>

        <div class="insiden-sources">
          <div v-for="s in run.sumber" :key="s.sumber" class="insiden-source">
            <div><strong>{{ namaSumber(s.sumber) }}</strong><span class="status-pill" :class="kelasSumber(s.status)"><span v-if="s.status === 'RUNNING' || s.status === 'PENDING'" class="putar" aria-hidden="true" />{{ LABEL_STATUS_SUMBER[s.status as keyof typeof LABEL_STATUS_SUMBER] }}</span></div>
            <small v-if="s.status !== 'SKIPPED' && s.status !== 'PENDING'">{{ s.jumlahDalamRadius }} pesan dalam radius · {{ s.jumlahPlatform }} {{ s.sumber === 'VAWS' ? 'kapal' : 'stasiun' }} · {{ angka(s.durasiMs / 1000, 1) }} dtk</small>
            <small v-if="s.pesan" class="insiden-source-msg">{{ s.pesan }}</small>
          </div>
        </div>

        <ProgressBar v-if="run.status === 'RUNNING'" :nilai="kemajuanRun"
          :label="`Mengambil data dari sumber (${sumberSelesai} dari ${run.sumber?.length || 0} selesai)`"
          keterangan="Satelit Copernicus dan HF Radar bisa memerlukan 1–2 menit. Halaman diperbarui otomatis." />

        <template v-if="hasil">
          <h3 class="insiden-h3"><MapPinned />Peta Lokasi</h3>
          <ClientOnly>
            <InsidenMap :kejadian="{ lat: parameterRun.latitude, lon: parameterRun.longitude }" :radius-km="parameterRun.radiusKm" :hasil="hasil" :zona="zona" :unit-angin="unitAngin" />
          </ClientOnly>

          <div v-if="sumberTampil.length" class="tab-strip insiden-tabs">
            <button v-for="s in sumberTampil" :key="s.sumber" type="button" :class="{ active: tabSumber === s.sumber }" @click="tabSumber = s.sumber">
              {{ namaSumber(s.sumber) }} ({{ s.platform?.length || 0 }})
            </button>
          </div>

          <template v-if="sumberAktif">
            <p v-if="!sumberAktif.platform?.length && sumberAktif.status === 'NO_DATA'" class="insiden-kosong">
              Tidak ada observasi {{ namaSumber(sumberAktif.sumber) }} dalam radius {{ angka(parameterRun?.radiusKm, 0) }} km dari lokasi kejadian
              selama jendela analisis ({{ formatWaktu(hasil?.jendela?.mulaiUtc, zona, { tanpaZona: true }) }} s.d. {{ formatWaktu(hasil?.jendela?.akhirUtc, zona) }}).
            </p>
            <p v-else-if="!sumberAktif.platform?.length" class="muted">{{ LABEL_STATUS_SUMBER[sumberAktif.status as keyof typeof LABEL_STATUS_SUMBER] }}. {{ sumberAktif.pesan }}</p>
            <template v-else>
              <h3 class="insiden-h3">Ringkasan per {{ sumberAktif.sumber === 'VAWS' ? 'kapal' : 'stasiun' }} <small class="muted">(waktu {{ zonaSingkat }})</small></h3>
              <div class="table-wrap">
                <table class="insiden-table">
                  <thead><tr><th>{{ sumberAktif.sumber === 'VAWS' ? 'Kapal' : 'Stasiun' }}</th><th>Jarak</th><th>Pesan</th><th>Cakupan</th><th>Kontinuitas</th><th>{{ sumberAktif.sumber === 'COPERNICUS_L3' ? 'Pengamatan terdekat' : sumberAktif.sumber?.startsWith('HF_RADAR') ? 'Arus terdekat waktu kejadian' : 'Angin terdekat waktu kejadian' }}</th></tr></thead>
                  <tbody>
                    <tr v-for="p in sumberAktif.platform" :key="p.id">
                      <td><strong>{{ p.nama }}</strong><small class="cell-sub">{{ p.jenisBukti || (p.kodeAset ? `${p.kodeAset} · ${p.jaringan === 'AWSM' ? 'laporan per jam' : 'data 10 menit'}` : p.id) }}</small></td>
                      <td class="nowrap"><strong>{{ angka(p.jarakMinKm) }} km</strong><small v-if="p.jarakMaksKm - p.jarakMinKm > 0.5" class="cell-sub">s.d. {{ angka(p.jarakMaksKm) }} km</small></td>
                      <td>{{ p.jumlahRekaman }}<small v-if="sumberAktif.sumber === 'VAWS' && p.jumlahPosisiTanpaAngin" class="cell-sub">{{ p.jumlahPosisiTanpaAngin }} posisi tanpa angin</small></td>
                      <td class="nowrap">{{ formatWaktu(p.cakupan.mulaiUtc, zona, { tanpaZona: true }) }}<small class="cell-sub">s.d. {{ formatWaktu(p.cakupan.akhirUtc, zona, { tanpaZona: true }) }}</small></td>
                      <td>
                        ±{{ angka(p.interval.aktualMenit, 0) }} menit
                        <small v-if="p.interval.slotHilang" class="cell-sub warn">{{ p.interval.slotHilang }} dari {{ p.interval.slotDiharapkan }} slot hilang</small>
                        <small v-else-if="p.interval.celahBesar" class="cell-sub warn">{{ p.interval.celahBesar }} celah</small>
                        <small v-if="p.duplikat" class="cell-sub warn">{{ p.duplikat }} duplikat</small>
                      </td>
                      <td>
                        <template v-if="p.anginTerdekat">
                          <strong>{{ angin(p.anginTerdekat.kecepatanMs) }} {{ labelUnitAngin(unitAngin) }}</strong><small v-if="p.anginTerdekat.jenis === 'MAKS_1_JAM'"> (maks 1 jam)</small>
                          <template v-if="p.anginTerdekat.arahDeg !== null"> dari {{ angka(p.anginTerdekat.arahDeg, 0) }}° {{ mataAngin(p.anginTerdekat.arahDeg) }}</template>
                          <small class="cell-sub">{{ formatWaktu(p.anginTerdekat.waktuUtc, zona) }} ({{ selisih(p.anginTerdekat.selisihMenit) }}) · {{ angka(p.anginTerdekat.jarakKm) }} km</small>
                        </template>
                        <template v-else-if="p.arusTerdekat">
                          <strong>Arus {{ angka(p.arusTerdekat.kecepatanMs, 2) }} m/s</strong>
                          <template v-if="p.arusTerdekat.arahDeg !== null"> menuju {{ angka(p.arusTerdekat.arahDeg, 0) }}° {{ mataAngin(p.arusTerdekat.arahDeg) }}</template>
                          <small class="cell-sub">{{ formatWaktu(p.arusTerdekat.waktuUtc, zona) }} ({{ selisih(p.arusTerdekat.selisihMenit) }}) · titik grid {{ angka(p.arusTerdekat.jarakKm) }} km</small>
                        </template>
                        <span v-else-if="!p.gelombangTerdekat" class="muted">{{ sumberAktif.sumber?.startsWith('HF_RADAR') ? 'tidak ada arus layak' : 'tidak ada angin layak' }}</span>
                        <template v-if="p.gelombangTerdekat">
                          <strong class="swh">{{ sumberAktif.sumber?.startsWith('HF_RADAR') ? 'Hs' : 'SWH' }} {{ angka(p.gelombangTerdekat.nilaiM, 2) }} m</strong>
                          <small class="cell-sub">sampel terdekat {{ angka(p.gelombangTerdekat.jarakKm) }} km · {{ formatWaktu(p.gelombangTerdekat.waktuUtc, zona) }} ({{ selisih(p.gelombangTerdekat.selisihMenit) }})</small>
                        </template>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <h3 class="insiden-h3">Statistik variabel <small class="muted">(hanya data lolos QC)</small></h3>
              <div class="table-wrap">
                <table class="insiden-table">
                  <thead><tr><th>{{ sumberAktif.sumber === 'VAWS' ? 'Kapal' : 'Stasiun' }}</th><th v-for="kode in parameterRun.variabel" :key="kode">{{ namaVar(kode) }} ({{ unitVar(kode) }})</th></tr></thead>
                  <tbody>
                    <tr v-for="p in sumberAktif.platform" :key="p.id">
                      <td><strong>{{ p.nama }}</strong></td>
                      <td v-for="kode in parameterRun.variabel" :key="kode">{{ statistikTeks(p, kode) }}<small v-if="qcTeks(p, kode)" class="cell-sub">{{ qcTeks(p, kode) }}</small></td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <h3 class="insiden-h3">Grafik Interaktif <small class="muted">(untuk menjelajah semua data; plot laporan yang masuk DOCX tampil pada "Pratinjau DOCX" di bagian Laporan DOCX · garis merah = waktu kejadian; garis terputus = celah data{{ (sumberAktif.platform?.length || 0) > MAKS_SERI ? `; ${MAKS_SERI} terdekat ditampilkan` : '' }})</small></h3>
              <p v-if="!grafikSumber.length" class="muted">Tidak ada nilai layak untuk digambar.</p>
              <div class="insiden-charts">
                <div v-for="g in grafikSumber" :key="`${sumberAktif.sumber}-${g.kode}`" class="insiden-chart-card">
                  <strong>{{ namaVar(g.kode) }} ({{ unitVar(g.kode) }})<small v-if="g.kode === 'wind_direction'"> — arah datang (FROM)</small><small v-if="g.kode === 'current_direction'"> — arah menuju (TO)</small><small v-if="g.kode === 'water_level'"> — datum sumber belum dikonfirmasi</small></strong>
                  <InsidenChart
                    :seri="g.seri" :zona="zona" :kejadian-ms="Date.parse(parameterRun.waktuKejadianUtc)"
                    :x-min="Date.parse(hasil.jendela.mulaiUtc)" :x-max="Date.parse(hasil.jendela.akhirUtc)"
                    :y-label="unitVar(g.kode)" :unit="unitVar(g.kode)" :arah="g.kode === 'wind_direction' || g.kode === 'current_direction'" :titik-saja="sumberAktif.sumber === 'COPERNICUS_L3'"
                  />
                </div>
              </div>
            </template>
          </template>

          <details class="insiden-limits">
            <summary>Keterbatasan dan catatan interpretasi ({{ hasil.keterbatasan.length }})</summary>
            <ul><li v-for="c in hasil.keterbatasan" :key="c">{{ c }}</li></ul>
          </details>
        </template>
      </template>
    </div>

    <!-- ===================================================== LAPORAN -->
    <div class="info-card insiden-block">
      <div class="panel-heading"><h2 class="insiden-h2"><FileText />Laporan DOCX</h2></div>
      <p v-if="layanan && !layanan.layanan.siap" class="insiden-banner">Layanan analisis (grafik dan DOCX) belum berjalan, sehingga berkas laporan belum dapat dibuat.</p>

      <div v-if="run && (run.status === 'SUCCEEDED' || run.status === 'PARTIAL') && layanan?.layanan.siap" class="insiden-report-new">
        <InsidenNarasiEditor
          :run-id="run.id" :nomor-run="run.nomorRun" :boleh-ubah="Boolean(bolehUbah)" :layanan-siap="Boolean(layanan?.layanan.siap)"
          :versi="(data?.laporan || []).filter((l: any) => l.runId === run.id).sort((x: any, y: any) => x.versi - y.versi)"
          :mengesahkan="mengesahkan" @dibuat="laporanDibuat" @sahkan="sahkanFinal"
        />
      </div>

      <h3 class="insiden-h3">Versi laporan <small class="muted">(Draft dapat dibuat ulang dari narasi yang diedit; Final dikunci)</small></h3>
      <p v-if="!data?.laporan?.length" class="muted">Belum ada versi laporan.</p>
      <div v-else class="table-wrap">
        <table class="insiden-table">
          <thead><tr><th>Versi</th><th>Status</th><th>Run</th><th>Dibuat</th><th>Riwayat</th><th /></tr></thead>
          <tbody>
            <tr v-for="l in data.laporan" :key="l.id">
              <td><strong>v{{ l.versi }}</strong><small class="cell-sub">{{ (l.ukuran / 1024).toFixed(0) }} KB</small></td>
              <td><span class="status-pill" :class="l.status === 'FINAL' ? 'ACTIVE' : 'MAINTENANCE'">{{ LABEL_STATUS_LAPORAN[l.status as keyof typeof LABEL_STATUS_LAPORAN] }}</span></td>
              <td>#{{ data.run.find((r: any) => r.id === l.runId)?.nomorRun || '-' }}</td>
              <td class="nowrap">{{ formatWaktu(l.dibuatPada, zona) }}<small class="cell-sub">{{ l.dibuatOleh }}</small></td>
              <td><small v-for="h in l.riwayatStatus" :key="h.pada" class="cell-sub">{{ LABEL_STATUS_LAPORAN[h.status as keyof typeof LABEL_STATUS_LAPORAN] }} · {{ h.oleh }} · {{ formatWaktu(h.pada, zona) }}</small></td>
              <td class="insiden-row-actions">
                <a class="button ghost compact" :href="`/api/insiden/laporan/${l.id}/unduh`"><Download />Unduh</a>
                <template v-if="bolehUbah">
                  <button v-if="l.status !== 'FINAL'" class="button primary compact" type="button" :disabled="Boolean(mengesahkan)" @click="sahkanFinal(l)">
                    <CheckCircle2 />{{ mengesahkan === l.id ? 'Mengesahkan...' : 'Sahkan FINAL' }}
                  </button>
                </template>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <details class="info-card insiden-block insiden-audit">
      <summary><History />Riwayat aktivitas ({{ data?.audit?.length || 0 }})</summary>
      <ul>
        <li v-for="a in data?.audit" :key="a.pada + a.aksi"><strong>{{ LABEL_AUDIT[a.aksi] || a.aksi }}</strong> · {{ a.oleh }} · {{ formatWaktu(a.pada, zona, { detik: true }) }}<small v-if="a.detail?.berubah?.length"> — {{ a.detail.berubah.join(', ') }}</small></li>
      </ul>
    </details>
  </template>
</template>

<style scoped>
.insiden-back { display: inline-flex; gap: 6px; align-items: center; margin-bottom: 6px; color: var(--primary); font-size: 13px; font-weight: 700; }
.insiden-back svg { width: 15px; height: 15px; }
.insiden-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.insiden-hapus { color: var(--danger); }
.insiden-hapus:hover { color: #fff !important; background: var(--danger) !important; }
.insiden-msg { margin: 0 0 14px; }
.insiden-block { margin-bottom: 16px; }
.insiden-summary { display: grid; gap: 10px; grid-template-columns: repeat(5, minmax(0, 1fr)); margin-bottom: 12px; }
.insiden-summary > div { display: grid; gap: 3px; padding: 12px 14px; background: var(--th-surface, #fff); border: 1px solid var(--line); border-radius: 8px; }
.insiden-summary span { color: var(--muted); font-size: 12px; font-weight: 700; }
.insiden-summary small { color: var(--muted); font-size: 12px; }
.insiden-catatan { margin: 0 0 16px; white-space: pre-line; }
.insiden-h2 { display: inline-flex; gap: 8px; align-items: center; }
.insiden-h2 svg, .insiden-h3 svg { width: 18px; height: 18px; color: var(--primary); }
.insiden-h3 { display: flex; gap: 8px; align-items: center; margin: 22px 0 10px; font-size: 16px; }
.insiden-h3 small { font-weight: 500; }
.insiden-kosong { margin: 12px 0; padding: 12px 14px; border: 1px dashed var(--th-line, #cbd5e1); border-radius: 8px; background: var(--th-surface-2, #f8fafc); color: var(--th-text-2, #334155); font-size: 14px; line-height: 1.5; }
.insiden-run-pick { display: flex; gap: 6px; align-items: center; }
.insiden-run-pick select { max-width: 380px; }
.insiden-run-head { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-bottom: 12px; font-size: 13px; }
.insiden-banner { display: flex; gap: 8px; align-items: flex-start; margin: 0 0 12px; padding: 10px 12px; color: var(--th-warn-text, #92400e); background: var(--th-tint-warn, #fffbeb); border: 1px solid var(--th-tint-warn-line, #fde68a); border-left: 4px solid #f59e0b; border-radius: 8px; }
.insiden-banner svg { width: 17px; height: 17px; flex: 0 0 auto; margin-top: 1px; }
.insiden-sources { display: grid; gap: 10px; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); }
.insiden-source { display: grid; gap: 4px; padding: 10px 12px; background: var(--th-surface-2, #f8fafc); border: 1px solid var(--th-line, #e8edf4); border-radius: 8px; }
.insiden-source > div { display: flex; gap: 8px; justify-content: space-between; align-items: center; }
.insiden-source small { color: var(--muted); font-size: 12px; }
.insiden-source-msg { color: var(--th-warn-text, #92400e) !important; }
.insiden-tabs { margin-top: 20px; }
.insiden-table { min-width: 860px; font-size: 13px; }
.insiden-table th, .insiden-table td { padding: 9px 10px; vertical-align: top; }
.cell-sub { display: block; color: var(--muted); font-size: 12px; }
.cell-sub.warn { color: var(--th-warn-text, #b45309); }
.swh { display: block; margin-top: 4px; color: #6d28d9; }
.nowrap { white-space: nowrap; }
.insiden-charts { display: grid; gap: 14px; grid-template-columns: repeat(auto-fit, minmax(460px, 1fr)); }
.insiden-chart-card { display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; min-width: 0; overflow: hidden; padding: 12px; border: 1px solid var(--line); border-radius: 8px; }
.insiden-chart-card strong small { color: var(--muted); font-weight: 500; }
.insiden-limits { margin-top: 18px; padding: 10px 12px; background: var(--th-surface-2, #f8fafc); border: 1px solid var(--th-line, #e8edf4); border-radius: 8px; }
.insiden-limits summary { cursor: pointer; font-weight: 700; }
.insiden-limits li { margin: 6px 0; font-size: 13px; line-height: 1.5; }
.insiden-report-new { display: grid; gap: 10px; margin-bottom: 16px; padding-bottom: 16px; border-bottom: 1px solid var(--line); }
.insiden-report-new label { display: grid; gap: 5px; }
.insiden-report-new label span { font-size: 13px; font-weight: 700; }
.insiden-report-new .button { justify-self: start; }
.insiden-row-actions { display: flex; flex-wrap: wrap; gap: 6px; }
.compact { min-height: 32px; padding: 5px 10px; font-size: 12px; white-space: nowrap; }
.compact svg { width: 14px; height: 14px; }
.insiden-audit summary { display: flex; gap: 8px; align-items: center; cursor: pointer; font-weight: 700; }
.insiden-audit summary svg { width: 17px; height: 17px; color: var(--primary); }
.insiden-audit li { margin: 6px 0; font-size: 13px; }
@media (max-width: 1100px) { .insiden-summary { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 560px) { .insiden-summary { grid-template-columns: 1fr; } .insiden-charts { grid-template-columns: 1fr; } }
</style>
