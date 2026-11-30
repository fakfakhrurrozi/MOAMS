import type { KodeSumber, KodeVariabel, StatusQc, StatusSumber } from '../../shared/insiden'
import { jarakGeodesikKm, normalisasiDerajat, statusDariFlag } from '../../shared/insiden'
import { vesselName } from '../../shared/vaws-vessels-lookup'
import { AWS_MARITIM_SYSTEM, awsStationLabel } from '../../shared/aws-maritim'
import { BACKDATE_MAX_DAYS, backdateStart } from '../../shared/monitoring-window'
import { awsMaritimStore, type AwsReport } from './aws-maritim'
import { esCredentialsConfigured, esSearchMaws, esSearchVaws } from './es-performance'
import { matchingMonitoringAssets } from './monitoring'
import { readData } from './store'

/**
 * Adapter sumber Laporan Kecelakaan Kapal. Setiap adapter mengubah dokumen
 * sumber menjadi rekaman kanonik yang sama, tanpa membuang asal-usulnya:
 * timestamp mentah, asumsi zona waktu, nilai mentah, dan flag QC sumber.
 */

export interface RekamanKanonik {
  sumber: KodeSumber
  platformId: string
  platformNama: string
  waktuUtc: string
  timestampMentah: string
  asumsiZonaMentah: string
  latitude: number
  longitude: number
  jarakKm: number
  selisihMenit: number
  /** Nilai kanonik: m/s, derajat FROM, m, °C, hPa. Null berarti tidak ada, bukan nol. */
  nilai: Partial<Record<KodeVariabel, number | null>>
  qc: Partial<Record<KodeVariabel, StatusQc>>
  flagSumber: Record<string, number | null>
  /** Sumber MAWS gabungan: MAWS (Elasticsearch) atau AWSM (AWS Maritim, laporan per jam). */
  jaringan?: 'MAWS' | 'AWSM'
  /** Kode aset MOAMS stasiun ini (MAWS-### atau AWSM-###), bila tertaut. */
  kodeAset?: string
}

export interface HasilAdapter {
  sumber: KodeSumber
  status: StatusSumber
  pesan: string
  jumlahMentah: number
  dipotong: boolean
  rekaman: RekamanKanonik[]
  sumberData: Record<string, any>
}

export interface ParameterQuery {
  latitude: number
  longitude: number
  mulaiUtc: Date
  akhirUtc: Date
  waktuKejadianUtc: Date
  radiusKm: number
}

const UKURAN_HALAMAN = 1000
const MAKS_DOKUMEN = 40000
/** Prefilter Elasticsearch sedikit dilebarkan; batas radius akhir memakai jarak geodesik. */
const PENYANGGA_RADIUS = 1.02

function pertama(fields: Record<string, any> | undefined, key: string) {
  const v = fields?.[key]
  return Array.isArray(v) ? v[0] : v
}

function angka(fields: Record<string, any> | undefined, key: string): number | null {
  const v = pertama(fields, key)
  if (v === null || v === undefined || v === '' || v === '-') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

/** Membulatkan supaya artefak float sumber (31.200000000000003) tidak ikut tampil. */
const bulat = (v: number | null, d = 3) => v === null ? null : Math.round(v * 10 ** d) / 10 ** d

async function ambilSemua(cari: (q: Record<string, any>) => Promise<any>, dasar: Record<string, any>) {
  const hits: any[] = []
  let searchAfter: any[] | undefined
  let dipotong = false
  while (true) {
    const query: Record<string, any> = {
      ...dasar,
      size: UKURAN_HALAMAN,
      sort: [{ MESSAGEDATE: { order: 'asc' } }, { _doc: { order: 'asc' } }],
      _source: false
    }
    if (searchAfter) query.search_after = searchAfter
    const hasil = await cari(query)
    const halaman = hasil?.hits?.hits || []
    hits.push(...halaman)
    if (halaman.length < UKURAN_HALAMAN) break
    if (hits.length >= MAKS_DOKUMEN) { dipotong = true; break }
    searchAfter = halaman[halaman.length - 1].sort
  }
  return { hits, dipotong }
}

function filterDasar(p: ParameterQuery, pakaiGeo: boolean) {
  const filter: any[] = [{ range: { MESSAGEDATE: { gte: p.mulaiUtc.toISOString(), lte: p.akhirUtc.toISOString() } } }]
  if (pakaiGeo) {
    filter.push({
      geo_distance: { distance: `${Math.ceil(p.radiusKm * PENYANGGA_RADIUS)}km`, LOCATION: { lat: p.latitude, lon: p.longitude } }
    })
  }
  return { query: { bool: { filter } } }
}

function klasifikasiGalat(error: any): { status: StatusSumber; pesan: string } {
  const kode = Number(error?.statusCode || error?.response?.status || 0)
  const pesan = String(error?.message || error || '')
  if (kode === 401 || kode === 403) return { status: 'UNAVAILABLE', pesan: 'Akses Elasticsearch ditolak (periksa akun pada server).' }
  if (kode >= 500 || /timeout|fetch failed|ECONN|ENOTFOUND|aborted/i.test(pesan)) {
    return { status: 'UNAVAILABLE', pesan: 'Elasticsearch tidak dapat dihubungi atau tidak merespons.' }
  }
  return { status: 'ERROR', pesan: 'Pengambilan data gagal karena kesalahan teknis.' }
}

function rekamanDasar(sumber: KodeSumber, fields: any, p: ParameterQuery) {
  const lat = angka(fields, 'lat')
  const lon = angka(fields, 'lon')
  const mentah = String(pertama(fields, 'MESSAGEDATE') ?? '')
  const ms = Date.parse(mentah)
  if (lat === null || lon === null || !Number.isFinite(ms)) return null
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180 || (lat === 0 && lon === 0)) return null
  const jarak = jarakGeodesikKm(p.latitude, p.longitude, lat, lon)
  return {
    sumber,
    waktuUtc: new Date(ms).toISOString(),
    // MESSAGEDATE disimpan Elasticsearch sebagai tanggal ISO berakhiran Z (UTC).
    timestampMentah: mentah,
    asumsiZonaMentah: 'UTC',
    latitude: lat,
    longitude: lon,
    jarakKm: jarak,
    selisihMenit: Math.round((ms - p.waktuKejadianUtc.getTime()) / 60000)
  }
}

function isiVariabel(
  rekaman: Pick<RekamanKanonik, 'nilai' | 'qc' | 'flagSumber'>,
  fields: any,
  kode: KodeVariabel,
  field: string,
  ubah: (v: number) => number | null = v => v
) {
  const mentah = angka(fields, field)
  const flag = angka(fields, `${field}_QC`)
  const nilai = mentah === null ? null : ubah(mentah)
  rekaman.nilai[kode] = nilai
  rekaman.flagSumber[field] = flag
  rekaman.qc[kode] = statusDariFlag(flag, nilai !== null)
}

const kelvinKeCelsius = (v: number) => bulat(v - 273.15, 2)
const paKeHpa = (v: number) => bulat(v / 100, 1)

// ------------------------------------------------------------------ MAWS

const FIELD_MAWS = [
  'station_name', 'bmkg_id', 'station_id', 'imei', 'lat', 'lon', 'MESSAGEDATE',
  'wind_force', 'wind_force_QC', 'wind_direction', 'wind_direction_QC',
  'wind_max_1h', 'wind_max_1h_QC', 'rr', 'rr_QC', 'water_sea_level', 'water_sea_level_QC',
  'sea_temperature', 'sea_temperature_QC', 'pressure', 'pressure_QC'
]

export async function adapterMaws(p: ParameterQuery): Promise<HasilAdapter> {
  const dasar: HasilAdapter = {
    sumber: 'MAWS', status: 'NO_DATA', pesan: '', jumlahMentah: 0, dipotong: false, rekaman: [],
    sumberData: { indeks: 'mms-maws-ott', akses: 'Elasticsearch (proxy Kibana MMS)', zonaTimestamp: 'UTC' }
  }
  if (!esCredentialsConfigured()) {
    return { ...dasar, status: 'UNAVAILABLE', pesan: 'Kredensial Elasticsearch belum diisi pada server.' }
  }
  try {
    const [{ hits, dipotong }, data] = await Promise.all([
      ambilSemua(esSearchMaws, { ...filterDasar(p, true), fields: FIELD_MAWS }),
      readData().catch(() => null)
    ])
    const asetStasiun = new Map<string, { code: string; name: string } | undefined>()
    const rekaman: RekamanKanonik[] = []
    for (const hit of hits) {
      const f = hit.fields || {}
      const r0 = rekamanDasar('MAWS', f, p)
      if (!r0 || r0.jarakKm > p.radiusKm) continue
      const nama = String(pertama(f, 'station_name') || pertama(f, 'bmkg_id') || 'MAWS')
      const r: RekamanKanonik = {
        ...r0,
        platformId: String(pertama(f, 'station_id') || pertama(f, 'bmkg_id') || nama),
        // Diberi awalan "MAWS" agar terbedakan dari stasiun AWS Maritim pada sumber gabungan.
        platformNama: /^MAWS\b/i.test(nama) ? nama : `MAWS ${nama}`,
        nilai: {}, qc: {}, flagSumber: {},
        jaringan: 'MAWS'
      }
      if (data) {
        if (!asetStasiun.has(nama)) asetStasiun.set(nama, matchingMonitoringAssets({ stationName: nama, system: 'MAWS' } as any, data.assets)[0])
        // Stasiun yang tertaut ke aset memakai kode dan nama aset (mis. "MAWS Ambon", MAWS-030).
        const aset = asetStasiun.get(nama)
        if (aset) {
          r.kodeAset = aset.code
          if (/^MAWS\b/i.test(aset.name)) r.platformNama = aset.name.replace(/\s+/g, ' ').trim()
        }
      }
      isiVariabel(r, f, 'wind_speed', 'wind_force')
      isiVariabel(r, f, 'wind_direction', 'wind_direction', normalisasiDerajat)
      isiVariabel(r, f, 'wind_gust', 'wind_max_1h')
      isiVariabel(r, f, 'rain_intensity', 'rr')
      isiVariabel(r, f, 'water_level', 'water_sea_level')
      isiVariabel(r, f, 'sea_temperature', 'sea_temperature', kelvinKeCelsius)
      isiVariabel(r, f, 'air_pressure', 'pressure', paKeHpa)
      rekaman.push(r)
    }
    return {
      ...dasar,
      jumlahMentah: hits.length,
      dipotong,
      rekaman,
      status: !rekaman.length ? 'NO_DATA' : dipotong ? 'PARTIAL' : 'SUCCESS',
      pesan: !rekaman.length
        ? `Tidak ada observasi MAWS dalam radius ${p.radiusKm} km dari lokasi kejadian selama jendela analisis.`
        : dipotong ? `Data dipotong pada ${MAKS_DOKUMEN} dokumen; perkecil jendela atau radius.` : ''
    }
  } catch (error) {
    return { ...dasar, ...klasifikasiGalat(error) }
  }
}

// ------------------------------------------------------------------ AWS Maritim

/**
 * AWS Maritim (AWS Center) hanya tersedia sebagai laporan per jam dari API
 * monitoring yang disimpan MOAMS selama masa simpan monitoring. Setiap rekaman
 * adalah ringkasan satu jam UTC (window_start_utc), bukan pengamatan sesaat;
 * waktunya diletakkan di tengah jam dan dijelaskan di laporan.
 */
export async function adapterAwsMaritim(p: ParameterQuery): Promise<HasilAdapter> {
  const dasar: HasilAdapter = {
    sumber: 'AWS_MARITIM', status: 'NO_DATA', pesan: '', jumlahMentah: 0, dipotong: false, rekaman: [],
    sumberData: {
      indeks: 'Laporan per jam AWS Center (disimpan MOAMS)',
      akses: 'API monitoring /hourly/aws-center/report',
      zonaTimestamp: 'UTC (window_start_utc)',
      catatan: 'Nilai adalah ringkasan per jam: angin maksimum, arah, curah hujan, rata-rata water level/suhu air/tekanan.'
    }
  }
  try {
    const sejak = backdateStart()
    if (p.akhirUtc.getTime() < sejak) {
      return { ...dasar, pesan: `Kejadian di luar masa simpan laporan per jam MAWS kode AWSM- (${BACKDATE_MAX_DAYS} hari terakhir).` }
    }
    const [laporan, data] = await Promise.all([
      awsMaritimStore.query('hour', new Date(p.mulaiUtc.getTime() - 3600_000), p.akhirUtc),
      readData()
    ])
    const koordinat = new Map<string, { lat: number; lon: number; kode: string } | null>()
    let tanpaKoordinat = 0
    const rekaman: RekamanKanonik[] = []
    for (const r of laporan as AwsReport[]) {
      const tengah = Date.parse(r.start) + 30 * 60_000
      if (tengah < p.mulaiUtc.getTime() || tengah > p.akhirUtc.getTime()) continue
      if (!koordinat.has(r.site)) {
        const aset = matchingMonitoringAssets({ stationName: r.site, system: AWS_MARITIM_SYSTEM } as any, data.assets)[0]
        const lat = Number(aset?.latitude)
        const lon = Number(aset?.longitude)
        koordinat.set(r.site, aset && Number.isFinite(lat) && Number.isFinite(lon) && !(lat === 0 && lon === 0)
          ? { lat, lon, kode: aset.code }
          : null)
        if (!koordinat.get(r.site)) tanpaKoordinat++
      }
      const k = koordinat.get(r.site)
      if (!k) continue
      const jarak = jarakGeodesikKm(p.latitude, p.longitude, k.lat, k.lon)
      if (jarak > p.radiusKm) continue
      const w = r.weather || ({} as AwsReport['weather'])
      const rek: RekamanKanonik = {
        sumber: 'AWS_MARITIM',
        platformId: k.kode || r.stationId || r.site,
        platformNama: `MAWS ${awsStationLabel(r.site)}`,
        waktuUtc: new Date(tengah).toISOString(),
        timestampMentah: `${r.start} – ${r.end}`,
        asumsiZonaMentah: 'UTC',
        latitude: k.lat,
        longitude: k.lon,
        jarakKm: jarak,
        selisihMenit: Math.round((tengah - p.waktuKejadianUtc.getTime()) / 60000),
        nilai: {}, qc: {}, flagSumber: {},
        jaringan: 'AWSM',
        ...(k.kode ? { kodeAset: k.kode } : {})
      }
      const isi = (kode: KodeVariabel, nilai: number | null | undefined, param: keyof AwsReport['qc']) => {
        const flag = r.qc?.[param] ?? null
        const ada = nilai !== null && nilai !== undefined && Number.isFinite(nilai)
        rek.nilai[kode] = ada ? nilai! : null
        rek.flagSumber[param] = flag
        // Pada AWS Center flag 0 juga berarti tidak ada data.
        rek.qc[kode] = Number(flag) === 0 ? (ada ? 'UNKNOWN' : 'MISSING') : statusDariFlag(flag, ada)
      }
      isi('wind_gust', w.windMax, 'angin')
      isi('wind_direction', w.windDirection === null ? null : normalisasiDerajat(w.windDirection), 'angin')
      isi('rain_intensity', w.rain, 'hujan')
      isi('water_level', bulat(w.wlMean), 'wl')
      isi('sea_temperature', bulat(w.wtMean, 2), 'wt')
      isi('air_pressure', bulat(w.pMean, 1), 'tekanan')
      rekaman.push(rek)
    }
    if (tanpaKoordinat) dasar.sumberData.stasiunTanpaKoordinat = tanpaKoordinat
    const terpotongMasaSimpan = p.mulaiUtc.getTime() < sejak
    return {
      ...dasar,
      jumlahMentah: laporan.length,
      rekaman,
      status: !rekaman.length ? 'NO_DATA' : terpotongMasaSimpan ? 'PARTIAL' : 'SUCCESS',
      pesan: [
        !rekaman.length ? `Tidak ada observasi MAWS kode AWSM- dalam radius ${p.radiusKm} km dari lokasi kejadian selama jendela analisis.` : '',
        terpotongMasaSimpan ? `Sebagian jendela di luar masa simpan ${BACKDATE_MAX_DAYS} hari.` : '',
        tanpaKoordinat ? `${tanpaKoordinat} stasiun dilewati karena belum terhubung ke aset berkoordinat.` : ''
      ].filter(Boolean).join(' ')
    }
  } catch (error) {
    console.error('[insiden] AWS Maritim', (error as any)?.message || error)
    return { ...dasar, status: 'ERROR', pesan: 'Laporan per jam MAWS kode AWSM- yang tersimpan gagal dibaca.' }
  }
}

// ------------------------------------------------------------------ MAWS gabungan

const BERHASIL = new Set<StatusSumber>(['SUCCESS', 'NO_DATA'])

/**
 * Sumber "MAWS" untuk Laporan Kecelakaan Kapal sejak AWS Maritim digabung ke
 * kategori MAWS: stasiun MAWS (Elasticsearch, 10 menit) dan stasiun AWS Maritim
 * (kode AWSM-, laporan per jam API monitoring) diambil bersamaan lalu disatukan.
 * Setiap rekaman tetap membawa `jaringan` agar interval, jenis angin, dan
 * keterangannya tidak tertukar.
 */
export async function adapterMawsGabungan(p: ParameterQuery): Promise<HasilAdapter> {
  const [maws, awsm] = await Promise.all([adapterMaws(p), adapterAwsMaritim(p)])
  const rekaman = [...maws.rekaman, ...awsm.rekaman.map(r => ({ ...r, sumber: 'MAWS' as KodeSumber }))]
  const komponen = [
    { jaringan: 'MAWS', nama: 'MAWS kode MAWS-', hasil: maws },
    { jaringan: 'AWSM', nama: 'MAWS kode AWSM-', hasil: awsm }
  ]
  const semuaBerhasil = komponen.every(k => BERHASIL.has(k.hasil.status))
  let status: StatusSumber
  if (rekaman.length) status = semuaBerhasil ? 'SUCCESS' : 'PARTIAL'
  else if (semuaBerhasil) status = 'NO_DATA'
  else if (komponen.every(k => !BERHASIL.has(k.hasil.status) && k.hasil.status !== 'PARTIAL')) {
    status = komponen.some(k => k.hasil.status === 'ERROR') ? 'ERROR' : 'UNAVAILABLE'
  } else status = 'PARTIAL'
  const pesan = rekaman.length || !semuaBerhasil
    ? komponen.filter(k => k.hasil.pesan && !(rekaman.length && k.hasil.status === 'NO_DATA')).map(k => `${k.nama}: ${k.hasil.pesan}`).join(' ')
    : `Tidak ada observasi MAWS dalam radius ${p.radiusKm} km dari lokasi kejadian selama jendela analisis.`
  return {
    sumber: 'MAWS',
    status,
    pesan,
    jumlahMentah: maws.jumlahMentah + awsm.jumlahMentah,
    dipotong: maws.dipotong || awsm.dipotong,
    rekaman,
    sumberData: {
      gabungan: 'MAWS (kode MAWS- dan AWSM-)',
      komponen: komponen.map(k => ({
        jaringan: k.jaringan, nama: k.nama, status: k.hasil.status, pesan: k.hasil.pesan,
        jumlahMentah: k.hasil.jumlahMentah, jumlahDalamRadius: k.hasil.rekaman.length, ...k.hasil.sumberData
      }))
    }
  }
}

// ------------------------------------------------------------------ Copernicus L3

/**
 * Satelit diambil oleh layanan analisis Python (Copernicus Marine Toolbox).
 * MOAMS menghitung ulang jaraknya dengan rumus geodesik yang sama dengan
 * sumber lain supaya batas radius konsisten.
 */
export async function adapterCopernicus(p: ParameterQuery): Promise<HasilAdapter> {
  const dasar: HasilAdapter = {
    sumber: 'COPERNICUS_L3', status: 'NO_DATA', pesan: '', jumlahMentah: 0, dipotong: false, rekaman: [],
    sumberData: {
      indeks: 'WAVE_GLO_PHY_SWH_L3_NRT_014_001; WIND_GLO_PHY_L3_NRT_012_002',
      akses: 'Copernicus Marine Toolbox (layanan analisis)',
      zonaTimestamp: 'UTC (koordinat waktu produk)'
    }
  }
  // Layanan membatasi pengambilan satelit 4 hari; jendela yang lebih panjang
  // dipersempit ke ±48 jam dari kejadian dan hal itu dicatat.
  const BATAS_SATELIT_MS = 48 * 3600_000
  const kejadian = p.waktuKejadianUtc.getTime()
  const mulai = new Date(Math.max(p.mulaiUtc.getTime(), kejadian - BATAS_SATELIT_MS))
  const akhir = new Date(Math.min(p.akhirUtc.getTime(), kejadian + BATAS_SATELIT_MS))
  if (mulai.getTime() !== p.mulaiUtc.getTime() || akhir.getTime() !== p.akhirUtc.getTime()) {
    dasar.sumberData.catatan = 'Jendela satelit dibatasi ±48 jam dari waktu kejadian.'
  }
  let hasil: any
  try {
    hasil = await $fetch<any>(`${String(useRuntimeConfig().insidenServiceUrl).replace(/\/$/, '')}/sumber/copernicus`, {
      method: 'POST',
      body: {
        latitude: p.latitude, longitude: p.longitude, radiusKm: p.radiusKm,
        mulaiUtc: mulai.toISOString(), akhirUtc: akhir.toISOString()
      },
      signal: AbortSignal.timeout(300_000)
    })
  } catch (error: any) {
    const kode = Number(error?.statusCode || 0)
    if (kode === 503) return { ...dasar, status: 'UNAVAILABLE', pesan: 'Kredensial Copernicus belum diisi pada layanan analisis.' }
    if (kode === 400) return { ...dasar, status: 'ERROR', pesan: 'Jendela waktu terlalu panjang untuk pengambilan satelit (maks. 4 hari).' }
    if (!kode) return { ...dasar, status: 'UNAVAILABLE', pesan: 'Layanan analisis tidak dapat dihubungi.' }
    return { ...dasar, status: 'ERROR', pesan: 'Pengambilan data Copernicus gagal.' }
  }

  const rekaman: RekamanKanonik[] = []
  for (const r of hasil?.rekaman || []) {
    const ms = Date.parse(r.waktuUtc)
    if (!Number.isFinite(ms) || ms < mulai.getTime() || ms > akhir.getTime()) continue
    const jarak = jarakGeodesikKm(p.latitude, p.longitude, r.latitude, r.longitude)
    if (jarak > p.radiusKm) continue
    rekaman.push({
      sumber: 'COPERNICUS_L3',
      platformId: r.platformId,
      platformNama: r.platformNama,
      waktuUtc: new Date(ms).toISOString(),
      timestampMentah: r.waktuUtc,
      asumsiZonaMentah: 'UTC',
      latitude: r.latitude,
      longitude: r.longitude,
      jarakKm: jarak,
      selisihMenit: Math.round((ms - p.waktuKejadianUtc.getTime()) / 60000),
      nilai: r.nilai || {},
      qc: r.qc || {},
      flagSumber: r.flagSumber || {}
    })
  }
  const dataset = (hasil?.dataset || []) as Array<{ dataset: string; nama: string; status: string; jumlah: number; pesan: string }>
  const gagal = dataset.filter(d => d.status === 'ERROR')
  dasar.sumberData.dataset = dataset.map(d => ({ id: d.dataset, nama: d.nama, status: d.status, jumlah: d.jumlah, pesan: d.pesan }))
  return {
    ...dasar,
    jumlahMentah: (hasil?.rekaman || []).length,
    rekaman,
    status: gagal.length === dataset.length && dataset.length ? 'ERROR' : !rekaman.length ? 'NO_DATA' : gagal.length ? 'PARTIAL' : 'SUCCESS',
    pesan: [
      !rekaman.length ? `Tidak ada lintasan satelit yang teramati dalam radius ${p.radiusKm} km dari lokasi kejadian selama jendela analisis.` : '',
      gagal.length ? `${gagal.length} dataset gagal diambil (${gagal.map(d => d.nama).join(', ')}).` : '',
      dasar.sumberData.catatan || ''
    ].filter(Boolean).join(' ')
  }
}

// ------------------------------------------------------------------ HF Radar

/**
 * HF Radar Array (WERA) dan Monopoles (CODAR) diambil oleh layanan analisis
 * Python lewat SFTP. Layanan hanya menghubungi radar yang cakupannya mencapai
 * lokasi kejadian, mengambil satu berkas per jam, lalu titik grid valid
 * terdekat di dalam radius. Jarak dihitung ulang di sini dengan rumus yang sama.
 */
export const adapterHfRadarArray = (p: ParameterQuery) => adapterHfRadar(p, 'HF_RADAR_ARRAY')
export const adapterHfRadarMonopoles = (p: ParameterQuery) => adapterHfRadar(p, 'HF_RADAR_MONOPOLES')
/** Radar X-Band (WaMoS HRC) diambil dengan cara yang sama: grid arus per jam dari server data observasi. */
export const adapterXband = (p: ParameterQuery) => adapterHfRadar(p, 'XBAND')

const INFO_RADAR = {
  HF_RADAR_ARRAY: {
    nama: 'HF Radar Array', jalur: 'sumber/hfradar', jaringan: ['ARRAY'],
    indeks: 'WERA combined NetCDF (cur/wav/win_asc_netcdf)',
    akses: 'SFTP server HF Radar Array lewat VPN (layanan analisis)', zonaTimestamp: 'UTC (variabel time NetCDF)'
  },
  HF_RADAR_MONOPOLES: {
    nama: 'HF Radar Monopoles', jalur: 'sumber/hfradar', jaringan: ['MONO'],
    indeks: 'CODAR SeaSonde Totals (TOTL_*.tuv / NetCDF)',
    akses: 'SFTP server HF Radar Monopoles lewat server data observasi (layanan analisis)', zonaTimestamp: 'UTC (%TimeStamp berkas TUV)'
  },
  XBAND: {
    nama: 'Radar X-Band', jalur: 'sumber/xband', jaringan: undefined,
    indeks: 'WaMoS HRC (XBAND/<SITE>/YYYY/MM/DD/HH/HRC/*.HRC.tar.gz)',
    akses: 'SFTP server data observasi 202.90.199.148 (layanan analisis)', zonaTimestamp: 'UTC (nama berkas dan TIME kepala HRC)'
  }
} as const

async function adapterHfRadar(p: ParameterQuery, sumber: 'HF_RADAR_ARRAY' | 'HF_RADAR_MONOPOLES' | 'XBAND'): Promise<HasilAdapter> {
  const info = INFO_RADAR[sumber]
  const namaSumber = info.nama
  const dasar: HasilAdapter = {
    sumber, status: 'NO_DATA', pesan: '', jumlahMentah: 0, dipotong: false, rekaman: [],
    sumberData: { indeks: info.indeks, akses: info.akses, zonaTimestamp: info.zonaTimestamp }
  }
  let hasil: any
  try {
    hasil = await $fetch<any>(`${String(useRuntimeConfig().insidenServiceUrl).replace(/\/$/, '')}/${info.jalur}`, {
      method: 'POST',
      body: {
        latitude: p.latitude, longitude: p.longitude, radiusKm: p.radiusKm,
        waktuKejadianUtc: p.waktuKejadianUtc.toISOString(), mulaiUtc: p.mulaiUtc.toISOString(), akhirUtc: p.akhirUtc.toISOString(),
        ...(info.jaringan ? { jaringan: info.jaringan } : {})
      },
      signal: AbortSignal.timeout(600_000)
    })
  } catch (error: any) {
    const kode = Number(error?.statusCode || 0)
    if (kode === 503) return { ...dasar, status: 'UNAVAILABLE', pesan: `Kredensial ${namaSumber} belum diisi pada layanan analisis.` }
    if (kode === 400) return { ...dasar, status: 'ERROR', pesan: 'Jendela waktu tidak valid untuk pengambilan HF Radar.' }
    if (!kode) return { ...dasar, status: 'UNAVAILABLE', pesan: 'Layanan analisis tidak dapat dihubungi.' }
    return { ...dasar, status: 'ERROR', pesan: `Pengambilan data ${namaSumber} gagal.` }
  }

  const rekaman: RekamanKanonik[] = []
  for (const r of hasil?.rekaman || []) {
    const ms = Date.parse(r.waktuUtc)
    if (!Number.isFinite(ms)) continue
    const jarak = jarakGeodesikKm(p.latitude, p.longitude, r.latitude, r.longitude)
    if (jarak > p.radiusKm) continue
    rekaman.push({
      sumber,
      platformId: r.platformId,
      platformNama: r.platformNama,
      waktuUtc: new Date(ms).toISOString(),
      timestampMentah: r.waktuUtc,
      asumsiZonaMentah: 'UTC',
      latitude: r.latitude,
      longitude: r.longitude,
      jarakKm: jarak,
      selisihMenit: Math.round((ms - p.waktuKejadianUtc.getTime()) / 60000),
      nilai: r.nilai || {},
      qc: r.qc || {},
      flagSumber: r.flagSumber || {}
    })
  }
  const semua = (hasil?.dataset || []) as Array<{ dataset: string; nama: string; jaringan: string; status: string; jumlah: number; pesan: string }>
  // Radar yang tidak mencakup lokasi kejadian bukan kegagalan; yang dinilai hanya radar yang relevan.
  const relevan = semua.filter(d => d.status !== 'OUT_OF_COVERAGE')
  const gagal = relevan.filter(d => d.status === 'ERROR' || d.status === 'UNAVAILABLE')
  dasar.sumberData.radar = semua.map(d => ({ id: d.dataset, nama: d.nama, jaringan: d.jaringan, status: d.status, jumlah: d.jumlah, pesan: d.pesan }))
  if (hasil?.jendela) dasar.sumberData.jendelaRadar = hasil.jendela
  if (!relevan.length) {
    return { ...dasar, status: 'NO_DATA', pesan: `Lokasi kejadian di luar cakupan semua ${namaSumber}.` }
  }
  let status: HasilAdapter['status'] = 'SUCCESS'
  if (gagal.length === relevan.length) status = gagal.every(d => d.status === 'UNAVAILABLE') ? 'UNAVAILABLE' : 'ERROR'
  else if (!rekaman.length) status = 'NO_DATA'
  else if (gagal.length) status = 'PARTIAL'
  return {
    ...dasar,
    jumlahMentah: (hasil?.rekaman || []).length,
    rekaman,
    status,
    pesan: [
      status === 'UNAVAILABLE' ? `Server ${namaSumber} (${gagal.map(d => d.nama).join(', ')}) tidak dapat dihubungi dari layanan analisis.` : '',
      status === 'NO_DATA' ? `Tidak ada observasi ${namaSumber} dalam radius ${p.radiusKm} km dari lokasi kejadian selama jendela analisis.` : '',
      status === 'PARTIAL' ? `${gagal.length} radar gagal diambil (${gagal.map(d => d.nama).join(', ')}).` : '',
      hasil?.jendela ? `Jendela ${namaSumber} dibatasi ±24 jam dari waktu kejadian, satu berkas per jam.` : ''
    ].filter(Boolean).join(' ')
  }
}

// ------------------------------------------------------------------ VAWS

const FIELD_VAWS = [
  'imei', 'bmkg_id', 'wmoID', 'lat', 'lon', 'MESSAGEDATE', 'sog10', 'cog10',
  'wind_force', 'wind_force_QC', 'wind_direction', 'wind_direction_QC',
  'sea_temperature', 'sea_temperature_QC', 'pressure', 'pressure_QC'
]

export async function adapterVaws(p: ParameterQuery): Promise<HasilAdapter> {
  const dasar: HasilAdapter = {
    sumber: 'VAWS', status: 'NO_DATA', pesan: '', jumlahMentah: 0, dipotong: false, rekaman: [],
    sumberData: { indeks: 'mms-vaws-sterela', akses: 'Elasticsearch (proxy Kibana MMS)', zonaTimestamp: 'UTC (bawaan)' }
  }
  if (!esCredentialsConfigured()) {
    return { ...dasar, status: 'UNAVAILABLE', pesan: 'Kredensial Elasticsearch belum diisi pada server.' }
  }
  try {
    let hasil
    try {
      hasil = await ambilSemua(esSearchVaws, { ...filterDasar(p, true), fields: FIELD_VAWS })
    } catch (error: any) {
      // Bila LOCATION pada indeks VAWS bukan geo_point, saring radius di sini saja.
      if (Number(error?.statusCode) !== 400) throw error
      hasil = await ambilSemua(esSearchVaws, { ...filterDasar(p, false), fields: FIELD_VAWS })
      dasar.sumberData.catatan = 'Prefilter geo Elasticsearch tidak tersedia; radius disaring oleh MOAMS.'
    }
    const rekaman: RekamanKanonik[] = []
    for (const hit of hasil.hits) {
      const f = hit.fields || {}
      const r0 = rekamanDasar('VAWS', f, p)
      if (!r0 || r0.jarakKm > p.radiusKm) continue
      const imei = String(pertama(f, 'imei') || '')
      const r: RekamanKanonik = {
        ...r0,
        platformId: imei || String(pertama(f, 'bmkg_id') || 'VAWS'),
        platformNama: imei ? vesselName(imei) : String(pertama(f, 'bmkg_id') || 'VAWS'),
        nilai: {}, qc: {}, flagSumber: {}
      }
      // wind_force dipetakan sebagai kecepatan angin m/s (keputusan proyek);
      // validasi semantiknya masih terbuka (O-003) dan dicantumkan di laporan.
      isiVariabel(r, f, 'wind_speed', 'wind_force')
      isiVariabel(r, f, 'wind_direction', 'wind_direction', normalisasiDerajat)
      isiVariabel(r, f, 'sea_temperature', 'sea_temperature', kelvinKeCelsius)
      isiVariabel(r, f, 'air_pressure', 'pressure', paKeHpa)
      r.flagSumber.sog10 = angka(f, 'sog10')
      r.flagSumber.cog10 = angka(f, 'cog10')
      rekaman.push(r)
    }
    return {
      ...dasar,
      jumlahMentah: hasil.hits.length,
      dipotong: hasil.dipotong,
      rekaman,
      status: !rekaman.length ? 'NO_DATA' : hasil.dipotong ? 'PARTIAL' : 'SUCCESS',
      pesan: !rekaman.length
        ? `Tidak ada observasi VAWS dalam radius ${p.radiusKm} km dari lokasi kejadian selama jendela analisis.`
        : hasil.dipotong ? `Data dipotong pada ${MAKS_DOKUMEN} dokumen; perkecil jendela atau radius.` : ''
    }
  } catch (error) {
    return { ...dasar, ...klasifikasiGalat(error) }
  }
}
