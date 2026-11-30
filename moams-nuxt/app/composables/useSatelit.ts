import {
  bacaGrid, bulanDefault, daftarBulan, daftarTanggal, geserBulan, nilaiDi,
  type GridNilai, type KodeProduk, type ManifestSatelit, type ProdukManifest, type Tampilan
} from '~~/shared/satelit'

/** Manifest produk satelit, satu kunci per navigasi (FE-02). */
export function useSatelitManifest() {
  const hasil = useFetch<ManifestSatelit>('/api/satelit/manifest', { key: 'satelit-manifest' })
  const base = computed(() => hasil.data.value?.berkas_base || useRuntimeConfig().public.satelitBerkasBase)
  // FE-03: muat ulang bila tab kembali aktif setelah > 10 menit.
  if (import.meta.client) {
    let disembunyikan = 0
    const pantau = () => {
      if (document.hidden) disembunyikan = Date.now()
      else if (disembunyikan && Date.now() - disembunyikan > 10 * 60 * 1000) hasil.refresh()
    }
    onMounted(() => document.addEventListener('visibilitychange', pantau))
    onBeforeUnmount(() => document.removeEventListener('visibilitychange', pantau))
  }
  return { ...hasil, base }
}

/** Grid nilai biner: dekompresi di peramban + cache LRU 6 grid (FE-07..09). */
const cacheGrid = new Map<string, Promise<GridNilai>>()
const MAKS_CACHE = 6

/**
 * Ambil berkas `.gz` produk. Server mengirimnya dengan Content-Encoding: gzip sehingga
 * browser sudah mendekompresi; bila masih gzip (mis. disajikan tanpa header itu),
 * didekompresi di sini (DF-14 revisi).
 */
export async function ambilBerkasGz(url: string): Promise<ArrayBuffer> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const buf = await res.arrayBuffer()
  if (!buf.byteLength) throw new Error('Respons kosong')
  const b = new Uint8Array(buf, 0, 2)
  if (b[0] !== 0x1f || b[1] !== 0x8b) return buf
  if (typeof DecompressionStream === 'undefined') throw new Error('DecompressionStream tidak tersedia')
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
}

async function unduhGrid(url: string): Promise<GridNilai> {
  return bacaGrid(await ambilBerkasGz(url))
}

export function useSatelitGrid() {
  const grid = shallowRef<GridNilai | null>(null)
  const galat = ref(false)
  const didukung = import.meta.client
  let urutan = 0

  async function muat(url: string | null) {
    const nomor = ++urutan
    if (!url || !didukung) {
      grid.value = null
      return
    }
    let janji = cacheGrid.get(url)
    if (!janji) {
      janji = unduhGrid(url)
      cacheGrid.set(url, janji)
      while (cacheGrid.size > MAKS_CACHE) cacheGrid.delete(cacheGrid.keys().next().value!)
      janji.catch(() => cacheGrid.delete(url))
    }
    try {
      const g = await janji
      if (nomor === urutan) {
        grid.value = g
        galat.value = false
      }
    } catch {
      if (nomor === urutan) {
        grid.value = null
        galat.value = true
      }
    }
  }

  const nilai = (lat: number, lon: number) => (grid.value ? nilaiDi(grid.value, lat, lon) : null)
  return { grid, galat, didukung, muat, nilai }
}

/**
 * Tab dan waktu disimpan di query URL agar tautan bisa dibagikan (US-09).
 * Perubahan memakai router.replace agar tombol Kembali tidak melewati tiap frame (FE-04).
 */
export function useSatelitWaktu(produk: Ref<ProdukManifest | undefined>) {
  const route = useRoute()
  const router = useRouter()

  const tabTersedia = computed<Tampilan[]>(() => produk.value?.tampilan || [])
  const tab = computed<Tampilan>(() => {
    const q = String(route.query.tab || '') as Tampilan
    return tabTersedia.value.includes(q) ? q : (tabTersedia.value[0] || 'harian')
  })

  const pilihan = computed<string[]>(() => {
    const p = produk.value
    if (!p) return []
    if (tab.value === 'harian') return daftarTanggal(p.harian)
    if (tab.value === 'bulanan' || tab.value === 'anomali') return daftarBulan(p.bulanan)
    if (tab.value === 'klimatologi') return Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'))
    return ['']
  })

  function waktuDefault(): string {
    const p = produk.value
    if (!p) return ''
    if (tab.value === 'harian') return p.harian.akhir || ''
    if (tab.value === 'bulanan' || tab.value === 'anomali') return bulanDefault(p.bulanan) || ''
    if (tab.value === 'klimatologi') return String(new Date().getMonth() + 1).padStart(2, '0')
    return ''
  }

  const waktu = computed(() => {
    const q = String(route.query.waktu || '')
    return pilihan.value.includes(q) ? q : waktuDefault()
  })
  const indeks = computed(() => pilihan.value.indexOf(waktu.value))
  const bisaMundur = computed(() => tab.value === 'klimatologi' || indeks.value > 0)
  const bisaMaju = computed(() => tab.value === 'klimatologi' || (indeks.value >= 0 && indeks.value < pilihan.value.length - 1))

  function setQuery(tambahan: Record<string, string | undefined>) {
    router.replace({ query: { ...route.query, ...tambahan } })
  }
  function setWaktu(w: string) {
    if (pilihan.value.includes(w)) setQuery({ waktu: w })
  }
  function setTab(t: Tampilan) {
    // UI-19: pertahankan bulan saat pindah antara Bulanan/Anomali/Klimatologi.
    let w: string | undefined
    if (t === 'klimatologi' && /^\d{4}-\d{2}/.test(waktu.value)) w = waktu.value.slice(5, 7)
    else if ((t === 'bulanan' || t === 'anomali') && (tab.value === 'bulanan' || tab.value === 'anomali')) w = waktu.value
    else if ((t === 'bulanan' || t === 'anomali') && tab.value === 'harian' && waktu.value) w = waktu.value.slice(0, 7)
    setQuery({ tab: t, waktu: w })
  }
  function langkah(n: number) {
    const daftar = pilihan.value
    if (!daftar.length) return
    if (tab.value === 'klimatologi') {
      const i = (Math.max(0, indeks.value) + n + 12) % 12
      setQuery({ waktu: daftar[i] })
      return
    }
    const i = indeks.value + n
    if (i >= 0 && i < daftar.length) setQuery({ waktu: daftar[i] })
  }

  // Putar: frame berikutnya hanya ditampilkan setelah siap (FE-06); fungsi
  // `siap` disediakan halaman (preload overlay berikutnya).
  const sedangPutar = ref(false)
  let timer: ReturnType<typeof setTimeout> | undefined
  let siap: (w: string) => Promise<void> = async () => {}
  function aturPemuat(fn: (w: string) => Promise<void>) { siap = fn }
  function berikutnya(): string | null {
    const daftar = pilihan.value
    if (!daftar.length) return null
    if (tab.value === 'klimatologi') return daftar[(Math.max(0, indeks.value) + 1) % 12] ?? null
    const awalPutar = tab.value === 'harian' ? Math.max(0, daftar.length - 30) : 0   // harian: 30 hari terakhir
    const i = indeks.value + 1
    return daftar[i < daftar.length ? i : awalPutar] ?? null
  }
  async function detak() {
    if (!sedangPutar.value) return
    const w = berikutnya()
    if (!w) return jeda()
    const mulai = Date.now()
    await siap(w).catch(() => {})
    if (!sedangPutar.value) return
    setQuery({ waktu: w })
    timer = setTimeout(detak, Math.max(0, 1000 - (Date.now() - mulai)))
  }
  function putar() {
    if (sedangPutar.value) return
    sedangPutar.value = true
    timer = setTimeout(detak, 300)
  }
  function jeda() {
    sedangPutar.value = false
    clearTimeout(timer)
  }
  watch(tab, jeda)
  onBeforeUnmount(jeda)

  return { tab, tabTersedia, waktu, pilihan, bisaMundur, bisaMaju, setTab, setWaktu, mundur: () => langkah(-1), maju: () => langkah(1), putar, jeda, sedangPutar, berikutnya, aturPemuat, geserBulan }
}

export type SatelitWaktu = ReturnType<typeof useSatelitWaktu>

export function useKodeProduk(): ComputedRef<KodeProduk> {
  const route = useRoute()
  return computed(() => route.params.produk as KodeProduk)
}
