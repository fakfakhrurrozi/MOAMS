<script setup lang="ts">
import { ChevronDown, Info } from 'lucide-vue-next'
import {
  adalahKodeProduk, formatBulan, formatKoordinat, formatNilai, formatTanggal, formatWaktuProses,
  LABEL_TAMPILAN, namaBulan, urlBerkas, urlGrafikHarian,
  type EntriBulanan, type EntriHarian, type JenisBerkas, type ProdukManifest, type Tampilan
} from '~~/shared/satelit'

const route = useRoute()
const router = useRouter()
const kode = useKodeProduk()
if (!adalahKodeProduk(kode.value)) throw createError({ statusCode: 404, statusMessage: 'Produk tidak dikenal', fatal: true })

const { data: manifest, error, base } = useSatelitManifest()
const produk = computed<ProdukManifest | undefined>(() => manifest.value?.produk[kode.value] || undefined)
const w = useSatelitWaktu(produk)
useHead({ title: () => `${produk.value?.nama || 'Produk Satelit'} - MOAMS` })

const tab = w.tab
const waktu = w.waktu
const peta = ref<{ siapkan: (url: string) => Promise<void> } | null>(null)
const kursor = ref<number | null>(null)
// Mode arus SSH/SLA: animasi partikel (default), panah, atau mati. Pengguna yang memilih
// "kurangi gerakan" di sistem operasi mendapat panah sebagai default (UI-36).
const kurangiGerak = ref(false)
onMounted(() => { kurangiGerak.value = window.matchMedia('(prefers-reduced-motion: reduce)').matches })
const arus = computed<'partikel' | 'panah' | 'mati'>(() => {
  const q = String(route.query.arus || '')
  if (q === '0' || q === 'mati') return 'mati'
  if (q === 'panah' || q === 'partikel') return q
  return kurangiGerak.value ? 'panah' : 'partikel'
})
const setArus = (v: 'partikel' | 'panah' | 'mati') => router.replace({ query: { ...route.query, arus: v } })
const petaDasarUrl = computed(() => manifest.value?.peta_dasar ? `${base.value.replace(/\/$/, '')}/${manifest.value.peta_dasar}` : null)
const sumberTampilan = computed(() => {
  const p = produk.value
  if (!p) return ''
  if (tab.value === 'klimatologi') return `${p.klimatologi.sumber || p.sumber.label}, klimatologi ${p.klimatologi.periode}`
  if (tab.value === 'tren') return `${p.tren.sumber || p.sumber.label}, tren ${p.tren.periode}`
  if (tab.value === 'anomali') return `${p.sumber.label} terhadap klimatologi ${p.klimatologi.sumber || ''} ${p.klimatologi.periode}`
  return p.sumber.label
})

// --------------------------------------------------------------- berkas
function versi(t: Tampilan, wkt: string): string | null {
  const p = produk.value
  if (!p) return null
  if (t === 'bulanan' || t === 'anomali') return p.bulanan.bulan[wkt]?.diperbarui || null
  if (t === 'harian') return p.status.terakhir_sukses
  return t === 'tren' ? p.tren.periode : p.klimatologi.periode
}
function url(jenis: JenisBerkas, t: Tampilan = tab.value, wkt: string = waktu.value): string | null {
  if (!produk.value || (t !== 'tren' && !wkt)) return null
  return urlBerkas(base.value, kode.value, t, wkt, jenis, versi(t, wkt))
}
const adaVektor = computed(() => Boolean(produk.value?.vektor) && (tab.value === 'harian' || tab.value === 'bulanan'))
const urls = computed(() => ({
  overlay: url('overlay.png'),
  grid: url('grid.bin.gz'),
  vektor: adaVektor.value ? url('vektor.json.gz') : null
}))
w.aturPemuat(async (wkt: string) => {
  const u = url('overlay.png', tab.value, wkt)
  if (u) await peta.value?.siapkan(u)
})

// --------------------------------------------------------------- skala & format
const skala = computed(() => {
  const s = produk.value?.skala
  if (!s) return null
  if (tab.value === 'anomali') return s.anomali
  if (tab.value === 'tren') return s.tren
  return s.nilai
})
const satuanSkala = computed(() => skala.value?.satuan || produk.value?.satuan || '')
const anomaliLog = computed(() => tab.value === 'anomali' && produk.value?.metode.anomali.startsWith('log10'))
function fmtPeta(v: number): string {
  const p = produk.value!
  if (anomaliLog.value) {
    return `×${new Intl.NumberFormat('id-ID', { maximumSignificantDigits: 2 }).format(10 ** v)} dari normal`
  }
  if (tab.value === 'tren') return formatNilai({ desimal: 3, angka_penting: null }, v, { bertanda: true, satuan: satuanSkala.value })
  return formatNilai(p, v, { bertanda: tab.value === 'anomali' || p.bertanda, satuan: p.satuan })
}
const fmtTick = (v: number) => new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 }).format(v)

// --------------------------------------------------------------- time series
const bulanGrafik = computed(() => {
  if (tab.value === 'harian') return waktu.value.slice(0, 7)
  if (tab.value === 'bulanan' || tab.value === 'anomali') return waktu.value
  return produk.value?.bulanan.akhir || ''
})
const tahunGrafik = computed(() => Number(bulanGrafik.value.slice(0, 4)) || new Date().getFullYear())
const { data: tsHarian } = useFetch<{ data: EntriHarian[] }>(() => `/api/satelit/${kode.value}/timeseries`, {
  query: computed(() => ({ skala: 'harian', tahun: tahunGrafik.value })),
  watch: [tahunGrafik], default: () => ({ data: [] })
})
const { data: tsBulanan } = useFetch<{ data: EntriBulanan[]; klimatologi: { periode: string; nilai: (number | null)[] } | null }>(
  () => `/api/satelit/${kode.value}/timeseries`, { query: { skala: 'bulanan' }, default: () => ({ data: [], klimatologi: null }) }
)
// Nilai turunan (bukan watch) agar render server dan browser selalu sama: tab Klimatologi
// default ke grafik bulanan, selain itu harian, kecuali pengguna memilih sendiri.
const pilihanGrafik = ref<'harian' | 'bulanan' | null>(null)
watch(tab, () => { pilihanGrafik.value = null })
const modeGrafik = computed<'harian' | 'bulanan'>({
  get: () => pilihanGrafik.value ?? (tab.value === 'klimatologi' ? 'bulanan' : 'harian'),
  set: (v) => { pilihanGrafik.value = v }
})
const harianBulan = computed(() => (tsHarian.value?.data || []).filter(d => d.t.startsWith(bulanGrafik.value)))
const bulananTahun = computed(() => (tsBulanan.value?.data || []).filter(d => d.b.startsWith(String(tahunGrafik.value))))
function pilihDariGrafik(k: string) {
  if (modeGrafik.value === 'harian') {
    if (tab.value !== 'harian') w.setTab('harian')
    nextTick(() => w.setWaktu(k))
  } else {
    if (tab.value === 'harian' || tab.value === 'tren') w.setTab('bulanan')
    nextTick(() => w.setWaktu(tab.value === 'klimatologi' ? k.slice(5, 7) : k))
  }
}

// --------------------------------------------------------------- ringkasan
const ringkasan = computed(() => {
  const p = produk.value
  if (!p) return []
  const f = (v: number | null | undefined, bertanda = p.bertanda) => formatNilai(p, v, { bertanda, satuan: p.satuan })
  if (tab.value === 'harian') {
    const d = (tsHarian.value?.data || []).find(x => x.t === waktu.value)
    if (!d) return []
    const baris = [{ label: 'Rata-rata wilayah', nilai: f(d.v) }]
    if (d.anom !== null) baris.push({ label: 'Dari normal', nilai: f(d.anom, true) })
    if (d.maks) baris.push({ label: 'Tertinggi di peta', nilai: f(d.maks[0]), sub: formatKoordinat(d.maks[2], d.maks[1]) } as any)
    if (d.min) baris.push({ label: 'Terendah di peta', nilai: f(d.min[0]), sub: formatKoordinat(d.min[2], d.min[1]) } as any)
    return baris
  }
  if (tab.value === 'bulanan' || tab.value === 'anomali') {
    const d = (tsBulanan.value?.data || []).find(x => x.b === waktu.value)
    if (!d) return []
    const baris: any[] = [{ label: 'Rata-rata wilayah', nilai: f(d.v) }]
    if (d.anom !== null) baris.push({ label: 'Dari normal', nilai: f(d.anom, true) })
    if (d.maks !== undefined) baris.push({ label: 'Harian tertinggi', nilai: f(d.maks), sub: formatTanggal(d.maks_t) })
    if (d.min !== undefined) baris.push({ label: 'Harian terendah', nilai: f(d.min), sub: formatTanggal(d.min_t) })
    const info = p.bulanan.bulan[waktu.value]
    if (info) baris.push({ label: 'Hari data', nilai: `${info.jumlah_hari}/${info.hari_dalam_bulan}` })
    return baris
  }
  if (tab.value === 'klimatologi') {
    const nilai = tsBulanan.value?.klimatologi?.nilai || []
    const v = nilai[Number(waktu.value) - 1]
    const valid = nilai.filter((x): x is number => x !== null)
    const rata = valid.length ? valid.reduce((a, b) => a + b, 0) / valid.length : null
    return [
      { label: `Klimatologi ${namaBulan(Number(waktu.value))}`, nilai: f(v) },
      { label: 'Selisih dari rata-rata tahunan', nilai: v !== null && v !== undefined && rata !== null ? f(v - rata, true) : '–' },
      { label: 'Periode', nilai: p.klimatologi.periode || '–' }
    ]
  }
  return [{ label: 'Periode tren', nilai: p.tren.periode || '–' }, { label: 'Satuan', nilai: satuanSkala.value }]
})
const judulRingkasan = computed(() => {
  if (tab.value === 'harian') return formatTanggal(waktu.value)
  if (tab.value === 'bulanan' || tab.value === 'anomali') return formatBulan(waktu.value)
  if (tab.value === 'klimatologi') return `${namaBulan(Number(waktu.value))} (klimatologi)`
  return 'Tren jangka panjang'
})
const statusBulan = computed(() => produk.value?.bulanan.bulan[waktu.value]?.status)

// --------------------------------------------------------------- unduhan
const unduhan = computed(() => {
  const p = produk.value
  if (!p) return []
  const item: Array<{ label: string; href: string; nama?: string }> = []
  const png = url('png')
  if (png && (tab.value !== 'harian' || p.harian.png)) item.push({ label: 'PNG resmi peta (150 dpi)', href: png })
  if (tab.value === 'bulanan' && url('nc')) item.push({ label: 'NetCDF rata-rata bulanan', href: url('nc')! })
  const bln = bulanGrafik.value
  if (bln) {
    item.push({ label: 'CSV harian bulan ini', href: `/api/satelit/${kode.value}/csv?skala=harian&bulan=${bln}` })
    if (p.bulanan.bulan[bln]) item.push({ label: 'PNG grafik harian bulan ini', href: urlGrafikHarian(base.value, kode.value, bln) })
  }
  item.push({ label: 'CSV rata-rata bulanan', href: `/api/satelit/${kode.value}/csv?skala=bulanan` })
  return item
})

// --------------------------------------------------------------- keyboard (UI-35)
function tombol(e: KeyboardEvent) {
  const t = e.target as HTMLElement
  if (['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON', 'A'].includes(t.tagName) && e.key === ' ') return
  if (['INPUT', 'SELECT', 'TEXTAREA'].includes(t.tagName)) return
  if (e.key === 'ArrowLeft') { w.mundur(); e.preventDefault() }
  else if (e.key === 'ArrowRight') { w.maju(); e.preventDefault() }
  else if (e.key === ' ' && tab.value !== 'tren') { w.sedangPutar.value ? w.jeda() : w.putar(); e.preventDefault() }
}
onMounted(() => window.addEventListener('keydown', tombol))
onBeforeUnmount(() => window.removeEventListener('keydown', tombol))

const domain = computed(() => (manifest.value?.domain_tampilan || [90, 145, -12, 10]) as [number, number, number, number])
const tentangTerbuka = ref(false)
</script>

<template>
  <section class="section-header">
    <div>
      <h1>{{ produk?.nama || 'Produk Satelit' }}</h1>
      <p v-if="produk">
        {{ produk.sintetis ? 'Data sintetis (uji)' : produk.sumber.label.split(' — ').at(-1) }} · {{ produk.sumber.resolusi }}
        <template v-if="produk.klimatologi.periode"> · Klimatologi {{ produk.klimatologi.periode }}</template>
      </p>
    </div>
    <SatelitStatusData :produk="produk" />
  </section>

  <p v-if="error" class="alert" role="alert">Produk satelit sedang tidak tersedia. Coba beberapa saat lagi.</p>
  <p v-if="produk?.sintetis" class="alert satelit-sintetis" role="note">
    DATA SINTETIS untuk pengujian, bukan data observasi satelit.
  </p>

  <template v-if="produk">
    <div class="tab-strip satelit-tab" role="tablist">
      <button
        v-for="t in w.tabTersedia.value" :key="t" type="button" role="tab" :aria-selected="t === tab"
        :class="{ active: t === tab }" @click="w.setTab(t)"
      >{{ LABEL_TAMPILAN[t] }}</button>
    </div>

    <p v-if="produk.status.kondisi === 'gagal' && produk.harian.akhir" class="alert satelit-peringatan-data" role="status">
      Pembaruan terakhir gagal; data yang tampil per {{ formatTanggal(produk.harian.akhir) }}.
    </p>

    <div class="satelit-layout">
      <section class="panel satelit-panel-peta">
        <div class="panel-heading">
          <SatelitPemilihWaktu :w="w" :produk="produk" />
          <div class="panel-heading-actions">
            <div v-if="adaVektor" class="satelit-segmen" role="group" aria-label="Tampilan arus">
              <button
                v-for="m in (['partikel', 'panah', 'mati'] as const)" :key="m" type="button"
                :class="{ active: arus === m }" :aria-pressed="arus === m" @click="setArus(m)"
              >{{ m === 'partikel' ? 'Arus: animasi' : m === 'panah' ? 'Panah' : 'Tanpa arus' }}</button>
            </div>
            <SatelitMenuUnduh :item="unduhan" />
          </div>
        </div>

        <ClientOnly>
          <SatelitPeta
            v-if="urls.overlay" ref="peta" :overlay-url="urls.overlay" :grid-url="urls.grid" :vektor-url="urls.vektor"
            :mode-arus="arus" :referensi-vektor="produk.vektor?.referensi" :domain="domain" :format="fmtPeta"
            :peta-dasar-url="petaDasarUrl" :tutup-darat="produk.tutup_darat !== false"
            @kursor="kursor = $event"
          />
          <p v-else class="satelit-kosong">
            Data untuk waktu ini belum tersedia.
            <template v-if="produk.harian.akhir">Data terakhir: {{ formatTanggal(produk.harian.akhir) }}.</template>
          </p>
          <template #fallback><div class="satelit-peta satelit-kerangka" /></template>
        </ClientOnly>

        <SatelitColorbar v-if="skala" :skala="skala" :satuan="anomaliLog ? 'rasio terhadap normal (log₁₀)' : satuanSkala" :nilai-kursor="kursor" :format-tick="fmtTick" />
        <small class="panel-footnote">
          Sumber: {{ sumberTampilan }} · Diolah Direktorat Meteorologi Maritim ·
          Diproses {{ formatWaktuProses(tab === 'bulanan' || tab === 'anomali' ? produk.bulanan.bulan[waktu]?.diperbarui : produk.status.terakhir_sukses) }}
        </small>
      </section>

      <aside class="panel satelit-ringkasan">
        <div class="panel-heading">
          <h2>{{ judulRingkasan }}</h2>
          <span v-if="statusBulan && statusBulan !== 'final' && (tab === 'bulanan' || tab === 'anomali')" class="status-pill satelit-terlambat">
            {{ statusBulan === 'sementara' ? 'sementara' : 'tidak lengkap' }}
          </span>
        </div>
        <dl v-if="ringkasan.length">
          <div v-for="r in ringkasan" :key="r.label">
            <dt>{{ r.label }}</dt>
            <dd>{{ r.nilai }}<small v-if="(r as any).sub">{{ (r as any).sub }}</small></dd>
          </div>
        </dl>
        <p v-else class="muted">Ringkasan belum tersedia.</p>
      </aside>
    </div>

    <section class="panel satelit-panel-grafik">
      <div class="panel-heading">
        <h2>Rata-rata wilayah</h2>
        <div class="panel-heading-actions">
          <div class="satelit-segmen" role="group" aria-label="Mode grafik">
            <button type="button" :class="{ active: modeGrafik === 'harian' }" :aria-pressed="modeGrafik === 'harian'" @click="modeGrafik = 'harian'">
              Harian {{ formatBulan(bulanGrafik, true) }}
            </button>
            <button type="button" :class="{ active: modeGrafik === 'bulanan' }" :aria-pressed="modeGrafik === 'bulanan'" @click="modeGrafik = 'bulanan'">
              Bulanan {{ tahunGrafik }}
            </button>
          </div>
        </div>
      </div>
      <SatelitGrafik
        v-if="modeGrafik === 'harian' ? harianBulan.length : (bulananTahun.length || tsBulanan?.klimatologi)"
        :produk="produk" :mode="modeGrafik" :harian="harianBulan" :bulanan="bulananTahun"
        :klimatologi="tsBulanan?.klimatologi?.nilai" :tahun="tahunGrafik" @pilih="pilihDariGrafik"
      />
      <p v-else class="satelit-kosong">Time series belum tersedia.</p>
      <small class="panel-footnote">{{ produk.metode.rata_wilayah }}. Klik titik untuk membuka peta tanggal/bulan itu.</small>
    </section>

    <section class="panel satelit-tentang">
      <button type="button" class="satelit-tentang-judul" :aria-expanded="tentangTerbuka" @click="tentangTerbuka = !tentangTerbuka">
        <Info /> Tentang produk <ChevronDown :class="{ terbuka: tentangTerbuka }" />
      </button>
      <dl v-if="tentangTerbuka" class="detail-list">
        <div><dt>Definisi</dt><dd>{{ produk.deskripsi }}</dd></div>
        <div><dt>Sumber</dt><dd>{{ produk.sumber.label }}</dd></div>
        <div>
          <dt>Dataset</dt>
          <dd><a v-if="produk.sumber.url" :href="produk.sumber.url" target="_blank" rel="noopener">{{ produk.sumber.dataset }}</a><span v-else>{{ produk.sumber.dataset }}</span></dd>
        </div>
        <div><dt>Resolusi</dt><dd>{{ produk.sumber.resolusi }}</dd></div>
        <div><dt>Latensi sumber</dt><dd>± {{ produk.sumber.latensi_hari }} hari</dd></div>
        <div><dt>Periode klimatologi</dt><dd>{{ produk.klimatologi.periode || 'Tidak ada' }}</dd></div>
        <div><dt>Rata-rata wilayah</dt><dd>{{ produk.metode.rata_wilayah }}, domain 90–145° BT, 12° LS–10° LU</dd></div>
        <div><dt>Anomali</dt><dd>{{ produk.metode.anomali }}</dd></div>
        <div><dt>Waktu</dt><dd>Tanggal data dalam UTC</dd></div>
        <div><dt>Atribusi</dt><dd>Mengandung informasi Copernicus Marine Service / Copernicus Climate Change Service</dd></div>
      </dl>
    </section>
  </template>
  <p v-else-if="manifest" class="satelit-kosong">Produk ini belum pernah diproses.</p>
</template>
