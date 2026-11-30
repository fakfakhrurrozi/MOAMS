<script setup lang="ts">
import { RefreshCw, ChevronDown, ChevronRight } from 'lucide-vue-next'
import { AMBANG_RADAR, LABEL_STATUS_SLOT, type JamRingkas, type SeriRingkas, type StatusSlot } from '~~/shared/radar-monitoring'
import { LOKASI_RADAR } from '~~/shared/radar-lokasi'
import { LABEL_STATUS_LOKASI, NAMA_JARINGAN, kelasPersen, ringkasJaringan, ringkasLokasi, urutBerat, type JenisMasalah, type RingkasLokasi } from '~~/shared/radar-ringkasan'

/**
 * Monitoring Radar (HF Radar Array, HF Radar Monopoles, X-Band) dalam satu halaman:
 * 1. Gambaran umum: peta status lokasi dan pita 24 jam per lokasi.
 * 2. Ringkasan (angka utama, tabel per jaringan) dan Kondisi per lokasi (peringkat, tren 7 hari, masalah).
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
// Semua lokasi, yang paling bermasalah di atas (tabel Kondisi per lokasi).
const peringkat = computed(() => [...lokasi.value].sort(urutBerat))
const artiMasalah = computed(() => {
  const m = new Map<JenisMasalah, RingkasLokasi['masalah'][number]>()
  for (const l of peringkat.value) for (const x of l.masalah) if (!m.has(x.jenis)) m.set(x.jenis, x)
  return [...m.values()]
})
// Riwayat 7 hari: hanya membaca hasil pemeriksaan yang tersimpan.
const { data: riwayat, pending: memuatRiwayat } = useFetch<any>('/api/radar/riwayat', {
  query: computed(() => ({ sampai: tanggal.value, hari: 7 })), server: false, lazy: true
})
type HariRiwayat = { tanggal: string, persen: number | null, status: string | null }
const riwayatPer = computed(() => new Map<string, { hari: HariRiwayat[] }>((riwayat.value?.lokasi || []).map((l: any) => [l.kunci, l])))
const selisihKemarin = (kunci: string) => {
  const h = riwayatPer.value.get(kunci)?.hari
  const kini = h?.at(-1)?.persen
  const lalu = h?.at(-2)?.persen
  return kini == null || lalu == null ? null : Math.round((kini - lalu) * 10) / 10
}
const teksSelisih = (v: number | null) => v === null ? '-' : v === 0 ? '0' : `${v > 0 ? '+' : '−'}${angka(Math.abs(v))}`
const hariPendek = (t: string) => new Date(`${t}T00:00:00Z`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', timeZone: 'UTC' })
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
    ? `Paling berat: ${namaLokasi(terberat)} (${terberat.masalah[0]?.judul.toLowerCase() || LABEL_STATUS_LOKASI[terberat.status].toLowerCase()}). Rincian setiap lokasi ada di tabel Kondisi per lokasi.`
    : 'Lokasi normal mengirim berkas tepat waktu dan berkasnya berisi data.'
  return { nada, judul, keterangan, batang: [
    { kelas: 'st-lok-KRITIS', label: 'bermasalah', n: kritis },
    { kelas: 'st-lok-WASPADA', label: 'dipantau', n: waspada },
    { kelas: 'st-lok-NORMAL', label: 'normal', n: normal }
  ].filter(b => b.n) }
})
const kelasNilai = (p: number | null | undefined) => (p ?? 0) >= AMBANG_RADAR.okPersen ? 'ok' : (p ?? 0) >= AMBANG_RADAR.warningPersen ? 'warn' : 'bad'
/** Kartu KPI dengan penjelasan arti angkanya. */
const kpiJelas = computed<{ label: string, nilai: string, kelas: string, arti: string }[]>(() => {
  const k = data.value?.kpi
  if (!k) return []
  return [
    { label: 'Ketersediaan berkas', nilai: `${angka(k.rataBerkas)}%`, kelas: '',
      arti: 'Berapa persen slot waktu yang sudah ada berkasnya (rata-rata semua produk).' },
    { label: 'Ketersediaan efektif', nilai: `${angka(k.rataEfektif)}%`, kelas: kelasNilai(k.rataEfektif),
      arti: 'Sama, tetapi hanya berkas yang benar-benar berisi data. Angka inilah yang menunjukkan data bisa dipakai.' },
    { label: 'Berkas masuk tapi kosong', nilai: k.berkasMasukKosong.toLocaleString('id-ID'), kelas: k.berkasMasukKosong ? 'warn' : 'ok',
      arti: `Berkas yang tiba tetapi isinya 0 titik/vektor, rusak, atau cakupannya < ${AMBANG_RADAR.kosongPersen}% dari biasanya.` },
    { label: 'Status produk', nilai: `${k.ok} / ${k.warning} / ${k.notOk}`, kelas: k.notOk ? 'bad' : k.warning ? 'warn' : 'ok',
      arti: `OK / WARNING / NOT OK dari ${k.seri} produk. OK (≥ ${AMBANG_RADAR.okPersen}% efektif), WARNING (≥ ${AMBANG_RADAR.warningPersen}%), NOT OK (di bawahnya).` },
    { label: 'Offline / terlambat', nilai: `${k.offline ?? 0} / ${k.terlambat ?? 0}`, kelas: k.offline ? 'bad' : k.terlambat ? 'warn' : 'ok',
      arti: 'Produk yang berkas terakhirnya sudah lebih dari 90 menit (offline) atau melewati batas normal (terlambat).' }
  ]
})
const namaLokasi = (l: RingkasLokasi) => `${NAMA_JARINGAN[l.jaringan]} ${l.lokasi}`
const jamSekarang = computed(() => data.value?.tanggal === new Date().toISOString().slice(0, 10) ? new Date().getUTCHours() : null)
const judulPita = (l: RingkasLokasi, j: { jam: number, persen: number | null, kosong: number }) =>
  `${namaLokasi(l)} · ${String(j.jam).padStart(2, '0')}.00 UTC: ${j.persen === null ? 'belum waktunya' : `${j.persen}% slot berisi data`}${j.kosong ? `, ${j.kosong} slot berkas kosong` : ''}`

const tabAwal = String(useRoute().query.tab || '')
const tabRincian = ref<'isi' | 'site' | 'xband'>(tabAwal === 'ketersediaan' ? 'site' : tabAwal === 'xband' ? 'xband' : 'isi')
// Panel X-Band (API monitoring) baru dimuat saat tabnya pertama kali dibuka.
const xbandPernahDibuka = ref(tabRincian.value === 'xband')
watch(tabRincian, (t) => { if (t === 'xband') xbandPernahDibuka.value = true })
// Dibuka dari alamat lama (/performance/hf-radar, /performance/xband): langsung ke bagian rincian.
onMounted(() => {
  if (tabAwal) setTimeout(() => document.getElementById('rincian')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 600)
})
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
      <div class="tab-garis" role="tablist" aria-label="Jaringan">
        <button v-for="t in TAB" :key="t.id" type="button" role="tab" :aria-selected="tab === t.id" @click="tab = t.id">{{ t.label }}</button>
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
        <header class="bagian-kepala">
          <h2>Gambaran umum</h2>
          <span class="muted">Warna penanda adalah kondisi lokasi. Pita adalah persentase slot per jam yang berkasnya berisi data. Klik lokasi untuk rinciannya.</span>
        </header>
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

      <!-- 2. Ringkasan -->
      <section class="radar-bagian">
        <header class="bagian-kepala">
          <h2>Ringkasan</h2>
          <span class="muted">Tanggal {{ data.tanggal }} (UTC), diperiksa {{ waktuWib(data.dibuat) }}</span>
        </header>
        <p class="kalimat-utama"><i class="kotak-status" :class="`st-lok-${utama.nada === 'buruk' ? 'KRITIS' : utama.nada === 'waspada' ? 'WASPADA' : 'NORMAL'}`" /><span><strong>{{ utama.judul }}</strong> {{ utama.keterangan }}</span></p>

        <dl class="angka-baris">
          <div v-for="k in kpiJelas" :key="k.label">
            <dt>{{ k.label }}</dt>
            <dd :class="k.kelas">{{ k.nilai }}</dd>
            <small>{{ k.arti }}</small>
          </div>
        </dl>

        <div class="table-wrap polos tanpa-kartu">
          <table class="tabel-polos">
            <thead><tr><th>Jaringan</th><th class="num">Lokasi</th><th class="num">Normal</th><th class="num">Perlu dipantau</th><th class="num">Bermasalah</th><th>Rata-rata ketersediaan efektif</th></tr></thead>
            <tbody>
              <tr v-for="j in jaringan" :key="j.jaringan">
                <td><strong>{{ j.nama }}</strong></td>
                <td class="num">{{ j.lokasi }}</td>
                <td class="num">{{ j.normal }}</td>
                <td class="num" :class="{ warn: j.waspada }">{{ j.waspada }}</td>
                <td class="num" :class="{ bad: j.kritis }">{{ j.kritis }}</td>
                <td><span class="batang-nilai"><span class="batang"><i :class="kelasPersen(j.rataEfektif)" :style="{ width: `${Math.min(100, j.rataEfektif ?? 0)}%` }" /><b :style="{ left: `${AMBANG_RADAR.okPersen}%` }" /></span>{{ angka(j.rataEfektif) }}%</span></td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section class="radar-bagian">
        <header class="bagian-kepala">
          <h2>Kondisi per lokasi</h2>
          <span class="muted">Diurutkan dari yang paling bermasalah. Klik baris untuk membuka rincian produknya.</span>
        </header>
        <div class="table-wrap polos tanpa-kartu">
          <table class="tabel-polos tabel-lokasi">
            <thead>
              <tr>
                <th>Lokasi</th>
                <th>Status</th>
                <th>Ketersediaan efektif</th>
                <th class="num" title="Selisih dengan hari sebelumnya (poin persen)">Vs kemarin</th>
                <th>7 hari terakhir</th>
                <th>Hari ini per jam (UTC)</th>
                <th>Masalah</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="l in peringkat" :key="l.kunci" tabindex="0" @click="bukaLokasi(l.kunci)" @keydown.enter="bukaLokasi(l.kunci)">
                <td><strong>{{ l.lokasi }}</strong><small class="cell-sub">{{ NAMA_JARINGAN[l.jaringan] }}</small></td>
                <td class="nowrap"><span class="teks-status"><i class="kotak-status" :class="`st-lok-${l.status}`" />{{ LABEL_STATUS_LOKASI[l.status] }}</span></td>
                <td class="nowrap">
                  <span class="batang-nilai"><span class="batang"><i :class="kelasPersen(l.rataEfektif)" :style="{ width: `${Math.min(100, l.rataEfektif ?? 0)}%` }" /><b :style="{ left: `${AMBANG_RADAR.okPersen}%` }" /></span>{{ angka(l.rataEfektif) }}%</span>
                  <small class="cell-sub">{{ l.ok }} dari {{ l.produk }} produk OK<template v-if="l.terakhirBerkas">, berkas terakhir {{ l.terakhirBerkas.slice(0, 5) }}</template></small>
                </td>
                <td class="num nowrap muted">{{ teksSelisih(selisihKemarin(l.kunci)) }}</td>
                <td>
                  <span v-if="riwayatPer.get(l.kunci)" class="tren">
                    <i v-for="h in riwayatPer.get(l.kunci)!.hari" :key="h.tanggal" :class="kelasPersen(h.persen)" :title="`${hariPendek(h.tanggal)}: ${h.persen === null ? 'belum diperiksa' : `${angka(h.persen)}% efektif`}`" />
                  </span>
                  <span v-else-if="memuatRiwayat" class="muted">memuat</span>
                  <span v-else class="muted">-</span>
                </td>
                <td><span class="pita-mini"><i v-for="j in l.jam" :key="j.jam" :class="[kelasPersen(j.persen), { kini: j.jam === jamSekarang }]" :title="judulPita(l, j)" /></span></td>
                <td class="sel-masalah">
                  <span v-if="!l.masalah.length" class="muted">Tidak ada</span>
                  <span v-for="m in l.masalah" :key="m.jenis" class="masalah-baris" :title="m.keterangan">
                    <strong :class="`m-${m.jenis}`">{{ m.judul }}</strong>
                    <span v-if="m.produk.length" class="muted">: {{ m.produk.slice(0, 3).join(', ') }}<template v-if="m.produk.length > 3"> +{{ m.produk.length - 3 }}</template></span>
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="legenda-baris">
          <span><i class="p-ok" />{{ AMBANG_RADAR.okPersen }}% ke atas</span><span><i class="p-warn" />{{ AMBANG_RADAR.warningPersen }}% ke atas</span>
          <span><i class="p-low" />di bawah {{ AMBANG_RADAR.warningPersen }}%</span><span><i class="p-nol" />tidak ada data</span><span><i class="p-na" />belum waktunya atau belum diperiksa</span>
          <span><b class="garis-ambang" />batas OK {{ AMBANG_RADAR.okPersen }}%</span>
        </div>
        <details v-if="artiMasalah.length" class="arti-masalah">
          <summary>Arti setiap jenis masalah</summary>
          <dl>
            <template v-for="m in artiMasalah" :key="m.jenis"><dt :class="`m-${m.jenis}`">{{ m.judul }}</dt><dd>{{ m.keterangan }}</dd></template>
          </dl>
        </details>
      </section>

      <!-- 3. Rincian lengkap -->
      <section id="rincian" class="radar-bagian">
        <header class="bagian-kepala">
          <h2>Rincian lengkap</h2>
          <span class="muted">Isi data setiap produk sampai tingkat berkas, dan ketersediaan berkas per site.</span>
        </header>
        <div class="tab-garis" role="tablist">
          <button type="button" role="tab" :aria-selected="tabRincian === 'isi'" @click="tabRincian = 'isi'">Isi data per produk</button>
          <button type="button" role="tab" :aria-selected="tabRincian === 'site'" @click="tabRincian = 'site'">Ketersediaan per site</button>
          <button type="button" role="tab" :aria-selected="tabRincian === 'xband'" @click="tabRincian = 'xband'">X-Band (API monitoring)</button>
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
                <th>Berkas</th>
                <th>Efektif</th>
                <th>Berkas terakhir (UTC)</th>
                <th>Kedatangan</th>
                <th>Status</th>
                <th class="pita-kepala"><span>00</span><span>06</span><span>12</span><span>18</span><span>23</span></th>
              </tr>
            </thead>
            <tbody>
              <template v-for="g in grup" :key="g.kunci">
                <tr :id="`grup-${g.kunci}`" class="grup" tabindex="0" :aria-expanded="grupBuka(g.kunci)" @click="alihGrup(g.kunci)" @keydown.enter="alihGrup(g.kunci)">
                  <td colspan="7">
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
                  <tr v-if="kelompokBaru(g, i)" class="subgrup"><td colspan="7">{{ s.kelompok }}</td></tr>
                  <tr class="baris" :class="{ terbuka: terbuka === s.id }" tabindex="0" @click="buka(s)" @keydown.enter="buka(s)">
                    <td>
                      <div class="produk-sel">
                        <component :is="terbuka === s.id ? ChevronDown : ChevronRight" class="ikon" />
                        <div>
                          {{ s.produk }}
                          <small v-if="s.tingkat === 'KETERSEDIAAN'" class="cell-sub">hanya keberadaan berkas (data pemeriksaan lama)</small>
                          <small v-else-if="s.alasanUtama" class="cell-sub warn">{{ s.alasanUtama }}</small>
                        </div>
                      </div>
                    </td>
                    <td class="angka-sel nowrap">{{ angka(s.persenBerkas) }}%<small class="cell-sub">{{ s.slotBerkas }}/{{ s.slotHarapan }} slot</small></td>
                    <td class="angka-sel nowrap">
                      <template v-if="s.tingkat === 'ISI'"><strong>{{ angka(s.persenEfektif) }}%</strong><span v-if="selisihBesar(s)" class="warn" title="Banyak berkas masuk tetapi kosong"> ⚠</span><small class="cell-sub">{{ s.berkasKosong }} berkas kosong</small></template>
                      <span v-else class="muted">-</span>
                    </td>
                    <td class="angka-sel nowrap">
                      {{ s.terakhirBerkas?.slice(0, 5) || '-' }}
                      <small v-if="s.tundaMenit !== null && s.statusTunda !== 'ONLINE'" class="cell-sub warn">{{ s.terakhirBerkas ? `${teksTunda(s.tundaMenit)} lalu` : 'belum ada berkas hari ini' }}</small>
                      <small v-if="s.terakhirBerisi && s.terakhirBerkas !== s.terakhirBerisi" class="cell-sub warn">terakhir berisi {{ s.terakhirBerisi.slice(0, 5) }}</small>
                    </td>
                    <td>
                      <span v-if="s.statusTunda" class="teks-status" :class="kelasTunda(s.statusTunda)" :title="`${teksTunda(s.tundaMenit)} sejak berkas terakhir sampai pemeriksaan`"><i class="kotak-status" />{{ LABEL_TUNDA[s.statusTunda] }}</span>
                      <span v-else class="muted">-</span>
                    </td>
                    <td class="nowrap"><span class="teks-status" :class="kelasStatus(s.status)"><i class="kotak-status" />{{ s.status }}</span></td>
                    <td class="pita-sel">
                      <div class="pita">
                        <i v-for="j in s.jam" :key="j.jam" class="sel" :class="`st-${j.status}`" :title="judulJam(s, j)" />
                      </div>
                    </td>
                  </tr>
                  <tr v-if="terbuka === s.id" class="rincian">
                    <td colspan="7">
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
      <section v-if="xbandPernahDibuka" v-show="tabRincian === 'xband'" class="radar-xband">
        <p class="muted">Ketersediaan berkas HRC X-Band per slot 10 menit, status per jam, dan riwayat 30 hari dari API monitoring (sebelumnya halaman Monitoring X-Band).</p>
        <PerformanceXbandPanel />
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
                <td class="nowrap"><span class="teks-status" :class="kelasStatus(b.status)"><i class="kotak-status" />{{ b.status }}</span></td>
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
                <td class="nowrap"><span class="teks-status" :class="kelasStatus(b.status)"><i class="kotak-status" />{{ b.status }}</span></td>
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

.radar-legenda { display: flex; flex-wrap: wrap; gap: 6px 16px; margin-bottom: 12px; font-size: 12px; color: var(--muted); }
.radar-legenda span, .sel-teks { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }

.radar-table { width: 100%; }
.radar-table th, .radar-table td { text-align: left; }
.radar-table .cell-sub { display: block; margin-top: 2px; color: var(--muted); font-size: 11px; font-weight: 500; }
.radar-table .cell-sub.warn, .warn { color: var(--th-warn-text, #b45309); }
.ok { color: var(--th-ok-text, #15803d); }
.bad, .cell-sub.bad { color: var(--th-danger-text, #b42318); }
.radar-table tr.grup { cursor: pointer; }
.radar-table tr.grup td { background: var(--th-surface-2, #f8fafc); font-weight: 700; padding-top: 10px; }
.radar-table tr.grup:focus-visible { outline: 2px solid var(--primary); outline-offset: -2px; }
.grup-ringkas { margin-left: 10px; font-weight: 500; font-size: 12px; color: var(--muted); }
.radar-table tr.subgrup td { font-size: 11px; font-weight: 700; text-transform: none; letter-spacing: 0; color: var(--muted); padding: 8px 8px 4px 28px; }
.radar-alat { display: flex; flex-wrap: wrap; gap: 8px 16px; align-items: center; margin-bottom: 12px; }
.radar-alat .radar-legenda { flex: 1 1 420px; margin-bottom: 0; }
.radar-cek { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; cursor: pointer; }
.radar-cek input[type=checkbox] { width: 16px; height: 16px; min-height: 0; margin: 0; padding: 0; }
/* Pill keterlambatan dan status satu ukuran (revisi: ukuran pill berbeda-beda). */
.radar-table .status-pill { min-width: 74px; }
.produk-sel { display: flex; gap: 6px; align-items: flex-start; }
.produk-sel .ikon { margin-top: 3px; flex: none; }
.angka-sel { font-variant-numeric: tabular-nums; }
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
.grafik-sumbu { display: flex; justify-content: space-between; font-size: 11px; color: var(--muted); }
.grafik .sumbu { stroke: #cbd5e1; stroke-width: 1; }
.grafik .acuan { stroke: var(--muted, #64748b); stroke-width: 1; stroke-dasharray: 4 3; vector-effect: non-scaling-stroke; }
.grafik .label { font-size: 11px; fill: var(--muted, #64748b); }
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
.pita-lokasi-nama small { overflow: hidden; color: var(--muted); font-size: 11px; font-weight: 600; text-overflow: ellipsis; }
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

/* ---------------- ringkasan dan kondisi per lokasi (gaya polos: garis, bukan kartu) */
.bagian-kepala { display: flex; flex-wrap: wrap; gap: 4px 12px; align-items: baseline; padding-bottom: 8px; border-bottom: 1px solid var(--line); }
.bagian-kepala h2 { margin: 0; font-size: 18px; }
.bagian-kepala .muted { font-size: 13px; }
.kalimat-utama { display: flex; gap: 10px; align-items: baseline; margin: 0; font-size: 14px; color: var(--th-text-2, #334155); }
.kalimat-utama strong { color: var(--text); font-size: 16px; }
.kotak-status { display: inline-block; flex: none; width: 10px; height: 10px; border-radius: 2px; background: #94a3b8; }
.teks-status { display: inline-flex; gap: 7px; align-items: center; font-size: 13px; font-weight: 600; white-space: nowrap; }
.teks-status.ACTIVE .kotak-status { background: #16a34a; }
.teks-status.MAINTENANCE .kotak-status { background: #d97706; }
.teks-status.INACTIVE .kotak-status { background: #dc2626; }
.angka-baris { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); margin: 0; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); }
.angka-baris > div { display: grid; gap: 2px; align-content: start; padding: 12px 16px; border-left: 1px solid var(--line); }
.angka-baris > div:first-child { padding-left: 0; border-left: 0; }
.angka-baris dt { color: var(--muted); font-size: 12px; font-weight: 600; }
.angka-baris dd { margin: 0; font-size: 22px; font-weight: 700; line-height: 1.2; font-variant-numeric: tabular-nums; }
.angka-baris dd.ok, .angka-baris dd:not(.warn):not(.bad) { color: var(--text); }
.angka-baris small { color: var(--muted); font-size: 12px; line-height: 1.45; }
.table-wrap.polos { padding: 0; border: 0; box-shadow: none; background: none; }
.tabel-polos { width: 100%; border-collapse: collapse; }
.tabel-polos th { padding: 8px 10px 8px 0; color: var(--muted); font-size: 12px; font-weight: 600; text-align: left; border-bottom: 1px solid var(--line); background: none; }
.tabel-polos td { padding: 10px 10px 10px 0; vertical-align: top; border-bottom: 1px solid var(--th-line, #e8edf4); background: none; }
.tabel-polos .num { text-align: right; font-variant-numeric: tabular-nums; }
.tabel-lokasi tbody tr { cursor: pointer; }
.tabel-lokasi tbody tr:hover td, .tabel-lokasi tbody tr:focus-visible td { background: var(--th-surface-2, #f8fafc); outline: none; }
.tabel-lokasi td:first-child { padding-left: 4px; }
.tabel-lokasi .cell-sub { display: block; margin-top: 2px; color: var(--muted); font-size: 12px; font-weight: 400; }
.batang-nilai { display: inline-flex; gap: 8px; align-items: center; font-weight: 600; font-variant-numeric: tabular-nums; }
.batang { position: relative; display: inline-block; width: 120px; height: 8px; background: var(--skel-dasar); border-radius: 2px; }
.batang i { display: block; height: 100%; border-radius: 2px; }
.batang b, .garis-ambang { position: absolute; top: -3px; width: 1px; height: 14px; background: var(--text); opacity: .55; }
.garis-ambang { position: static; display: inline-block; vertical-align: middle; }
.tren { display: inline-grid; grid-template-columns: repeat(7, 14px); gap: 3px; }
.tren i { height: 14px; border-radius: 2px; }
.pita-mini { display: inline-grid; grid-template-columns: repeat(24, 7px); gap: 1px; }
.pita-mini i { height: 14px; border-radius: 1px; }
.pita-mini i.kini { outline: 1px solid var(--text); outline-offset: 1px; }
.sel-masalah { min-width: 260px; }
.masalah-baris { display: block; font-size: 13px; line-height: 1.5; }
.masalah-baris strong { font-weight: 600; }
.m-server, .m-tanpa, .m-berhenti { color: var(--th-danger-text, #b42318); }
.m-rendah, .m-kosong, .m-terlambat, .m-sebagian { color: var(--th-warn-text, #b45309); }
.legenda-baris { display: flex; flex-wrap: wrap; gap: 4px 16px; font-size: 12px; color: var(--muted); }
.legenda-baris span { display: inline-flex; gap: 6px; align-items: center; }
.legenda-baris i { display: inline-block; width: 12px; height: 12px; border-radius: 2px; }
.arti-masalah { font-size: 13px; }
.arti-masalah summary { cursor: pointer; color: var(--primary); font-weight: 600; }
.arti-masalah dl { display: grid; grid-template-columns: max-content 1fr; gap: 6px 16px; margin: 10px 0 0; }
.arti-masalah dt { font-weight: 600; }
.arti-masalah dd { margin: 0; color: var(--th-text-2, #334155); }
.tab-garis { display: flex; flex-wrap: wrap; gap: 0 20px; border-bottom: 1px solid var(--line); }
.tab-garis button { margin-bottom: -1px; padding: 8px 0; color: var(--muted); font: inherit; font-size: 14px; font-weight: 600; background: none; border: 0; border-bottom: 2px solid transparent; cursor: pointer; }
.tab-garis button:hover { color: var(--text); }
.tab-garis button[aria-selected=true] { color: var(--text); border-bottom-color: var(--primary); }
.radar-toolbar .tab-garis { border-bottom: 0; }
/* Warna sama dengan penanda peta (RadarPeta.vue). */
.kotak-status.st-lok-NORMAL { background: #16a34a; }
.kotak-status.st-lok-WASPADA { background: #d97706; }
.kotak-status.st-lok-KRITIS { background: #dc2626; }
.kotak-status.st-lok-TIDAK_TERBACA { background: #6b7280; }
.kotak-status.st-lok-BELUM { background: #94a3b8; }

/* ---------------- ketersediaan per site */
.tabel-judul { margin: 14px 0 6px; font-size: 16px; }
.site-table tr.gabungan td { background: var(--th-surface-2, #f8fafc); font-weight: 700; }
.mini-batang { display: inline-block; width: 46px; height: 6px; margin-left: 8px; overflow: hidden; vertical-align: middle; background: var(--skel-dasar); border-radius: 999px; }
.mini-batang i { display: block; height: 100%; }

@media (max-width: 1100px) {
  .radar-gambaran { grid-template-columns: minmax(0, 1fr); }
  .angka-baris { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .angka-baris > div { padding-left: 0; border-left: 0; border-bottom: 1px solid var(--th-line, #e8edf4); }
}
@media (max-width: 560px) {
  .pita-lokasi-kepala, .pita-lokasi-baris { grid-template-columns: 96px minmax(0, 1fr); }
  .pita-lokasi-nama small { display: none; }
}
</style>
