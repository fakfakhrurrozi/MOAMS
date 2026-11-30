/**
 * Aturan bersama Laporan Kecelakaan Kapal (blueprint v3): zona waktu, unit,
 * konvensi arah, jarak geodesik, dan statistik deskriptif. Dipakai server
 * (analisis) maupun halaman (tampilan) supaya keduanya menghitung sama.
 */

export const PIPELINE_VERSION = 'insiden-0.1.0'

// ---------------------------------------------------------------- Zona waktu

export interface ZonaWaktu { value: string; label: string; short: string; offsetHours: number }

/**
 * Indonesia tidak memakai musim panas, jadi offset tetap aman dipakai. Nilai
 * yang disimpan adalah nama IANA; label WIB/WITA/WIT hanya untuk tampilan.
 */
export const ZONA_WAKTU: ZonaWaktu[] = [
  { value: 'Asia/Jakarta', label: 'WIB (UTC+7)', short: 'WIB', offsetHours: 7 },
  { value: 'Asia/Makassar', label: 'WITA (UTC+8)', short: 'WITA', offsetHours: 8 },
  { value: 'Asia/Jayapura', label: 'WIT (UTC+9)', short: 'WIT', offsetHours: 9 },
  { value: 'UTC', label: 'UTC', short: 'UTC', offsetHours: 0 }
]

export function zonaWaktu(value: string | undefined | null) {
  return ZONA_WAKTU.find(zona => zona.value === value) || null
}

/**
 * Menafsirkan tanggal (YYYY-MM-DD) dan jam (HH:mm) pada zona asalnya lalu
 * mengubahnya ke UTC. Jam tidak sekadar diberi label UTC.
 */
export function waktuLokalKeUtc(tanggal: string, jam: string, zona: string): string | null {
  const z = zonaWaktu(zona)
  const t = /^(\d{4})-(\d{2})-(\d{2})$/.exec(tanggal || '')
  const j = /^(\d{2}):(\d{2})$/.exec(jam || '')
  if (!z || !t || !j) return null
  const year = Number(t[1]), month = Number(t[2]), day = Number(t[3])
  const hour = Number(j[1]), minute = Number(j[2])
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) return null
  const ms = Date.UTC(year, month - 1, day, hour - z.offsetHours, minute)
  const cek = new Date(Date.UTC(year, month - 1, day))
  if (cek.getUTCDate() !== day) return null
  return new Date(ms).toISOString()
}

/** Format waktu UTC pada zona tampilan, contoh "20/10/2026 16:24 WIB". */
export function formatWaktu(iso: string | number | null | undefined, zona: string, opsi: { detik?: boolean; tanpaZona?: boolean } = {}) {
  if (iso === null || iso === undefined || iso === '') return '-'
  const ms = typeof iso === 'number' ? iso : Date.parse(iso)
  if (!Number.isFinite(ms)) return '-'
  const z = zonaWaktu(zona) || ZONA_WAKTU[3] || { value: 'UTC', label: 'UTC', short: 'UTC', offsetHours: 0 }
  const d = new Date(ms + z.offsetHours * 3600_000)
  const pad = (n: number) => String(n).padStart(2, '0')
  const jam = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}${opsi.detik ? `:${pad(d.getUTCSeconds())}` : ''}`
  return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${jam}${opsi.tanpaZona ? '' : ` ${z.short}`}`
}

// ---------------------------------------------------------------- Unit

export const MS_KE_KNOT = 1.9438444924406
export type UnitAngin = 'ms' | 'knot'

export function kecepatanAngin(nilaiMs: number | null | undefined, unit: UnitAngin) {
  if (nilaiMs === null || nilaiMs === undefined || !Number.isFinite(nilaiMs)) return null
  return unit === 'knot' ? nilaiMs * MS_KE_KNOT : nilaiMs
}

export function labelUnitAngin(unit: UnitAngin) {
  return unit === 'knot' ? 'knot' : 'm/s'
}

// ---------------------------------------------------------------- Sumber dan variabel

/**
 * 'AWS_MARITIM' hanya tersisa pada kasus dan hasil run lama: sejak November 2026
 * AWS Maritim digabung ke sumber MAWS (lihat normalisasiSumber).
 */
export type KodeSumber = 'MAWS' | 'VAWS' | 'AWS_MARITIM' | 'HF_RADAR_ARRAY' | 'HF_RADAR_MONOPOLES' | 'XBAND' | 'COPERNICUS_L3'

export interface InfoSumber {
  kode: KodeSumber
  nama: string
  keterangan: string
  /** false: adapter belum dapat dijalankan; alasannya pada `alasanNonaktif`. */
  aktif: boolean
  alasanNonaktif?: string
  zonaSumber: string
}

export const SUMBER: InfoSumber[] = [
  {
    kode: 'MAWS', nama: 'MAWS', aktif: true, zonaSumber: 'UTC',
    keterangan: 'Stasiun tetap MAWS. Kode MAWS-: Elasticsearch mms-maws-ott, interval 10 menit. Kode AWSM-: ringkasan per jam '
      + 'dari API monitoring, 30 hari terakhir, angin berupa maksimum per jam. Timestamp UTC.'
  },
  {
    kode: 'VAWS', nama: 'VAWS', aktif: true, zonaSumber: 'UTC',
    keterangan: 'Stasiun bergerak di kapal, Elasticsearch mms-vaws-sterela, jarak dihitung per pesan.'
  },
  {
    kode: 'HF_RADAR_ARRAY', nama: 'HF Radar Array', aktif: true, zonaSumber: 'UTC',
    keterangan: 'WERA: Selat Sunda, Yogyakarta, Padang, Natuna, Aceh, Nusa Tenggara Timur, Manado, Selayar. Arus permukaan dan tinggi gelombang (Hs) dari grid gabungan; '
      + 'satu berkas per jam, titik grid terdekat di dalam radius; jendela analisis dibatasi ±24 jam di sekitar waktu kejadian. '
      + 'Arsip (folder data dan NAS): Selat Sunda sejak 14 Nov 2025, Padang sejak 30 Mar 2026, Yogyakarta sejak 7 Apr 2026, Natuna sejak 17 Jun 2026.'
  },
  {
    kode: 'HF_RADAR_MONOPOLES', nama: 'HF Radar Monopoles', aktif: true, zonaSumber: 'UTC',
    keterangan: 'CODAR SeaSonde: Selat Bali, Labuan Bajo, Selat Sunda, Selat Lombok. Arus permukaan per 10 menit (diambil satu per jam), '
      + 'titik grid terdekat di dalam radius; jendela analisis dibatasi ±24 jam di sekitar waktu kejadian. Arsip: Selat Sunda dan Selat Lombok sejak akhir 2022, Selat Bali dan Labuan Bajo sejak Desember 2021.'
  },
  {
    kode: 'XBAND', nama: 'Radar X-Band', aktif: true, zonaSumber: 'UTC',
    keterangan: 'WaMoS: Batam, Belawan, Padang (cakupan sekitar 5 km dari radar). Arus permukaan serta periode dan arah gelombang '
      + 'dari berkas HRC, satu berkas per jam, median kotak valid terdekat di dalam radius; jendela analisis dibatasi ±24 jam '
      + 'di sekitar waktu kejadian. Arsip sejak September 2025.'
  },
  {
    kode: 'COPERNICUS_L3', nama: 'Satelit Copernicus L3', aktif: true, zonaSumber: 'UTC',
    keterangan: 'SWH altimeter along-track (10 satelit) dan angin scatterometer (grid harian, waktu ukur per sel), ±48 jam dari kejadian. Proses pengambilan sekitar 1 menit.'
  }
]

/** Sumber lama yang kini menjadi bagian sumber lain. */
const SUMBER_DIGABUNG: Partial<Record<KodeSumber, KodeSumber>> = { AWS_MARITIM: 'MAWS' }

/** Daftar sumber kasus dengan sumber lama dipetakan ke gabungannya, tanpa duplikat. */
export function normalisasiSumber(daftar: readonly string[] = []): KodeSumber[] {
  return [...new Set(daftar.map(kode => (SUMBER_DIGABUNG[kode as KodeSumber] || kode) as KodeSumber))]
}

/** Nama tampilan sumber, termasuk sumber lama pada hasil run sebelum penggabungan. */
export function namaSumber(kode?: string | null) {
  if (kode === 'AWS_MARITIM') return 'MAWS'
  return SUMBER.find(s => s.kode === kode)?.nama || kode || '-'
}

export type KodeVariabel =
  | 'wind_speed' | 'wind_direction' | 'wind_gust' | 'wave_height' | 'current_speed' | 'current_direction' | 'rain_intensity'
  | 'water_level' | 'sea_temperature' | 'air_pressure'

export interface InfoVariabel {
  kode: KodeVariabel
  nama: string
  /** Unit kanonik setelah normalisasi. */
  unit: string
  arah?: 'FROM' | 'TO'
  catatan?: string
  bawaan: boolean
}

export const VARIABEL: InfoVariabel[] = [
  { kode: 'wind_speed', nama: 'Kecepatan angin', unit: 'm/s', bawaan: true },
  { kode: 'wind_direction', nama: 'Arah angin', unit: '°', arah: 'FROM', bawaan: true, catatan: 'Arah dari mana angin datang (FROM).' },
  { kode: 'wind_gust', nama: 'Angin maksimum 1 jam', unit: 'm/s', bawaan: true, catatan: 'MAWS (wind_max_1h; stasiun berkode AWSM-: maksimum per jam).' },
  { kode: 'wave_height', nama: 'Tinggi gelombang signifikan', unit: 'm', bawaan: true, catatan: 'SWH satelit altimeter (Copernicus L3, along-track) dan Hs HF Radar Array.' },
  { kode: 'current_speed', nama: 'Kecepatan arus permukaan', unit: 'm/s', bawaan: true, catatan: 'HF Radar Array, HF Radar Monopoles, dan Radar X-Band.' },
  { kode: 'current_direction', nama: 'Arah arus permukaan', unit: '°', arah: 'TO', bawaan: true, catatan: 'Arah ke mana arus mengalir (TO), konvensi oseanografi.' },
  { kode: 'rain_intensity', nama: 'Intensitas hujan', unit: 'unit sumber', bawaan: false, catatan: 'Unit belum dikonfirmasi; tidak dijumlahkan menjadi akumulasi.' },
  { kode: 'water_level', nama: 'Water level', unit: 'm', bawaan: false, catatan: 'Datum sumber belum dikonfirmasi.' },
  { kode: 'sea_temperature', nama: 'Suhu permukaan laut', unit: '°C', bawaan: false, catatan: 'Sumber dalam Kelvin, dikonversi ke °C (K − 273,15).' },
  { kode: 'air_pressure', nama: 'Tekanan udara', unit: 'hPa', bawaan: false, catatan: 'Sumber dalam Pa, dikonversi ke hPa (÷ 100).' }
]

export function infoVariabel(kode: string) {
  return VARIABEL.find(item => item.kode === kode)
}

// ---------------------------------------------------------------- QC

export type StatusQc = 'PASS' | 'WARN' | 'FAIL' | 'MISSING' | 'UNKNOWN'

/**
 * Flag QC sumber (field *_QC) mengikuti skema IOC: 1 baik, 2 kemungkinan baik,
 * 3 kemungkinan buruk, 4 buruk, 9 tidak ada nilai, 0 belum diperiksa.
 * Pemetaan ke status ini masih perlu dikonfirmasi pemilik data (P0).
 */
export function statusDariFlag(flag: unknown, adaNilai: boolean): StatusQc {
  if (!adaNilai) return 'MISSING'
  const kode = Number(flag)
  if (kode === 1) return 'PASS'
  if (kode === 2) return 'WARN'
  if (kode === 3 || kode === 4) return 'FAIL'
  if (kode === 9) return 'MISSING'
  return 'UNKNOWN'
}

/** Status yang boleh masuk statistik. UNKNOWN tetap dipakai tapi diberi catatan. */
export function layakAnalisis(status: StatusQc) {
  return status === 'PASS' || status === 'WARN' || status === 'UNKNOWN'
}

// ---------------------------------------------------------------- Jarak

/**
 * Jarak geodesik pada elipsoid WGS84 (Vincenty, inverse). Bila iterasi tidak
 * konvergen (titik hampir antipodal) jatuh ke haversine.
 */
export function jarakGeodesikKm(lat1: number, lon1: number, lat2: number, lon2: number) {
  const a = 6378137
  const f = 1 / 298.257223563
  const b = (1 - f) * a
  const rad = Math.PI / 180
  const L = (lon2 - lon1) * rad
  const U1 = Math.atan((1 - f) * Math.tan(lat1 * rad))
  const U2 = Math.atan((1 - f) * Math.tan(lat2 * rad))
  const sinU1 = Math.sin(U1); const cosU1 = Math.cos(U1)
  const sinU2 = Math.sin(U2); const cosU2 = Math.cos(U2)
  let lambda = L
  let iter = 0
  let sinSigma = 0; let cosSigma = 0; let sigma = 0; let cosSqAlpha = 0; let cos2SigmaM = 0
  while (iter++ < 200) {
    const sinLambda = Math.sin(lambda); const cosLambda = Math.cos(lambda)
    sinSigma = Math.sqrt((cosU2 * sinLambda) ** 2 + (cosU1 * sinU2 - sinU1 * cosU2 * cosLambda) ** 2)
    if (sinSigma === 0) return 0
    cosSigma = sinU1 * sinU2 + cosU1 * cosU2 * cosLambda
    sigma = Math.atan2(sinSigma, cosSigma)
    const sinAlpha = cosU1 * cosU2 * sinLambda / sinSigma
    cosSqAlpha = 1 - sinAlpha ** 2
    cos2SigmaM = cosSqAlpha ? cosSigma - 2 * sinU1 * sinU2 / cosSqAlpha : 0
    const C = f / 16 * cosSqAlpha * (4 + f * (4 - 3 * cosSqAlpha))
    const sebelum = lambda
    lambda = L + (1 - C) * f * sinAlpha * (sigma + C * sinSigma * (cos2SigmaM + C * cosSigma * (-1 + 2 * cos2SigmaM ** 2)))
    if (Math.abs(lambda - sebelum) < 1e-12) {
      const uSq = cosSqAlpha * (a * a - b * b) / (b * b)
      const A = 1 + uSq / 16384 * (4096 + uSq * (-768 + uSq * (320 - 175 * uSq)))
      const B = uSq / 1024 * (256 + uSq * (-128 + uSq * (74 - 47 * uSq)))
      const deltaSigma = B * sinSigma * (cos2SigmaM + B / 4 * (cosSigma * (-1 + 2 * cos2SigmaM ** 2)
        - B / 6 * cos2SigmaM * (-3 + 4 * sinSigma ** 2) * (-3 + 4 * cos2SigmaM ** 2)))
      return b * A * (sigma - deltaSigma) / 1000
    }
  }
  const dLat = (lat2 - lat1) * rad
  const dLon = (lon2 - lon1) * rad
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2
  return 2 * 6371.0088 * Math.asin(Math.sqrt(h))
}

// ---------------------------------------------------------------- Statistik

export interface Ringkasan {
  n: number
  mean: number | null
  median: number | null
  min: number | null
  max: number | null
  p10: number | null
  p90: number | null
}

function kuantil(urut: number[], q: number) {
  if (!urut.length) return null
  const pos = (urut.length - 1) * q
  const bawah = Math.floor(pos)
  const atas = Math.ceil(pos)
  const a = urut[bawah] ?? 0
  const b = urut[atas] ?? a
  return a + (b - a) * (pos - bawah)
}

export function ringkas(nilai: Array<number | null | undefined>): Ringkasan {
  const ada = nilai.filter((v): v is number => typeof v === 'number' && Number.isFinite(v)).sort((x, y) => x - y)
  if (!ada.length) return { n: 0, mean: null, median: null, min: null, max: null, p10: null, p90: null }
  return {
    n: ada.length,
    mean: ada.reduce((s, v) => s + v, 0) / ada.length,
    median: kuantil(ada, 0.5),
    min: ada[0] ?? null,
    max: ada.at(-1) ?? null,
    p10: kuantil(ada, 0.1),
    p90: kuantil(ada, 0.9)
  }
}

export interface RingkasanArah { n: number; meanDeg: number | null; resultant: number | null }

/**
 * Rata-rata arah melingkar. `resultant` (0..1) menunjukkan seberapa seragam
 * arahnya; mendekati 0 berarti arah tersebar dan rata-ratanya tidak bermakna.
 */
export function ringkasArah(derajat: Array<number | null | undefined>): RingkasanArah {
  const ada = derajat.filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
  if (!ada.length) return { n: 0, meanDeg: null, resultant: null }
  let s = 0; let c = 0
  for (const d of ada) { s += Math.sin(d * Math.PI / 180); c += Math.cos(d * Math.PI / 180) }
  s /= ada.length; c /= ada.length
  const r = Math.sqrt(s * s + c * c)
  const mean = r < 1e-9 ? null : ((Math.atan2(s, c) * 180 / Math.PI) + 360) % 360
  return { n: ada.length, meanDeg: mean, resultant: r }
}

export function normalisasiDerajat(d: number | null) {
  if (d === null || !Number.isFinite(d)) return null
  return ((d % 360) + 360) % 360
}

const MATA_ANGIN = ['U', 'UTL', 'TL', 'TTL', 'T', 'TTg', 'Tg', 'STg', 'S', 'SBD', 'BD', 'BBD', 'B', 'BBL', 'BL', 'UBL']
export function mataAngin(d: number | null) {
  if (d === null || !Number.isFinite(d)) return '-'
  return MATA_ANGIN[Math.round(normalisasiDerajat(d)! / 22.5) % 16]
}

// ---------------------------------------------------------------- Status

export type StatusSumber = 'PENDING' | 'RUNNING' | 'SUCCESS' | 'PARTIAL' | 'NO_DATA' | 'UNAVAILABLE' | 'ERROR' | 'SKIPPED'
export type StatusRun = 'QUEUED' | 'RUNNING' | 'PARTIAL' | 'SUCCEEDED' | 'FAILED'
/** IN_REVIEW hanya ada pada data lama; alur kini DRAFT (dapat diedit) → FINAL (dikunci). */
export type StatusLaporan = 'DRAFT' | 'IN_REVIEW' | 'FINAL'

export const LABEL_STATUS_SUMBER: Record<StatusSumber, string> = {
  PENDING: 'Menunggu',
  RUNNING: 'Berjalan',
  SUCCESS: 'Berhasil',
  PARTIAL: 'Sebagian',
  NO_DATA: 'Tidak ada data',
  UNAVAILABLE: 'Sumber tidak dapat diakses',
  ERROR: 'Gagal',
  SKIPPED: 'Dilewati'
}

export const LABEL_STATUS_RUN: Record<StatusRun, string> = {
  QUEUED: 'Antre',
  RUNNING: 'Berjalan',
  PARTIAL: 'Selesai sebagian',
  SUCCEEDED: 'Selesai',
  FAILED: 'Gagal'
}

export const LABEL_STATUS_LAPORAN: Record<StatusLaporan, string> = {
  DRAFT: 'Draft',
  IN_REVIEW: 'Draft',
  FINAL: 'Final'
}

export const JENIS_KEJADIAN = [
  'Kapal tenggelam', 'Kapal terbalik', 'Kebakaran kapal', 'Tabrakan kapal',
  'Kapal kandas', 'Orang jatuh ke laut', 'Kapal hilang kontak', 'Lainnya'
]

export const BATAS = {
  jendelaMaksJam: 72,
  radiusMaksKm: 1000,
  radiusBawaanKm: 200,
  jendelaBawaanJam: 6
}
