/**
 * Modul Produk Satelit: tipe manifest, penamaan berkas, pembaca grid nilai, dan
 * format angka. Dipakai server dan peramban (PRD produk-satelit/prd/05, 06 §3).
 * Berkas ini murni (tanpa impor Nuxt) agar bisa diuji dengan `node --test`.
 */

export const KODE_PRODUK = ['sst', 'ssh', 'sla', 'chl', 'olr'] as const
export type KodeProduk = typeof KODE_PRODUK[number]
export type Tampilan = 'harian' | 'bulanan' | 'anomali' | 'klimatologi' | 'tren'
export type JenisBerkas = 'png' | 'overlay.png' | 'grid.bin.gz' | 'vektor.json.gz' | 'nc'
export type KondisiProduk = 'ok' | 'terlambat' | 'peringatan' | 'gagal' | 'nonaktif'
export type StatusBulan = 'final' | 'sementara' | 'tidak_lengkap'

export const POLA_TANGGAL = /^\d{4}-\d{2}-\d{2}$/
export const POLA_BULAN = /^\d{4}-\d{2}$/
export const LABEL_TAMPILAN: Record<Tampilan, string> = {
  harian: 'Harian',
  bulanan: 'Bulanan',
  anomali: 'Anomali',
  klimatologi: 'Klimatologi',
  tren: 'Tren'
}
export const NAMA_MENU: Record<KodeProduk, string> = {
  sst: 'Suhu Permukaan Laut (SST)',
  ssh: 'Tinggi Muka Laut (SSH)',
  sla: 'Anomali Muka Laut (SLA)',
  chl: 'Klorofil-a (CHL)',
  olr: 'OLR'
}

export interface SkalaManifest {
  cmap: string
  vmin: number
  vmax: number
  log: boolean
  ticks: number[]
  satuan: string | null
  label_kiri: string | null
  label_kanan: string | null
  warna: string[]
}

export interface InfoBulan {
  status: StatusBulan
  jumlah_hari: number
  hari_dalam_bulan: number
  diperbarui: string
}

export interface TitikNilai { nilai: number; lon: number; lat: number }

export interface ProdukManifest {
  kode: KodeProduk
  nama: string
  nama_en: string
  deskripsi: string
  satuan: string
  desimal: number
  angka_penting: number | null
  bertanda: boolean
  sintetis: boolean
  sumber: { label: string; dataset: string; url: string; resolusi: string; latensi_hari: number }
  metode: { rata_wilayah: string; klimatologi: string | null; anomali: string }
  tampilan: Tampilan[]
  skala: { nilai: SkalaManifest; anomali: SkalaManifest | null; tren: SkalaManifest | null }
  vektor: { referensi: number; satuan: string } | null
  tutup_darat?: boolean
  harian: { awal: string | null; akhir: string | null; hilang: string[]; png: boolean }
  bulanan: { bulan: Record<string, InfoBulan>; awal: string | null; akhir: string | null; final_terakhir: string | null }
  timeseries: { tahun: number[] }
  klimatologi: { tersedia: boolean; periode: string | null; sumber?: string | null }
  tren: { tersedia: boolean; periode: string | null; sumber?: string | null }
  ringkasan: null | {
    tanggal: string
    rata_wilayah: number | null
    anomali: number | null
    klimatologi: number | null
    maks?: TitikNilai
    min?: TitikNilai
  }
  status: { kondisi: KondisiProduk; pesan: string | null; terakhir_sukses: string | null; terakhir_dicoba: string | null }
}

export interface ManifestSatelit {
  versi_format: number
  dibuat: string
  domain_tampilan: [number, number, number, number]
  sintetis: boolean
  peta_dasar?: string | null
  produk: Partial<Record<KodeProduk, ProdukManifest>>
  berkas_base?: string
}

export interface EntriHarian {
  t: string
  v: number | null
  klim: number | null
  anom: number | null
  n: number
  ragu?: boolean
  maks?: [number, number, number]
  min?: [number, number, number]
}

export interface EntriBulanan {
  b: string
  v: number | null
  anom: number | null
  maks?: number
  maks_t?: string
  min?: number
  min_t?: string
  status: StatusBulan
  hari: number
}

export function adalahKodeProduk(nilai: unknown): nilai is KodeProduk {
  return typeof nilai === 'string' && (KODE_PRODUK as readonly string[]).includes(nilai)
}

/**
 * Satu-satunya tempat menyusun nama berkas produk di sisi TypeScript (PRD 05 §1).
 * `waktu`: YYYY-MM-DD (harian), YYYY-MM (bulanan/anomali), MM atau M (klimatologi), '' (tren).
 */
export function pathBerkas(p: KodeProduk, tampilan: Tampilan, waktu: string, jenis: JenisBerkas): string {
  if (tampilan === 'harian') {
    const [y, m, d] = waktu.split('-')
    return `${p}/harian/${y}/${m}/${p}_${y}${m}${d}.${jenis}`
  }
  if (tampilan === 'bulanan' || tampilan === 'anomali') {
    const [y, m] = waktu.split('-')
    return tampilan === 'bulanan'
      ? `${p}/bulanan/${y}/${p}_${y}_${m}.${jenis}`
      : `${p}/anomali/${y}/${p}a_${y}_${m}.${jenis}`
  }
  if (tampilan === 'klimatologi') return `${p}/klimatologi/${p}_klim_${String(Number(waktu)).padStart(2, '0')}.${jenis}`
  return `${p}/tren/${p}_tren.${jenis}`
}

export function urlBerkas(base: string, p: KodeProduk, tampilan: Tampilan, waktu: string, jenis: JenisBerkas, v?: string | null): string {
  const url = `${base.replace(/\/$/, '')}/${pathBerkas(p, tampilan, waktu, jenis)}`
  return v ? `${url}?v=${encodeURIComponent(v)}` : url
}

export function urlGrafikHarian(base: string, p: KodeProduk, bulan: string): string {
  const [y, m] = bulan.split('-')
  return `${base.replace(/\/$/, '')}/${p}/grafik/${p}_harian_${y}_${m}.png`
}

// ------------------------------------------------------------ grid nilai MSG1

export interface GridNilai {
  nx: number
  ny: number
  lon0: number
  lat0: number
  dlon: number
  dlat: number
  scale: number
  offset: number
  nodata: number
  log10: boolean
  data: Int16Array
}

/** Membaca grid biner yang sudah didekompresi (PRD 05 §4.1, little-endian). */
export function bacaGrid(buffer: ArrayBuffer): GridNilai {
  const view = new DataView(buffer)
  const magic = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3))
  if (magic !== 'MSG1') throw new Error('Bukan berkas grid MSG1')
  const nx = view.getUint16(4, true)
  const ny = view.getUint16(6, true)
  if (buffer.byteLength < 36 + nx * ny * 2) throw new Error('Berkas grid terpotong')
  return {
    nx,
    ny,
    lon0: view.getFloat32(8, true),
    lat0: view.getFloat32(12, true),
    dlon: view.getFloat32(16, true),
    dlat: view.getFloat32(20, true),
    scale: view.getFloat32(24, true),
    offset: view.getFloat32(28, true),
    nodata: view.getInt16(32, true),
    log10: view.getUint8(34) === 1,
    data: new Int16Array(buffer.slice(36, 36 + nx * ny * 2))
  }
}

/** Rumus lookup DF-15 (sama dengan satelit/render/grid.py). */
export function nilaiDi(grid: GridNilai, lat: number, lon: number): number | null {
  const i = Math.round((grid.lat0 - lat) / grid.dlat)
  const j = Math.round((lon - grid.lon0) / grid.dlon)
  if (i < 0 || i >= grid.ny || j < 0 || j >= grid.nx) return null
  const raw = grid.data[i * grid.nx + j]
  if (raw === undefined || raw === grid.nodata) return null
  const v = raw * grid.scale + grid.offset
  return grid.log10 ? 10 ** v : v
}

// ------------------------------------------------------------ format (UI-03..09)

const MINUS = '−'

function angkaDasar(v: number, desimal: number) {
  return new Intl.NumberFormat('id-ID', { minimumFractionDigits: desimal, maximumFractionDigits: desimal }).format(Math.abs(v))
}

export function formatNilai(p: Pick<ProdukManifest, 'desimal' | 'angka_penting'>, v: number | null | undefined, opsi: { bertanda?: boolean; satuan?: string } = {}): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '–'
  let teks: string
  if (p.angka_penting) {
    teks = new Intl.NumberFormat('id-ID', { maximumSignificantDigits: p.angka_penting }).format(Math.abs(v))
  } else {
    teks = angkaDasar(v, p.desimal)
  }
  const nol = /^[0,.]+$/.test(teks)
  const tanda = v < 0 && !nol ? MINUS : (opsi.bertanda && !nol ? '+' : '')
  return `${tanda}${teks}${opsi.satuan ? ` ${opsi.satuan}` : ''}`
}

const BULAN_ID = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
const BULAN_ID_SINGKAT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']

export function formatTanggal(t: string | null | undefined): string {
  if (!t || !POLA_TANGGAL.test(t)) return '–'
  const [y = 0, m = 1, d = 1] = t.split('-').map(Number)
  return `${d} ${BULAN_ID_SINGKAT[m - 1]} ${y}`
}

export function formatBulan(b: string | null | undefined, singkat = false): string {
  if (!b || !POLA_BULAN.test(b)) return '–'
  const [y = 0, m = 1] = b.split('-').map(Number)
  return `${(singkat ? BULAN_ID_SINGKAT : BULAN_ID)[m - 1]} ${y}`
}

export function namaBulan(m: number, singkat = false): string {
  return (singkat ? BULAN_ID_SINGKAT : BULAN_ID)[m - 1] || ''
}

export function formatKoordinat(lat: number, lon: number): string {
  const f = (v: number) => new Intl.NumberFormat('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.abs(v))
  return `${f(lat)}° ${lat < 0 ? 'LS' : 'LU'} · ${f(lon)}° ${lon < 0 ? 'BB' : 'BT'}`
}

export function formatWaktuProses(iso: string | null | undefined): string {
  if (!iso) return '–'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '–'
  const bagian = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false
  }).formatToParts(d)
  const ambil = (t: string) => bagian.find(x => x.type === t)?.value || ''
  return `${ambil('day')} ${ambil('month').replace('.', '')} ${ambil('year')} ${ambil('hour')}.${ambil('minute')} WIB`
}

// ------------------------------------------------------------ waktu

export function geserTanggal(t: string, hari: number): string {
  const d = new Date(`${t}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + hari)
  return d.toISOString().slice(0, 10)
}

export function geserBulan(b: string, n: number): string {
  const [y = 0, m = 1] = b.split('-').map(Number)
  const total = y * 12 + (m - 1) + n
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`
}

/** Tanggal yang bisa dipilih: rentang manifest dikurangi tanggal hilang (UI-18). */
export function daftarTanggal(harian: ProdukManifest['harian']): string[] {
  if (!harian.awal || !harian.akhir) return []
  const hilang = new Set(harian.hilang)
  const hasil: string[] = []
  for (let t = harian.awal; t <= harian.akhir; t = geserTanggal(t, 1)) {
    if (!hilang.has(t)) hasil.push(t)
  }
  return hasil
}

export function daftarBulan(bulanan: ProdukManifest['bulanan']): string[] {
  return Object.keys(bulanan.bulan).sort()
}

/** Bulan default tab Bulanan (dok. 07 §4.2): final terakhir, kecuali bulan berjalan ≥ 15 hari. */
export function bulanDefault(bulanan: ProdukManifest['bulanan']): string | null {
  const akhir = bulanan.akhir
  if (!akhir) return null
  const info = bulanan.bulan[akhir]
  if (info?.status !== 'sementara' || info.jumlah_hari >= 15 || !bulanan.final_terakhir) return akhir
  return bulanan.final_terakhir
}

export function warnaGradien(warna: string[], stop = 32): string {
  if (!warna.length) return 'transparent'
  const langkah = Math.max(1, Math.floor((warna.length - 1) / (stop - 1)))
  const pilih: string[] = []
  for (let i = 0; i < warna.length; i += langkah) pilih.push(warna[i]!)
  const akhir = warna.at(-1)!
  if (pilih.at(-1) !== akhir) pilih.push(akhir)
  return `linear-gradient(90deg, ${pilih.join(', ')})`
}

/** Posisi (0–1) nilai pada colorbar, linier atau log. */
export function posisiSkala(skala: Pick<SkalaManifest, 'vmin' | 'vmax' | 'log'>, v: number): number {
  const t = skala.log
    ? (Math.log10(Math.max(v, 1e-12)) - Math.log10(skala.vmin)) / (Math.log10(skala.vmax) - Math.log10(skala.vmin))
    : (v - skala.vmin) / (skala.vmax - skala.vmin)
  return Math.min(1, Math.max(0, t))
}
