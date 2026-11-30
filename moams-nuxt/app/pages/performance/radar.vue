<script setup lang="ts">
import { RefreshCw, ChevronDown, ChevronRight } from 'lucide-vue-next'
import { Activity, AlertTriangle, CheckCircle2, CircleOff, Clock3, FileWarning, FileX2, Gauge, ListChecks, Map as IkonPeta, PieChart, Radar, RadioTower, ServerCrash, TableProperties, TrendingDown, Waves } from 'lucide-vue-next'
import { AMBANG_RADAR, LABEL_STATUS_SLOT, type JamRingkas, type SeriRingkas, type StatusSlot } from '~~/shared/radar-monitoring'
import { LOKASI_RADAR } from '~~/shared/radar-lokasi'
import { LABEL_STATUS_LOKASI, NAMA_JARINGAN, kelasPersen, ringkasJaringan, ringkasLokasi, urutBerat, type JenisMasalah, type RingkasLokasi } from '~~/shared/radar-ringkasan'

/**
 * Monitoring Radar (HF Radar Array, HF Radar Monopoles, X-Band) dalam satu halaman:
 * 1. Gambaran umum: peta status lokasi dan pita 24 jam per lokasi.
 * 2. Ringkasan eksekutif: KPI, ringkasan per jaringan, dan daftar hal yang perlu perhatian.
 * 3. Rincian lengkap: isi data per produk (per berkas) dan ketersediaan per site
 *    (pengganti halaman Monitoring HF Radar lama).
 * Data dari pemeriksaan terjadwal layanan analisis (tiap 15 menit); halaman hanya
 * membaca hasil yang tersimpan.
 */
useHead({ title: 'Monitoring Radar - MOAMS' })

const hariIni = () => new Date().toISOString().slice(0, 10)
const batasTanggal = useState('radar-batas-tanggal', hariIni)
const tanggal = ref(batasTanggal.value)
const tab = ref<'SEMUA' | 'ARRAY' | 'MONO' | 'XBAND'>('SEMUA')
const TAB = [
  { id: 'SEMUA', label: 'Semua' },
  { id: 'ARRAY', label: 'HF Radar Array' },
  { id: 'MONO', label: 'HF Radar Monopoles' },
  { id: 'XBAND', label: 'X-Band' }
] as const

const { data, pending, error, refresh } = useFetch<any>('/api/radar/monitoring', {
  query: computed(() => ({ date: tanggal.value })),
  server: false,
  lazy: true
})

const aktif = ref(false)
let jeda: ReturnType<typeof setTimeout> | undefined
onMounted(() => { aktif.value = true })
onBeforeUnmount(() => clearTimeout(jeda))
// Selama pemeriksaan pertama berjalan di server, muat ulang berkala.
watch(data, (v) => {
  clearTimeout(jeda)
  if (v?.menghitung) jeda = setTimeout(() => refresh(), 8000)
})

const memeriksa = ref(false)
const pesanPeriksa = ref('')
async function periksaSekarang() {
  memeriksa.value = true
  pesanPeriksa.value = ''
  try {
    data.value = await $fetch('/api/radar/periksa', { method: 'POST', query: { date: tanggal.value } })
    terbuka.value = null
  } catch (e: any) {
    pesanPeriksa.value = e?.data?.statusMessage || e?.message || 'Pemeriksaan gagal'
  } finally {
    memeriksa.value = false
  }
}

// ---------------------------------------------------------------- gambaran umum dan ringkasan
const semuaSeri = computed<SeriRingkas[]>(() => data.value?.seri || [])
const urutanPeta = new Map(LOKASI_RADAR.map((l, i) => [l.kunci, i]))
const lokasi = computed<RingkasLokasi[]>(() => ringkasLokasi(semuaSeri.value)
  .filter(l => tab.value === 'SEMUA' || l.jaringan === tab.value)
  .sort((a, b) => (urutanPeta.get(a.kunci) ?? 99) - (urutanPeta.get(b.kunci) ?? 99)))
const jaringan = computed(() => ringkasJaringan(ringkasLokasi(semuaSeri.value)))
const perhatian = computed(() => [...lokasi.value].filter(l => l.status !== 'NORMAL' && l.masalah.length).sort(urutBerat))
const lokasiNormal = computed(() => lokasi.value.filter(l => l.status === 'NORMAL'))
const IKON_JARINGAN = { ARRAY: RadioTower, MONO: Waves, XBAND: Radar } as const
const IKON_MASALAH: Record<JenisMasalah, any> = { server: ServerCrash, tanpa: CircleOff, berhenti: CircleOff, terlambat: Clock3, rendah: TrendingDown, kosong: FileX2, sebagian: PieChart }
/** Kalimat pembuka ringkasan eksekutif dan komposisi status lokasi. */
const utama = computed(() => {
  const n = lokasi.value.length
  const kritis = lokasi.value.filter(l => l.status === 'KRITIS' || l.status === 'TIDAK_TERBACA').length
  const waspada = lokasi.value.filter(l => l.status === 'WASPADA' || l.status === 'BELUM').length
  const normal = n - kritis - waspada
  const nada = kritis ? 'buruk' : waspada ? 'waspada' : 'baik'
  const judul = !n ? 'Belum ada data lokasi.' : kritis
    ? `${kritis} dari ${n} lokasi radar bermasalah${waspada ? `, ${waspada} perlu dipantau` : ''}.`
    : waspada ? `${waspada} dari ${n} lokasi perlu dipantau; tidak ada yang bermasalah.` : `Semua ${n} lokasi radar normal.`
  const terberat = [...lokasi.value].sort(urutBerat)[0]
  const keterangan = kritis && terberat
    ? `Paling berat: ${namaLokasi(terberat)} (${terberat.masalah[0]?.judul.toLowerCase() || LABEL_STATUS_LOKASI[terberat.status].toLowerCase()}). Rincian setiap lokasi ada di kartu di bawah.`
    : 'Lokasi normal mengirim berkas tepat waktu dan berkasnya berisi data.'
  return { nada, judul, keterangan, batang: [
    { kelas: 'st-lok-KRITIS', label: 'bermasalah', n: kritis },
    { kelas: 'st-lok-WASPADA', label: 'dipantau', n: waspada },
    { kelas: 'st-lok-NORMAL', label: 'normal', n: normal }
  ].filter(b => b.n) }
})
const kelasNilai = (p: number | null | undefined) => (p ?? 0) >= AMBANG_RADAR.okPersen ? 'ok' : (p ?? 0) >= AMBANG_RADAR.warningPersen ? 'warn' : 'bad'
/** Kartu KPI dengan penjelasan arti angkanya. */
const kpiJelas = computed(() => {
  const k = data.value?.kpi
  if (!k) return []
  return [
    { ikon: FileWarning, label: 'Ketersediaan berkas', nilai: `${angka(k.rataBerkas)}%`, persen: k.rataBerkas, kelas: '', kelasMeter: kelasPersen(k.rataBerkas),
      arti: 'Berapa persen slot waktu yang sudah ada berkasnya (rata-rata semua produk).' },
    { ikon: Gauge, label: 'Ketersediaan efektif', nilai: `${angka(k.rataEfektif)}%`, persen: k.rataEfektif, kelas: kelasNilai(k.rataEfektif), kelasMeter: kelasPersen(k.rataEfektif),
      arti: 'Sama, tetapi hanya berkas yang benar-benar berisi data. Angka inilah yang menunjukkan data bisa dipakai.' },
    { ikon: FileX2, label: 'Berkas masuk tapi kosong', nilai: k.berkasMasukKosong.toLocaleString('id-ID'), kelas: k.berkasMasukKosong ? 'warn' : 'ok',
      arti: `Berkas yang tiba tetapi isinya 0 titik/vektor, rusak, atau cakupannya < ${AMBANG_RADAR.kosongPersen}% dari biasanya.` },
    { ikon: Activity, label: 'Status produk', nilai: `${k.ok} OK · ${k.warning} · ${k.notOk}`, kelas: k.notOk ? 'bad' : k.warning ? 'warn' : 'ok',
      arti: `Dari ${k.seri} produk: OK (≥ ${AMBANG_RADAR.okPersen}% efektif), WARNING (≥ ${AMBANG_RADAR.warningPersen}%), NOT OK (di bawahnya).` },
    { ikon: Clock3, label: 'Offline · terlambat', nilai: `${k.offline ?? 0} · ${k.terlambat ?? 0}`, kelas: k.offline ? 'bad' : k.terlambat ? 'warn' : 'ok',
      arti: 'Produk yang berkas terakhirnya sudah lebih dari 90 menit (offline) atau melewati batas normal (terlambat).' }
  ]
})
const namaLokasi = (l: RingkasLokasi) => `${NAMA_JARINGAN[l.jaringan]} ${l.lokasi}`
const jamSekarang = computed(() => data.value?.tanggal === new Date().toISOString().slice(0, 10) ? new Date().getUTCHours() : null)
const judulPita = (l: RingkasLokasi, j: { jam: number, persen: number | null, kosong: number }) =>
  `${namaLokasi(l)} · ${String(j.jam).padStart(2, '0')}.00 UTC: ${j.persen === null ? 'belum waktunya' : `${j.persen}% slot berisi data`}${j.kosong ? `, ${j.kosong} slot berkas kosong` : ''}`

const tabRincian = ref<'isi' | 'site'>(useRoute().query.tab === 'ketersediaan' ? 'site' : 'isi')
/** Dari peta, pita, atau daftar perhatian: buka lokasi itu di Rincian Lengkap. */
function bukaLokasi(kunci: string) {
  tabRincian.value = 'isi'
  hanyaMasalah.value = false
  grupTerbuka.value = new Set([...grupTerbuka.value, kunci])
  nextTick(() => document.getElementById(`grup-${kunci}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
}

// ---------------------------------------------------------------- ketersediaan per site (format halaman HF Radar lama)
type Sel = { slot: number, harapan: number, persen: number | null } | null
const sel = (s?: SeriRingkas): Sel => s ? { slot: s.slotBerkas, harapan: s.slotHarapan, persen: s.persenBerkas } : null
const statusRata = (n: Sel[]) => {
  const v = n.filter((x): x is NonNullable<Sel> => !!x && x.persen !== null).map(x => x.persen!)
  if (!v.length) return { rata: null as number | null, status: 'TIDAK TERBACA' }
  const r = Math.round(v.reduce((a, b) => a + b, 0) / v.length * 10) / 10
  return { rata: r, status: r >= AMBANG_RADAR.okPersen ? 'OK' : r >= AMBANG_RADAR.warningPersen ? 'WARNING' : 'NOT OK' }
}
const tabelArray = computed(() => {
  const baris: any[] = []
  for (const l of lokasi.value.filter(x => x.jaringan === 'ARRAY')) {
    const daftar = semuaSeri.value.filter(s => `${s.radar}|${s.lokasi}` === l.kunci)
    const cari = (akhir: string) => daftar.find(s => s.id.endsWith(akhir))
    const frek = ['L', 'H'].filter(f => daftar.some(s => (s.id.split('-')[2] === 'H') === (f === 'H')))
    for (const f of frek) {
      const awal = `ARRAY-${daftar[0]!.id.split('-')[1]}${f === 'H' ? '-H' : ''}-`
      // Radial per site: ARRAY-<AREA>[-H]-<site>-crad/wrad. Produk tsunami (-tsu-crad) dan seri frekuensi lain tidak termasuk.
      const situs = [...new Set(daftar
        .filter(s => s.id.startsWith(awal) && /-(crad|wrad)$/.test(s.id) && !s.id.includes('-tsu-') && !(f === 'L' && s.id.startsWith(`${awal}H-`)))
        .map(s => s.id.slice(awal.length).replace(/-(crad|wrad)$/, '')))]
      for (const st of situs) {
        const isi = { Arus: sel(cari(`${awal}${st}-crad`)), Gelombang: sel(cari(`${awal}${st}-wrad`)), Angin: sel(cari(`${awal}${st}-wrad`)) }
        baris.push({ kunci: `${l.kunci}-${f}-${st}`, lokasi: l.lokasi, unit: `${st}${f}`, gabungan: false, isi, ...statusRata(Object.values(isi)) })
      }
      const isi = { Arus: sel(daftar.find(s => s.id === `${awal}arus`)), Gelombang: sel(daftar.find(s => s.id === `${awal}gelombang`)), Angin: sel(daftar.find(s => s.id === `${awal}angin`)) }
      baris.push({ kunci: `${l.kunci}-${f}-gab`, lokasi: l.lokasi, unit: `Gabungan ${f === 'H' ? 'High' : 'Low'}`, gabungan: true, isi, ...statusRata(Object.values(isi)) })
    }
  }
  return baris
})
const tabelLain = computed(() => semuaSeri.value
  .filter(s => s.jaringan !== 'ARRAY' && (tab.value === 'SEMUA' || s.jaringan === tab.value))
  .map(s => ({ kunci: s.id, jaringan: s.jaringan, lokasi: s.lokasi, unit: s.produk, isi: sel(s), ...statusRata([sel(s)]) })))

// ---------------------------------------------------------------- kemajuan pemeriksaan
// Kemajuan pemeriksaan (persen) dari layanan analisis, ditanyakan berkala selama pemeriksaan berjalan.
const kemajuan = computed(() => {
  const st = data.value?.statistik
  if (!st || data.value?.selesai) return null
  const total = st.dibuka + st.antre
  return total ? Math.round(st.dibuka / total * 100) : null
})
const progres = ref<any>(null)
let pantauProgres: ReturnType<typeof setInterval> | undefined
async function muatKemajuan() {
  const sebelumnya = progres.value?.berjalan
  progres.value = await $fetch('/api/radar/kemajuan', { query: { date: tanggal.value } }).catch(() => null)
  // Putaran selesai (termasuk putaran lanjutan otomatis): muat hasil terbaru.
  if (sebelumnya && progres.value && !progres.value.berjalan && !memeriksa.value) refresh()
}
const perluPantau = computed(() => aktif.value && (memeriksa.value || !!data.value?.menghitung || kemajuan.value !== null || !!progres.value?.berjalan))
watch(perluPantau, (v) => {
  clearInterval(pantauProgres)
  if (!v) return
  muatKemajuan()
  pantauProgres = setInterval(muatKemajuan, 1500)
}, { immediate: true })
onBeforeUnmount(() => clearInterval(pantauProgres))
const tampilProgres = computed(() => memeriksa.value || !!data.value?.menghitung || kemajuan.value !== null || !!progres.value?.berjalan)
const nilaiProgres = computed(() => {
  const l = progres.value?.layanan
  if (l?.berjalan || memeriksa.value) return l?.persen ?? 0
  return kemajuan.value ?? (l ? 100 : 0)
})
const labelProgres = computed(() => nilaiProgres.value >= 100 && !progres.value?.layanan?.berjalan ? 'Selesai, memuat hasil terbaru'
  : memeriksa.value ? 'Memeriksa berkas di server radar'
  : data.value?.menghitung ? 'Tanggal ini belum pernah diperiksa: pemeriksaan sedang berjalan'
    : 'Memeriksa berkas yang masih antre (putaran lanjutan otomatis)')
const keteranganProgres = computed(() => {
  const l = progres.value?.layanan
  const bagian = [`${l?.tugasSelesai ?? 0} dari ${l?.tugasTotal ?? 13} server radar selesai`, `${(l?.dibuka ?? data.value?.statistik?.dibuka ?? 0).toLocaleString('id-ID')} berkas dibuka`]
  if (progres.value?.putaran > 1) bagian.push(`putaran ${progres.value.putaran}`)
  if (!l?.berjalan && data.value?.statistik?.antre) bagian.push(`${data.value.statistik.antre.toLocaleString('id-ID')} berkas antre`)
  return bagian.join(' · ')
})

const hanyaMasalah = ref(false)
const bermasalah = (s: SeriRingkas) => (s.status !== 'OK' && s.status !== 'BELUM WAKTUNYA') || s.statusTunda === 'OFFLINE' || s.statusTunda === 'TERLAMBAT'
const seri = computed<SeriRingkas[]>(() => (data.value?.seri || []).filter((s: SeriRingkas) => tab.value === 'SEMUA' || s.jaringan === tab.value))
type Grup = { kunci: string, radar: string, lokasi: string, seri: SeriRingkas[], tampil: SeriRingkas[], ok: number, warning: number, notOk: number, offline: number, pesan: string }
const grup = computed<Grup[]>(() => {
  const peta = new Map<string, Grup>()
  for (const s of seri.value) {
    const kunci = `${s.radar}|${s.lokasi}`
    if (!peta.has(kunci)) peta.set(kunci, { kunci, radar: s.radar, lokasi: s.lokasi, seri: [], tampil: [], ok: 0, warning: 0, notOk: 0, offline: 0, pesan: '' })
    const g = peta.get(kunci)!
    g.seri.push(s)
    if (!hanyaMasalah.value || bermasalah(s)) g.tampil.push(s)
    if (s.status === 'OK') g.ok++
    else if (s.status === 'WARNING') g.warning++
    else if (s.status === 'NOT OK' || s.status === 'TIDAK TERBACA') g.notOk++
    if (s.statusTunda === 'OFFLINE') g.offline++
    if (!s.ok && !g.pesan) g.pesan = s.pesan
  }
  return [...peta.values()].filter(g => g.tampil.length)
})
// Lokasi dilipat secara bawaan (bisa >100 produk); lokasi bermasalah dibuka pengguna sesuai kebutuhan.
const grupTerbuka = ref(new Set<string>())
const grupBuka = (k: string) => grupTerbuka.value.has(k)
function alihGrup(k: string) {
  const s = new Set(grupTerbuka.value)
  if (s.has(k)) s.delete(k)
  else s.add(k)
  grupTerbuka.value = s
}
const semuaTerbuka = computed(() => grup.value.length > 0 && grup.value.every(g => grupTerbuka.value.has(g.kunci)))
function alihSemua() {
  grupTerbuka.value = semuaTerbuka.value ? new Set() : new Set(grup.value.map(g => g.kunci))
}
const kelompokBaru = (g: Grup, i: number) => !!g.tampil[i]?.kelompok && g.tampil[i]!.kelompok !== g.tampil[i - 1]?.kelompok
const LABEL_TUNDA = { ONLINE: 'Online', TERLAMBAT: 'Terlambat', OFFLINE: 'Offline' } as const
const kelasTunda = (s: string | null) => ({ ONLINE: 'ACTIVE', TERLAMBAT: 'MAINTENANCE', OFFLINE: 'INACTIVE' } as Record<string, string>)[s || ''] || ''
const teksTunda = (m: number | null) => m === null ? '' : m < 60 ? `${m} mnt` : `${Math.floor(m / 60)} j ${m % 60} mnt`

const angka = (v: number | null | undefined, d = 1) => v === null || v === undefined ? '-' : v.toLocaleString('id-ID', { maximumFractionDigits: d, minimumFractionDigits: d })
const kelasStatus = (s: string) => ({ OK: 'ACTIVE', WARNING: 'MAINTENANCE', 'NOT OK': 'INACTIVE', 'TIDAK TERBACA': 'INACTIVE' } as Record<string, string>)[s] || ''
const selisihBesar = (s: SeriRingkas) => s.tingkat === 'ISI' && s.persenBerkas !== null && s.persenEfektif !== null && s.persenBerkas - s.persenEfektif >= 20
const judulJam = (s: SeriRingkas, j: JamRingkas) => {
  const jam = `${String(j.jam).padStart(2, '0')}.00–${String(j.jam).padStart(2, '0')}.59 UTC`
  if (j.status === 'MENDATANG') return `${jam}: belum waktunya`
  const isi = s.tingkat === 'ISI' ? `, ${j.efektif} berisi, ${j.kosong} kosong` : ''
  return `${jam}: ${LABEL_STATUS_SLOT[j.status]} — ${j.ada}/${j.harapan} slot ada berkas${isi}, ${j.berkas} berkas${j.titikMaks !== null ? `, titik valid maks ${j.titikMaks.toLocaleString('id-ID')}` : ''}`
}
const waktuWib = (iso?: string) => iso ? new Date(iso).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' }) + ' WIB' : '-'
const LEGENDA: StatusSlot[] = ['LENGKAP', 'SEBAGIAN', 'KOSONG', 'TIDAK_ADA', 'BELUM', 'ADA', 'TIDAK_TERBACA', 'MENDATANG']

// ---------------------------------------------------------------- rincian
const terbuka = ref<string | null>(null)
const rincian = ref<any>(null)
const memuatRincian = ref(false)
const semuaBerkas = ref(false)
async function buka(s: SeriRingkas) {
  if (terbuka.value === s.id) { terbuka.value = null; return }
  terbuka.value = s.id
  rincian.value = null
  semuaBerkas.value = false
  memuatRincian.value = true
  try {
    rincian.value = await $fetch('/api/radar/monitoring', { query: { date: tanggal.value, seri: s.id } })
  } finally {
    memuatRincian.value = false
  }
}
watch(tanggal, () => { terbuka.value = null })
const berkasTampil = computed(() => {
  const b = rincian.value?.berkas || []
  return semuaBerkas.value ? b : b.filter((x: any) => x.status === 'KOSONG' || x.status === 'SEBAGIAN')
})
const menit = (w: string) => { const [h, m] = w.split(':').map(Number); return (h || 0) * 60 + (m || 0) }
// Grafik isi per berkas: tinggi batang = titik valid, garis putus = acuan normal.
const grafik = computed(() => {
  const b = (rincian.value?.berkas || []).filter((x: any) => x.dicek)
  if (!b.length) return null
  const maks = Math.max(rincian.value?.acuan || 0, ...b.map((x: any) => x.titik || 0), 1)
  const L = 720, T = 120
  return {
    L, T, maks,
    acuanY: rincian.value?.acuan ? T - rincian.value.acuan / maks * T : null,
    batang: b.map((x: any) => ({
      x: menit(x.waktu) / 1440 * L,
      h: Math.max(x.titik ? 2 : 0, (x.titik || 0) / maks * T),
      status: x.status,
      judul: `${x.waktu} UTC · ${x.nama} · ${(x.titik ?? 0).toLocaleString('id-ID')} titik valid${x.alasan ? ` · ${x.alasan}` : ''}`
    }))
  }
})
const ukuran = (b: number) => b >= 1048576 ? `${angka(b / 1048576)} MB` : b >= 1024 ? `${angka(b / 1024, 0)} KB` : `${b} B`
</script>

<template>
  <section class="section-header">
    <div>
      <h1>Monitoring Radar</h1>
      <p>Kondisi HF Radar Array, HF Radar Monopoles, dan X-Band dalam satu halaman: apakah berkas masuk tepat waktu <strong>dan benar-benar berisi data</strong>. Diperiksa otomatis tiap 15 menit (hari UTC).</p>
    </div>
  </section>

  <div class="performance-panel radar-panel">
    <section class="info-card radar-toolbar">
      <label>
        <span>Tanggal (UTC)</span>
        <input v-model="tanggal" type="date" :max="batasTanggal" />
      </label>
      <div class="radar-tabs" role="tablist">
        <button v-for="t in TAB" :key="t.id" type="button" class="button" :class="tab === t.id ? 'primary' : 'ghost'" role="tab" :aria-selected="tab === t.id" @click="tab = t.id">{{ t.label }}</button>
      </div>
      <button class="button ghost" type="button" :disabled="memeriksa || data?.menghitung" @click="periksaSekarang()">
        <span v-if="memeriksa" class="putar" aria-hidden="true" /><RefreshCw v-else />{{ memeriksa ? 'Memeriksa...' : 'Periksa sekarang' }}
      </button>
      <small class="muted">
        <template v-if="data?.dibuat">Diperiksa {{ waktuWib(data.dibuat) }}<template v-if="data.statistik"> · {{ data.statistik.dibuka }} berkas baru dibuka dalam {{ angka(data.statistik.detik) }} detik</template><template v-if="!data.selesai"> · sebagian berkas masih antre</template></template>
      </small>
    </section>

    <ProgressBar v-if="tampilProgres" :nilai="nilaiProgres" :label="labelProgres" :keterangan="keteranganProgres" />
    <p v-if="pesanPeriksa" class="alert">{{ pesanPeriksa }}</p>
    <p v-if="error" class="alert">Data Monitoring Radar tidak dapat diambil: {{ (error.data as any)?.statusMessage || error.message }}</p>
    <template v-else-if="(aktif && pending && !data) || (data?.menghitung && !data?.seri)">
      <div class="skel-halaman" role="status" aria-label="Memuat Monitoring Radar">
        <SkeletonKpi :jumlah="5" />
        <div class="skel-panel"><SkeletonTabel :baris="10" :kolom="6" /></div>
      </div>
    </template>

    <template v-if="data?.seri">
      <!-- 1. Gambaran umum -->
      <section class="radar-bagian">
        <div class="radar-bagian-judul"><IkonPeta /><div><h2>Gambaran Umum</h2><p class="muted">Warna penanda = kondisi lokasi hari ini. Pita = persentase slot per jam yang berkasnya berisi data. Klik lokasi untuk melihat rinciannya.</p></div></div>
        <div class="radar-gambaran">
          <ClientOnly>
            <RadarPeta :lokasi="lokasi" @pilih="bukaLokasi" />
            <template #fallback><SkeletonBlok h="380px" r="10px" /></template>
          </ClientOnly>
          <div class="info-card radar-pita-lokasi">
            <div class="pita-lokasi-kepala"><span>Lokasi</span><span class="pita-jam"><span>00</span><span>06</span><span>12</span><span>18</span><span>23 UTC</span></span></div>
            <button v-for="l in lokasi" :key="l.kunci" type="button" class="pita-lokasi-baris" :title="`${namaLokasi(l)}: ${LABEL_STATUS_LOKASI[l.status]}`" @click="bukaLokasi(l.kunci)">
              <span class="pita-lokasi-nama"><i class="titik-status" :class="`st-lok-${l.status}`" />{{ l.lokasi }}<small>{{ NAMA_JARINGAN[l.jaringan] }}</small></span>
              <span class="pita-lokasi-sel">
                <i v-for="j in l.jam" :key="j.jam" :class="[kelasPersen(j.persen), { kini: j.jam === jamSekarang }]" :title="judulPita(l, j)" />
              </span>
            </button>
            <div class="pita-lokasi-legenda">
              <span><i class="p-ok" />≥ {{ AMBANG_RADAR.okPersen }}%</span><span><i class="p-warn" />≥ {{ AMBANG_RADAR.warningPersen }}%</span>
              <span><i class="p-low" />&lt; {{ AMBANG_RADAR.warningPersen }}%</span><span><i class="p-nol" />tidak ada data</span><span><i class="p-na" />belum waktunya</span>
            </div>
          </div>
        </div>
      </section>

      <!-- 2. Ringkasan eksekutif -->
      <section class="radar-bagian">
        <div class="radar-bagian-judul"><ListChecks /><div><h2>Ringkasan Eksekutif</h2><p class="muted">Kondisi tanggal {{ data.tanggal }} (UTC) · diperiksa {{ waktuWib(data.dibuat) }}</p></div></div>

        <div class="ringkas-utama" :class="`nada-${utama.nada}`">
          <div class="ringkas-utama-ikon"><component :is="utama.nada === 'baik' ? CheckCircle2 : AlertTriangle" /></div>
          <div class="ringkas-utama-isi">
            <strong>{{ utama.judul }}</strong>
            <p>{{ utama.keterangan }}</p>
            <div class="komposisi" role="img" :aria-label="utama.judul">
              <span v-for="b in utama.batang" :key="b.kelas" :class="b.kelas" :style="{ flex: b.n }" :title="`${b.n} lokasi ${b.label}`">{{ b.n }} {{ b.label }}</span>
            </div>
          </div>
        </div>

        <div class="kpi-jelas">
          <article v-for="k in kpiJelas" :key="k.label" class="info-card">
            <div class="kpi-jelas-kepala"><component :is="k.ikon" /><span>{{ k.label }}</span></div>
            <strong :class="k.kelas">{{ k.nilai }}</strong>
            <div v-if="k.persen !== undefined" class="kpi-meter"><i :class="k.kelasMeter" :style="{ width: `${Math.min(100, k.persen ?? 0)}%` }" /></div>
            <p>{{ k.arti }}</p>
          </article>
        </div>

        <div class="radar-jaringan">
          <article v-for="j in jaringan" :key="j.jaringan" class="info-card">
            <div class="jaringan-kepala"><component :is="IKON_JARINGAN[j.jaringan]" /><strong>{{ j.nama }}</strong><span class="muted">{{ j.lokasi }} lokasi</span></div>
            <div class="jaringan-angka">
              <span class="ok"><b>{{ j.normal }}</b> normal</span><span class="warn"><b>{{ j.waspada }}</b> dipantau</span><span class="bad"><b>{{ j.kritis }}</b> bermasalah</span>
            </div>
            <div class="jaringan-batang" :title="`${j.normal} normal, ${j.waspada} perlu dipantau, ${j.kritis} bermasalah`">
              <i class="st-lok-NORMAL" :style="{ flex: j.normal }" /><i class="st-lok-WASPADA" :style="{ flex: j.waspada }" /><i class="st-lok-KRITIS" :style="{ flex: j.kritis }" />
            </div>
            <small class="muted">Rata-rata ketersediaan efektif {{ angka(j.rataEfektif) }}%</small>
          </article>
        </div>

        <h3 class="subjudul"><AlertTriangle class="bad" />Perlu perhatian <span class="muted">({{ perhatian.length }} lokasi, paling berat di atas)</span></h3>
        <p v-if="!perhatian.length" class="info-card muted">Tidak ada. Semua lokasi mengirim berkas tepat waktu dan berkasnya berisi data.</p>
        <div v-else class="kartu-lokasi-grid">
          <article v-for="l in perhatian" :key="l.kunci" class="kartu-lokasi" :class="`lok-${l.status}`">
            <header>
              <component :is="IKON_JARINGAN[l.jaringan]" class="kartu-lokasi-ikon" />
              <div><strong>{{ l.lokasi }}</strong><small>{{ NAMA_JARINGAN[l.jaringan] }}</small></div>
              <span class="status-pill" :class="`lok-${l.status}`">{{ LABEL_STATUS_LOKASI[l.status] }}</span>
            </header>
            <div class="kartu-lokasi-angka">
              <div><strong>{{ angka(l.rataEfektif) }}%</strong><span>ketersediaan efektif</span></div>
              <div class="kpi-meter"><i :class="kelasPersen(l.rataEfektif)" :style="{ width: `${Math.min(100, l.rataEfektif ?? 0)}%` }" /></div>
              <small class="muted">{{ l.ok }} dari {{ l.produk }} produk OK<template v-if="l.terakhirBerkas"> · berkas terakhir {{ l.terakhirBerkas.slice(0, 5) }} UTC</template></small>
            </div>
            <div class="mini-pita" :title="`Pita 24 jam ${namaLokasi(l)}`">
              <i v-for="j in l.jam" :key="j.jam" :class="kelasPersen(j.persen)" :title="judulPita(l, j)" />
            </div>
            <ul class="masalah">
              <li v-for="m in l.masalah" :key="m.jenis" :class="`m-${m.jenis}`">
                <component :is="IKON_MASALAH[m.jenis]" class="masalah-ikon" />
                <div>
                  <strong>{{ m.judul }}</strong>
                  <p>{{ m.keterangan }}</p>
                  <div v-if="m.produk.length" class="chip-produk">
                    <span v-for="p in m.produk.slice(0, 6)" :key="p">{{ p }}</span>
                    <span v-if="m.produk.length > 6" class="lainnya">+{{ m.produk.length - 6 }} lainnya</span>
                  </div>
                </div>
              </li>
            </ul>
            <button type="button" class="button ghost kartu-lokasi-buka" @click="bukaLokasi(l.kunci)">Lihat rincian produk <ChevronRight /></button>
          </article>
        </div>

        <h3 class="subjudul"><CheckCircle2 class="ok" />Normal <span class="muted">({{ lokasiNormal.length }} lokasi: semua produk tepat waktu dan berisi data)</span></h3>
        <p v-if="!lokasiNormal.length" class="info-card muted">Belum ada lokasi yang seluruh produknya normal.</p>
        <div v-else class="chip-normal">
          <button v-for="l in lokasiNormal" :key="l.kunci" type="button" @click="bukaLokasi(l.kunci)">
            <component :is="IKON_JARINGAN[l.jaringan]" />{{ namaLokasi(l) }}<b>{{ angka(l.rataEfektif) }}%</b>
          </button>
        </div>
      </section>

      <!-- 3. Rincian lengkap -->
      <section id="rincian" class="radar-bagian">
        <div class="radar-bagian-judul"><TableProperties /><div><h2>Rincian Lengkap</h2><p class="muted">Isi data setiap produk sampai tingkat berkas, dan ketersediaan berkas per site.</p></div></div>
        <div class="radar-tabs" role="tablist">
          <button type="button" class="button" :class="tabRincian === 'isi' ? 'primary' : 'ghost'" role="tab" :aria-selected="tabRincian === 'isi'" @click="tabRincian = 'isi'">Isi data per produk</button>
          <button type="button" class="button" :class="tabRincian === 'site' ? 'primary' : 'ghost'" role="tab" :aria-selected="tabRincian === 'site'" @click="tabRincian = 'site'">Ketersediaan per site</button>
        </div>
      </section>

      <section v-show="tabRincian === 'isi'" class="info-card">
        <div class="radar-alat">
          <div class="radar-legenda" aria-label="Legenda pita 24 jam">
            <span v-for="s in LEGENDA" :key="s"><i class="sel" :class="`st-${s}`" />{{ LABEL_STATUS_SLOT[s] }}</span>
          </div>
          <label class="radar-cek"><input v-model="hanyaMasalah" type="checkbox" /> Hanya yang bermasalah</label>
          <button class="button ghost" type="button" @click="alihSemua()">{{ semuaTerbuka ? 'Tutup semua lokasi' : 'Buka semua lokasi' }}</button>
        </div>
        <div class="table-wrap">
          <table class="radar-table">
            <thead>
              <tr>
                <th>Produk</th>
                <th class="num">Berkas</th>
                <th class="num">Efektif</th>
                <th>Berkas terakhir (UTC)</th>
                <th>Status</th>
                <th class="pita-kepala"><span>00</span><span>06</span><span>12</span><span>18</span><span>23</span></th>
              </tr>
            </thead>
            <tbody>
              <template v-for="g in grup" :key="g.kunci">
                <tr :id="`grup-${g.kunci}`" class="grup" tabindex="0" :aria-expanded="grupBuka(g.kunci)" @click="alihGrup(g.kunci)" @keydown.enter="alihGrup(g.kunci)">
                  <td colspan="6">
                    <component :is="grupBuka(g.kunci) ? ChevronDown : ChevronRight" class="ikon" />
                    {{ g.radar }} · {{ g.lokasi }}
                    <span class="grup-ringkas">
                      {{ g.seri.length }} produk ·
                      <span class="ok">{{ g.ok }} OK</span><template v-if="g.warning"> · <span class="warn">{{ g.warning }} WARNING</span></template><template v-if="g.notOk"> · <span class="bad">{{ g.notOk }} NOT OK</span></template><template v-if="g.offline"> · <span class="bad">{{ g.offline }} offline</span></template>
                    </span>
                    <small v-if="g.pesan" class="bad"> — {{ g.pesan }}</small>
                  </td>
                </tr>
                <template v-for="(s, i) in (grupBuka(g.kunci) ? g.tampil : [])" :key="s.id">
                  <tr v-if="kelompokBaru(g, i)" class="subgrup"><td colspan="6">{{ s.kelompok }}</td></tr>
                  <tr class="baris" :class="{ terbuka: terbuka === s.id }" tabindex="0" @click="buka(s)" @keydown.enter="buka(s)">
                    <td>
                      <component :is="terbuka === s.id ? ChevronDown : ChevronRight" class="ikon" />
                      {{ s.produk }}
                      <small v-if="s.tingkat === 'KETERSEDIAAN'" class="cell-sub">hanya keberadaan berkas (data pemeriksaan lama)</small>
                      <small v-else-if="s.alasanUtama" class="cell-sub warn">{{ s.alasanUtama }}</small>
                    </td>
                    <td class="num nowrap">{{ angka(s.persenBerkas) }}%<small class="cell-sub">{{ s.slotBerkas }}/{{ s.slotHarapan }} slot</small></td>
                    <td class="num nowrap">
                      <template v-if="s.tingkat === 'ISI'"><strong>{{ angka(s.persenEfektif) }}%</strong><span v-if="selisihBesar(s)" class="warn" title="Banyak berkas masuk tetapi kosong"> ⚠</span><small class="cell-sub">{{ s.berkasKosong }} berkas kosong</small></template>
                      <span v-else class="muted">-</span>
                    </td>
                    <td class="nowrap">
                      {{ s.terakhirBerkas?.slice(0, 5) || '-' }}
                      <span v-if="s.statusTunda" class="status-pill mini" :class="kelasTunda(s.statusTunda)" :title="`${teksTunda(s.tundaMenit)} sejak berkas terakhir sampai pemeriksaan`">{{ LABEL_TUNDA[s.statusTunda] }}</span>
                      <small v-if="s.tundaMenit !== null && s.statusTunda !== 'ONLINE'" class="cell-sub warn">{{ s.terakhirBerkas ? `${teksTunda(s.tundaMenit)} lalu` : 'belum ada berkas hari ini' }}</small>
                      <small v-if="s.terakhirBerisi && s.terakhirBerkas !== s.terakhirBerisi" class="cell-sub warn">terakhir berisi {{ s.terakhirBerisi.slice(0, 5) }}</small>
                    </td>
                    <td><span class="status-pill" :class="kelasStatus(s.status)">{{ s.status }}</span></td>
                    <td class="pita-sel">
                      <div class="pita">
                        <i v-for="j in s.jam" :key="j.jam" class="sel" :class="`st-${j.status}`" :title="judulJam(s, j)" />
                      </div>
                    </td>
                  </tr>
                  <tr v-if="terbuka === s.id" class="rincian">
                    <td colspan="6">
                      <div v-if="memuatRincian" class="skel-halaman" role="status" aria-label="Memuat rincian berkas">
                        <SkeletonBlok w="45%" h="14px" />
                        <SkeletonBlok h="120px" r="8px" />
                        <SkeletonTabel :baris="4" :kolom="7" />
                      </div>
                      <template v-else-if="rincian">
                        <div class="rincian-kepala">
                          <strong>{{ s.radar }} {{ s.lokasi }} — {{ s.produk }}</strong>
                          <small class="muted">
                            {{ s.jumlahBerkas }} berkas · {{ s.berkasKosong }} kosong · {{ s.berkasSebagian }} sebagian<template v-if="s.belumDicek"> · {{ s.belumDicek }} belum dicek</template>
                            <template v-if="rincian.acuan"> · acuan normal {{ rincian.acuan.toLocaleString('id-ID') }} titik valid (persentil 90, median 30 hari)</template>
                            <template v-if="s.sampel && s.id.includes('-tsu-')"> · berkas tsunami muncul tiap ±33 detik: 1 berkas per slot 10 menit dibuka isinya, jumlah berkas per slot di kolom "Berkas di slot"</template>
                          </small>
                        </div>
                        <figure v-if="grafik" class="grafik">
                          <figcaption class="muted">Titik/vektor valid per berkas sepanjang hari (UTC)</figcaption>
                          <svg :viewBox="`0 -4 ${grafik.L} ${grafik.T + 12}`" preserveAspectRatio="none" role="img" :aria-label="`Titik valid per berkas, maksimum ${grafik.maks}`">
                            <line x1="0" :x2="grafik.L" :y1="grafik.T" :y2="grafik.T" class="sumbu" />
                            <rect v-for="(b, i) in grafik.batang" :key="i" :x="b.x" :y="grafik.T - b.h" width="2.4" :height="b.h || 0" rx="1" :class="`bt-${b.status}`"><title>{{ b.judul }}</title></rect>
                            <rect v-for="(b, i) in grafik.batang.filter((x: any) => x.status === 'KOSONG')" :key="`k${i}`" :x="b.x - 0.5" :y="grafik.T + 2" width="3.4" height="5" class="bt-KOSONG"><title>{{ b.judul }}</title></rect>
                            <line v-if="grafik.acuanY !== null" x1="0" :x2="grafik.L" :y1="grafik.acuanY" :y2="grafik.acuanY" class="acuan" />
                          </svg>
                          <div class="grafik-sumbu"><span>00.00</span><span>06.00</span><span>12.00</span><span>18.00</span><span>24.00</span></div>
                          <small class="muted">Garis putus-putus = acuan normal. Tanda merah di bawah sumbu = berkas kosong. Arahkan kursor ke batang untuk rincian.</small>
                        </figure>
                        <div class="rincian-alat">
                          <label><input v-model="semuaBerkas" type="checkbox" /> Tampilkan semua berkas ({{ rincian.berkas.length }})</label>
                        </div>
                        <div class="table-wrap rincian-tabel">
                          <table>
                            <thead><tr><th>Waktu (UTC)</th><th>Berkas</th><th v-if="s.sampel" class="num">Berkas di slot</th><th class="num">Ukuran</th><th class="num">Titik valid</th><th>Komponen</th><th>Status</th><th>Keterangan</th></tr></thead>
                            <tbody>
                              <tr v-for="b in berkasTampil.slice(0, 500)" :key="b.nama">
                                <td class="nowrap">{{ b.waktu }}</td>
                                <td class="nama">{{ b.nama }}</td>
                                <td v-if="s.sampel" class="num">{{ b.jumlah ?? '-' }}</td>
                                <td class="num nowrap">{{ ukuran(b.ukuran) }}</td>
                                <td class="num">{{ b.titik === null ? '-' : b.titik.toLocaleString('id-ID') }}<small v-if="b.total" class="cell-sub">dari {{ b.total.toLocaleString('id-ID') }}</small></td>
                                <td><small v-for="(n, k) in (b.komponen || {})" :key="k" class="cell-sub" :class="{ bad: !n }">{{ k }}: {{ n.toLocaleString('id-ID') }}</small></td>
                                <td><span class="sel-teks"><i class="sel" :class="`st-${b.status}`" />{{ LABEL_STATUS_SLOT[b.status as StatusSlot] }}</span></td>
                                <td><small>{{ b.alasan }}</small></td>
                              </tr>
                              <tr v-if="!berkasTampil.length"><td :colspan="s.sampel ? 8 : 7" class="muted">Tidak ada berkas kosong atau sebagian. Centang "Tampilkan semua berkas" untuk melihat seluruhnya.</td></tr>
                            </tbody>
                          </table>
                        </div>
                      </template>
                    </td>
                  </tr>
                </template>
              </template>
            </tbody>
          </table>
        </div>
      </section>
      <section v-show="tabRincian === 'site'" class="info-card">
        <p class="muted">Jumlah slot waktu yang ada berkasnya dibanding yang diharapkan pada tanggal ini (mode tsunami: arus 96, gelombang/angin 72 per hari; mode oseanografi 48 per frekuensi; Monopoles dan X-Band 144 slot 10 menit). Status: OK ≥ {{ AMBANG_RADAR.okPersen }}%, WARNING ≥ {{ AMBANG_RADAR.warningPersen }}%.</p>
        <div v-if="tabelArray.length" class="table-wrap">
          <h3 class="tabel-judul">HF Radar Array (WERA)</h3>
          <table class="radar-table site-table">
            <thead><tr><th>Area</th><th>Site</th><th>Arus</th><th>Gelombang</th><th>Angin</th><th class="num">Rata-rata</th><th>Status</th></tr></thead>
            <tbody>
              <tr v-for="b in tabelArray" :key="b.kunci" :class="{ gabungan: b.gabungan }">
                <td>{{ b.lokasi }}</td><td>{{ b.unit }}</td>
                <td v-for="k in ['Arus', 'Gelombang', 'Angin']" :key="k" class="nowrap">
                  <template v-if="b.isi[k]">{{ b.isi[k].slot }}/{{ b.isi[k].harapan }}<span class="mini-batang"><i :class="kelasPersen(b.isi[k].persen)" :style="{ width: `${Math.min(100, b.isi[k].persen ?? 0)}%` }" /></span><small class="cell-sub">{{ angka(b.isi[k].persen) }}%</small></template>
                  <span v-else class="muted">-</span>
                </td>
                <td class="num"><strong>{{ angka(b.rata) }}%</strong></td>
                <td><span class="status-pill" :class="kelasStatus(b.status)">{{ b.status }}</span></td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-if="tabelLain.length" class="table-wrap">
          <h3 class="tabel-judul">HF Radar Monopoles (CODAR) dan X-Band</h3>
          <table class="radar-table site-table">
            <thead><tr><th>Jaringan</th><th>Lokasi</th><th>Produk</th><th>Slot terisi</th><th class="num">Ketersediaan</th><th>Status</th></tr></thead>
            <tbody>
              <tr v-for="b in tabelLain" :key="b.kunci">
                <td>{{ NAMA_JARINGAN[b.jaringan] }}</td><td>{{ b.lokasi }}</td><td>{{ b.unit }}</td>
                <td class="nowrap"><template v-if="b.isi">{{ b.isi.slot }}/{{ b.isi.harapan }}<span class="mini-batang"><i :class="kelasPersen(b.isi.persen)" :style="{ width: `${Math.min(100, b.isi.persen ?? 0)}%` }" /></span></template></td>
                <td class="num"><strong>{{ angka(b.rata) }}%</strong></td>
                <td><span class="status-pill" :class="kelasStatus(b.status)">{{ b.status }}</span></td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
      <p class="muted">
        Ketersediaan berkas = slot waktu yang ada berkasnya. Ketersediaan efektif = slot yang berkasnya benar-benar berisi data
        (≥ {{ AMBANG_RADAR.kosongPersen }}% cakupan normal; ≥ {{ AMBANG_RADAR.lengkapPersen }}% dihitung lengkap).
        Status harian: OK ≥ {{ AMBANG_RADAR.okPersen }}%, WARNING ≥ {{ AMBANG_RADAR.warningPersen }}% ketersediaan efektif.
        Untuk hari ini, slot {{ AMBANG_RADAR.tundaMenit }} menit terakhir belum dihitung karena berkas biasanya terlambat masuk.
        Status berkas terakhir (hari ini): Online bila ≤ 55 menit (Array) atau ≤ 35 menit (Monopoles), Terlambat bila ≤ 90 menit, selebihnya Offline,
        mengikuti DELAY_RULES konfigurasi monitoring HF Radar. Radial Monopoles &lt; 30 KB dan total &lt; 10 KB dihitung sebagian (FILE_RULES).
        Isi semua berkas dibuka, kecuali produk tsunami (satu berkas per slot 10 menit).
      </p>
    </template>
  </div>
</template>

<style scoped>
.radar-panel { display: grid; gap: 16px; }
.radar-toolbar { display: flex; flex-wrap: wrap; gap: 12px; align-items: flex-end; }
.radar-toolbar label { display: grid; gap: 4px; }
.radar-toolbar small { flex: 1 1 260px; }
.radar-tabs { display: flex; flex-wrap: wrap; gap: 6px; }
.radar-kpi { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 12px; }
.radar-kpi article { display: grid; gap: 4px; }
.radar-kpi span { color: var(--muted); font-size: 12px; font-weight: 700; text-transform: uppercase; }
.radar-kpi strong { font-size: 26px; }
.radar-kpi strong span { font-size: inherit; text-transform: none; }
.radar-kpi small { color: var(--muted); }
@media (max-width: 960px) { .radar-kpi { grid-template-columns: repeat(2, minmax(0, 1fr)); } }

.radar-legenda { display: flex; flex-wrap: wrap; gap: 6px 16px; margin-bottom: 12px; font-size: 12px; color: var(--muted); }
.radar-legenda span, .sel-teks { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }

.radar-table { width: 100%; }
.radar-table .num { text-align: right; }
.radar-table .cell-sub { display: block; margin-top: 2px; color: var(--muted); font-size: 11px; font-weight: 500; }
.radar-table .cell-sub.warn, .warn { color: var(--th-warn-text, #b45309); }
.ok { color: var(--th-ok-text, #15803d); }
.bad, .cell-sub.bad { color: var(--th-danger-text, #b42318); }
.radar-table tr.grup { cursor: pointer; }
.radar-table tr.grup td { background: var(--th-surface-2, #f8fafc); font-weight: 700; padding-top: 10px; }
.radar-table tr.grup:focus-visible { outline: 2px solid var(--primary); outline-offset: -2px; }
.grup-ringkas { margin-left: 10px; font-weight: 500; font-size: 12px; color: var(--muted); }
.radar-table tr.subgrup td { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; color: var(--muted); padding: 8px 8px 4px 28px; }
.radar-alat { display: flex; flex-wrap: wrap; gap: 8px 16px; align-items: center; margin-bottom: 12px; }
.radar-alat .radar-legenda { flex: 1 1 420px; margin-bottom: 0; }
.radar-cek { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; cursor: pointer; }
.radar-cek input[type=checkbox] { width: 16px; height: 16px; min-height: 0; margin: 0; padding: 0; }
.status-pill.mini { font-size: 10px; padding: 1px 6px; margin-left: 4px; vertical-align: 1px; }
.radar-table tr.baris { cursor: pointer; }
.radar-table tr.baris:hover td, .radar-table tr.baris.terbuka td { background: var(--th-surface-2, #f8fafc); }
.radar-table tr.baris:focus-visible { outline: 2px solid var(--primary); outline-offset: -2px; }
.ikon { width: 14px; height: 14px; vertical-align: -2px; color: var(--muted); }

.pita-kepala { min-width: 300px; }
.pita-kepala { display: flex; justify-content: space-between; font-weight: 500; color: var(--muted); font-size: 11px; }
.pita-sel { min-width: 300px; }
.pita { display: grid; grid-template-columns: repeat(24, 1fr); gap: 2px; }
.pita .sel { width: auto; height: 18px; }

/* Sel status: warna + pola, sehingga tidak bergantung warna saja. */
.sel { display: inline-block; width: 12px; height: 12px; border-radius: 3px; box-sizing: border-box; }
.st-LENGKAP { background: var(--ok, #15803d); }
.st-SEBAGIAN { background: var(--warning, #d97706); }
.st-KOSONG { background: repeating-linear-gradient(135deg, var(--danger, #b42318) 0 3px, #f3b4ae 3px 5px); }
.st-TIDAK_ADA { background: var(--th-tint-danger, #fee2e2); border: 1.5px solid var(--danger, #b42318); }
.st-BELUM { background: #93c5fd; }
.st-ADA { background: #86c99b; }
.st-TIDAK_TERBACA { background: #9ca3af; }
.st-MENDATANG { background: transparent; border: 1px dashed #cbd5e1; }

.rincian td { background: var(--th-surface-1, #fff); padding: 12px 8px 16px; }
.rincian-kepala { display: grid; gap: 2px; margin-bottom: 8px; }
.grafik { margin: 8px 0 12px; }
.grafik svg { width: 100%; height: 140px; display: block; }
.grafik-sumbu { display: flex; justify-content: space-between; font-size: 10px; color: var(--muted); }
.grafik .sumbu { stroke: #cbd5e1; stroke-width: 1; }
.grafik .acuan { stroke: var(--muted, #64748b); stroke-width: 1; stroke-dasharray: 4 3; vector-effect: non-scaling-stroke; }
.grafik .label { font-size: 10px; fill: var(--muted, #64748b); }
.bt-LENGKAP { fill: var(--ok, #15803d); }
.bt-SEBAGIAN { fill: var(--warning, #d97706); }
.bt-KOSONG { fill: var(--danger, #b42318); }
.bt-BELUM, .bt-ADA { fill: #93c5fd; }
.rincian-alat { margin-bottom: 6px; font-size: 13px; }
.rincian-alat label { display: inline-flex; align-items: center; gap: 6px; cursor: pointer; }
.rincian-alat input[type=checkbox] { width: 16px; height: 16px; min-height: 0; margin: 0; padding: 0; }
.rincian-tabel { max-height: 420px; overflow: auto; }
.rincian-tabel table { width: 100%; font-size: 12px; }
.rincian-tabel .nama { font-family: ui-monospace, monospace; font-size: 11px; word-break: break-all; }
.nowrap { white-space: nowrap; }

/* ---------------- bagian halaman */
.radar-bagian { display: grid; gap: 12px; }
.radar-bagian-judul { display: flex; gap: 10px; align-items: flex-start; margin-top: 6px; }
.radar-bagian-judul > svg { width: 22px; height: 22px; margin-top: 3px; color: var(--primary); flex-shrink: 0; }
.radar-bagian-judul h2 { margin: 0; font-size: 19px; }
.radar-bagian-judul p { margin: 2px 0 0; font-size: 13px; }

/* ---------------- gambaran umum */
.radar-gambaran { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); gap: 14px; align-items: stretch; }
.radar-gambaran > :first-child { min-height: 420px; }
.radar-pita-lokasi { display: grid; gap: 2px; align-content: start; padding: 12px 14px; }
.pita-lokasi-kepala, .pita-lokasi-baris { display: grid; grid-template-columns: 150px minmax(0, 1fr); gap: 10px; align-items: center; }
.pita-lokasi-kepala { padding: 0 4px 6px; font-size: 11px; font-weight: 700; color: var(--muted); border-bottom: 1px solid var(--th-line, #e8edf4); }
.pita-jam { display: flex; justify-content: space-between; }
.pita-lokasi-baris { width: 100%; padding: 4px; color: inherit; font: inherit; text-align: left; background: none; border: 0; border-radius: 6px; cursor: pointer; }
.pita-lokasi-baris:hover, .pita-lokasi-baris:focus-visible { background: var(--th-surface-2, #f1f5f9); outline: none; }
.pita-lokasi-nama { display: flex; gap: 6px; align-items: center; min-width: 0; font-size: 13px; font-weight: 700; white-space: nowrap; }
.pita-lokasi-nama small { overflow: hidden; color: var(--muted); font-size: 10px; font-weight: 600; text-overflow: ellipsis; }
.titik-status { width: 10px; height: 10px; border-radius: 999px; flex-shrink: 0; }
.pita-lokasi-sel { display: grid; grid-template-columns: repeat(24, 1fr); gap: 2px; }
.pita-lokasi-sel i { height: 16px; border-radius: 3px; }
.pita-lokasi-sel i.kini { outline: 2px solid var(--primary); outline-offset: 1px; }
.pita-lokasi-legenda { display: flex; flex-wrap: wrap; gap: 4px 12px; margin-top: 8px; padding-top: 8px; font-size: 11px; color: var(--muted); border-top: 1px solid var(--th-line, #e8edf4); }
.pita-lokasi-legenda span { display: inline-flex; gap: 5px; align-items: center; }
.pita-lokasi-legenda i { width: 12px; height: 12px; border-radius: 3px; display: inline-block; }
.p-ok { background: #16a34a; }
.p-warn { background: #f59e0b; }
.p-low { background: #f97316; }
.p-nol { background: #dc2626; }
.p-na { background: transparent; border: 1px dashed #cbd5e1; }

/* ---------------- ringkasan eksekutif */
.ringkas-utama { display: flex; gap: 14px; align-items: flex-start; padding: 16px 18px; border: 1px solid var(--th-line, #e8edf4); border-left-width: 6px; border-radius: 12px; background: var(--th-surface, #fff); }
.ringkas-utama.nada-buruk { border-left-color: #dc2626; background: var(--th-tint-danger, #fef2f2); }
.ringkas-utama.nada-waspada { border-left-color: #d97706; background: var(--th-tint-warn, #fffbeb); }
.ringkas-utama.nada-baik { border-left-color: #16a34a; background: var(--th-tint-ok, #f0fdf4); }
.ringkas-utama-ikon svg { width: 30px; height: 30px; }
.nada-buruk .ringkas-utama-ikon { color: #dc2626; }
.nada-waspada .ringkas-utama-ikon { color: #d97706; }
.nada-baik .ringkas-utama-ikon { color: #16a34a; }
.ringkas-utama-isi { display: grid; gap: 6px; flex: 1; min-width: 0; }
.ringkas-utama-isi > strong { font-size: 18px; line-height: 1.3; }
.ringkas-utama-isi > p { margin: 0; color: var(--th-text-2, #334155); font-size: 14px; }
.komposisi { display: flex; gap: 3px; margin-top: 4px; overflow: hidden; border-radius: 8px; }
.komposisi span { min-width: 0; padding: 5px 8px; overflow: hidden; color: #fff; font-size: 12px; font-weight: 800; white-space: nowrap; text-overflow: ellipsis; }

.kpi-jelas { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 12px; }
.kpi-jelas article { display: grid; gap: 6px; align-content: start; }
.kpi-jelas-kepala { display: flex; gap: 6px; align-items: center; color: var(--muted); font-size: 12px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.02em; }
.kpi-jelas-kepala svg { width: 16px; height: 16px; }
.kpi-jelas strong { font-size: 24px; line-height: 1.1; }
.kpi-jelas p { margin: 0; color: var(--muted); font-size: 12px; line-height: 1.45; }
.kpi-meter { height: 7px; overflow: hidden; background: var(--skel-dasar); border-radius: 999px; }
.kpi-meter i { display: block; height: 100%; border-radius: 999px; }

.radar-jaringan { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 12px; }
.radar-jaringan article { display: grid; gap: 8px; }
.jaringan-kepala { display: flex; gap: 8px; align-items: center; }
.jaringan-kepala svg { width: 18px; height: 18px; color: var(--primary); }
.jaringan-kepala .muted { margin-left: auto; font-size: 12px; }
.jaringan-angka { display: flex; gap: 14px; font-size: 12px; font-weight: 700; }
.jaringan-angka b { font-size: 20px; margin-right: 3px; }
.jaringan-batang { display: flex; height: 10px; overflow: hidden; gap: 2px; background: var(--skel-dasar); border-radius: 999px; }
.jaringan-batang i { min-width: 0; }

.subjudul { display: flex; gap: 8px; align-items: center; margin: 10px 0 0; font-size: 16px; }
.subjudul svg { width: 18px; height: 18px; }
.subjudul .muted { font-size: 13px; font-weight: 600; }
.kartu-lokasi-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(330px, 1fr)); gap: 14px; align-items: start; }
.kartu-lokasi { display: grid; gap: 12px; padding: 14px 16px; background: var(--th-surface, #fff); border: 1px solid var(--th-line, #e8edf4); border-top: 5px solid #94a3b8; border-radius: 12px; box-shadow: 0 4px 14px rgba(15, 23, 42, 0.05); }
.kartu-lokasi.lok-KRITIS { border-top-color: #dc2626; }
.kartu-lokasi.lok-WASPADA { border-top-color: #d97706; }
.kartu-lokasi.lok-TIDAK_TERBACA { border-top-color: #6b7280; }
.kartu-lokasi header { display: flex; gap: 10px; align-items: center; }
.kartu-lokasi header > div { display: grid; flex: 1; min-width: 0; }
.kartu-lokasi header strong { font-size: 16px; }
.kartu-lokasi header small { color: var(--muted); font-size: 12px; }
.kartu-lokasi-ikon { width: 22px; height: 22px; color: var(--primary); flex-shrink: 0; }
.kartu-lokasi-angka { display: grid; gap: 5px; }
.kartu-lokasi-angka > div:first-child { display: flex; gap: 8px; align-items: baseline; }
.kartu-lokasi-angka strong { font-size: 26px; line-height: 1; }
.kartu-lokasi-angka span { color: var(--muted); font-size: 12px; font-weight: 700; }
.mini-pita { display: grid; grid-template-columns: repeat(24, 1fr); gap: 2px; }
.mini-pita i { height: 10px; border-radius: 2px; }
.masalah { display: grid; gap: 10px; margin: 0; padding: 0; list-style: none; }
.masalah li { display: flex; gap: 10px; align-items: flex-start; padding: 10px; background: var(--th-surface-2, #f8fafc); border-radius: 9px; }
.masalah-ikon { width: 18px; height: 18px; margin-top: 1px; flex-shrink: 0; }
.m-server .masalah-ikon, .m-tanpa .masalah-ikon, .m-berhenti .masalah-ikon { color: #dc2626; }
.m-rendah .masalah-ikon, .m-kosong .masalah-ikon { color: #ea580c; }
.m-terlambat .masalah-ikon, .m-sebagian .masalah-ikon { color: #d97706; }
.masalah strong { font-size: 13px; }
.masalah p { margin: 2px 0 0; color: var(--th-text-2, #334155); font-size: 12px; line-height: 1.45; }
.chip-produk { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 6px; }
.chip-produk span { padding: 2px 8px; color: var(--th-text-2, #334155); font-size: 11px; font-weight: 700; background: var(--th-surface, #fff); border: 1px solid var(--th-line, #e2e8f0); border-radius: 999px; }
.chip-produk .lainnya { color: var(--muted); border-style: dashed; }
.kartu-lokasi-buka { justify-self: start; }
.kartu-lokasi-buka svg { width: 15px; height: 15px; }
.chip-normal { display: flex; flex-wrap: wrap; gap: 8px; }
.chip-normal button { display: inline-flex; gap: 6px; align-items: center; padding: 7px 12px; color: var(--th-text-2, #334155); font: inherit; font-size: 13px; font-weight: 700; cursor: pointer; background: var(--th-surface, #fff); border: 1px solid var(--th-line, #e2e8f0); border-left: 4px solid #16a34a; border-radius: 9px; }
.chip-normal button:hover { border-color: #16a34a; }
.chip-normal svg { width: 15px; height: 15px; color: var(--primary); }
.chip-normal b { color: #16a34a; }
.link-tombol { padding: 0; color: inherit; font: inherit; text-align: left; background: none; border: 0; cursor: pointer; }
.status-pill.lok-KRITIS { color: #fff; background: #dc2626; }
.status-pill.lok-WASPADA { color: #fff; background: #d97706; }
.status-pill.lok-TIDAK_TERBACA, .status-pill.lok-BELUM { color: #fff; background: #6b7280; }

/* ---------------- ketersediaan per site */
.tabel-judul { margin: 14px 0 6px; font-size: 15px; }
.site-table tr.gabungan td { background: var(--th-surface-2, #f8fafc); font-weight: 700; }
.mini-batang { display: inline-block; width: 46px; height: 6px; margin-left: 8px; overflow: hidden; vertical-align: middle; background: var(--skel-dasar); border-radius: 999px; }
.mini-batang i { display: block; height: 100%; }

@media (max-width: 1100px) {
  .radar-gambaran { grid-template-columns: minmax(0, 1fr); }
  .kpi-jelas { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 560px) {
  .pita-lokasi-kepala, .pita-lokasi-baris { grid-template-columns: 96px minmax(0, 1fr); }
  .pita-lokasi-nama small { display: none; }
}
</style>
