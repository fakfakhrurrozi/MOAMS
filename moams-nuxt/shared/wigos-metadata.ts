/**
 * WIGOS Metadata Standard (WMDS), WMO-No. 1192.
 *
 * Berkas ini berisi daftar elemen ke-10 kategori WMDS beserta statusnya
 * (M = wajib, C = bersyarat, O = opsional), serta daftar kode untuk elemen
 * yang memakai tabel kode. Nilai kode mengikuti notasi WIGOS Metadata
 * Representation (WMDR, codes.wmo.int/wmdr) bila tabel kodenya baku;
 * label ditulis dalam bahasa Indonesia agar mudah dipilih pengguna.
 */

export interface CodeOption { value: string; label: string; description?: string }

/** 3-01 Region of origin of data. Seluruh wilayah Indonesia termasuk RA V. */
export const WMO_REGION = { value: 'southWestPacific', label: 'RA V - Pasifik Barat Daya' }
/** 3-02 Territory of origin of data. */
export const WMO_TERRITORY = { value: 'IDN', label: 'Indonesia' }

/** 3-04 Station/platform type (WMDR FacilityType). */
export const STATION_TYPES: CodeOption[] = [
  { value: 'landFixed', label: 'Darat, tetap', description: 'Stasiun darat di lokasi tetap, termasuk di pelabuhan atau pesisir' },
  { value: 'landMobile', label: 'Darat, bergerak' },
  { value: 'seaFixed', label: 'Laut, tetap', description: 'Anjungan, pelampung tertambat, atau tiang di laut' },
  { value: 'seaMobile', label: 'Laut, bergerak', description: 'Kapal, pelampung hanyut, atau float' },
  { value: 'lakeRiverFixed', label: 'Danau/sungai, tetap' },
  { value: 'lakeRiverMobile', label: 'Danau/sungai, bergerak' },
  { value: 'underwaterFixed', label: 'Bawah air, tetap' },
  { value: 'underwaterMobile', label: 'Bawah air, bergerak' },
  { value: 'airMobile', label: 'Udara, bergerak' },
  { value: 'spaceBased', label: 'Antariksa (satelit)' }
]

/** 3-09 Station operating status (WMDR ReportingStatus), diturunkan dari status aset. */
export const OPERATING_STATUS: Record<string, CodeOption> = {
  ACTIVE: { value: 'operational', label: 'Operational - beroperasi' },
  MAINTENANCE: { value: 'partlyOperational', label: 'Partly operational - beroperasi sebagian' },
  INACTIVE: { value: 'nonReporting', label: 'Non-reporting - tidak melapor' },
  DECOMMISSIONED: { value: 'closed', label: 'Closed - ditutup' }
}

/** 2-01 Application area(s), mengikuti daftar area aplikasi WMO Rolling Review of Requirements. */
export const APPLICATION_AREAS: CodeOption[] = [
  { value: 'globalNWP', label: 'Prakiraan cuaca numerik global (Global NWP)' },
  { value: 'highResNWP', label: 'Prakiraan cuaca numerik resolusi tinggi (High-resolution NWP)' },
  { value: 'nowcasting', label: 'Nowcasting dan prakiraan sangat jangka pendek' },
  { value: 'subseasonalLonger', label: 'Prakiraan subseasonal hingga jangka panjang' },
  { value: 'aeronautical', label: 'Meteorologi penerbangan' },
  { value: 'oceanApplications', label: 'Aplikasi kelautan, termasuk layanan maritim (Ocean applications)' },
  { value: 'agricultural', label: 'Meteorologi pertanian' },
  { value: 'hydrology', label: 'Hidrologi' },
  { value: 'climateMonitoring', label: 'Pemantauan iklim (GCOS)' },
  { value: 'climateApplications', label: 'Aplikasi iklim' },
  { value: 'atmosphericChemistry', label: 'Kimia atmosfer' }
]

/** 4-01 Surface cover, skema IGBP (MODIS MCD12Q1). 4-02 otomatis "IGBP" bila diisi. */
export const SURFACE_COVER_SCHEME = 'IGBP (MODIS MCD12Q1)'
export const SURFACE_COVER: CodeOption[] = [
  { value: 'waterBodies', label: 'Badan air (laut, danau, sungai)' },
  { value: 'urbanAndBuiltUp', label: 'Perkotaan dan terbangun (pelabuhan, dermaga)' },
  { value: 'evergreenBroadleafForest', label: 'Hutan daun lebar selalu hijau' },
  { value: 'deciduousBroadleafForest', label: 'Hutan daun lebar gugur' },
  { value: 'mixedForest', label: 'Hutan campuran' },
  { value: 'closedShrublands', label: 'Semak rapat' },
  { value: 'openShrublands', label: 'Semak terbuka' },
  { value: 'woodySavannas', label: 'Sabana berkayu' },
  { value: 'savannas', label: 'Sabana' },
  { value: 'grasslands', label: 'Padang rumput' },
  { value: 'permanentWetlands', label: 'Lahan basah permanen (mangrove, rawa)' },
  { value: 'croplands', label: 'Lahan pertanian' },
  { value: 'croplandNaturalMosaic', label: 'Mosaik pertanian dan vegetasi alami' },
  { value: 'barren', label: 'Lahan terbuka/tandus (pasir, batuan)' }
]

/** 4-06 Surface roughness, klasifikasi Davenport (WMO-No. 8, Vol. I, Bab 5). */
export const SURFACE_ROUGHNESS: CodeOption[] = [
  { value: 'sea', label: '1 Laut (z0 0,0002 m)' },
  { value: 'smooth', label: '2 Halus (z0 0,005 m)' },
  { value: 'open', label: '3 Terbuka (z0 0,03 m)' },
  { value: 'roughlyOpen', label: '4 Agak terbuka (z0 0,10 m)' },
  { value: 'rough', label: '5 Kasar (z0 0,25 m)' },
  { value: 'veryRough', label: '6 Sangat kasar (z0 0,5 m)' },
  { value: 'closed', label: '7 Tertutup (z0 1,0 m)' },
  { value: 'chaotic', label: '8 Kacau (z0 ≥ 2 m)' }
]

/** 4-07 Climate zone, klasifikasi Köppen-Geiger. */
export const CLIMATE_ZONES: CodeOption[] = [
  { value: 'Af', label: 'Af - Hutan hujan tropis' },
  { value: 'Am', label: 'Am - Monsun tropis' },
  { value: 'Aw', label: 'Aw - Sabana tropis (musim kering di musim dingin)' },
  { value: 'As', label: 'As - Sabana tropis (musim kering di musim panas)' },
  { value: 'BSh', label: 'BSh - Stepa panas' },
  { value: 'BWh', label: 'BWh - Gurun panas' },
  { value: 'Cfa', label: 'Cfa - Subtropis lembap' },
  { value: 'Cfb', label: 'Cfb - Oseanik / dataran tinggi tropis' },
  { value: 'Cwa', label: 'Cwa - Subtropis musim dingin kering' },
  { value: 'Cwb', label: 'Cwb - Dataran tinggi subtropis' },
  { value: 'ET', label: 'ET - Tundra / pegunungan tinggi' }
]

/** 1-05 Representativeness, skala pada WMO-No. 8 Vol. I Annex 1.B. */
export const REPRESENTATIVENESS: CodeOption[] = [
  { value: 'microscale', label: 'Mikro (< 100 m)' },
  { value: 'toposcale', label: 'Lokal / toposkala (100 m - 3 km)' },
  { value: 'mesoscale', label: 'Meso (3 - 100 km)' },
  { value: 'largeScale', label: 'Skala besar (100 - 3.000 km)' }
]

/** 6-03 Sampling strategy. */
export const SAMPLING_STRATEGIES: CodeOption[] = [
  { value: 'continuous', label: 'Kontinu' },
  { value: 'regular', label: 'Berkala teratur' },
  { value: 'irregular', label: 'Tidak teratur' },
  { value: 'eventDriven', label: 'Dipicu kejadian' }
]

/** 7-06 Level of data (WMO Manual on GDPFS). */
export const DATA_LEVELS: CodeOption[] = [
  { value: 'level0', label: 'Level 0 - data mentah instrumen' },
  { value: 'level1', label: 'Level I - data dalam satuan fisis' },
  { value: 'level2', label: 'Level II - parameter turunan / hasil QC' },
  { value: 'level3', label: 'Level III - data analisis / gridded' }
]

/** 7-10 Reference time. */
export const REFERENCE_TIMES: CodeOption[] = [
  { value: 'UTC', label: 'UTC' },
  { value: 'WIB', label: 'Waktu setempat (WIB/WITA/WIT)' }
]

/** 7-14 Schedule of international exchange. */
export const INTERNATIONAL_EXCHANGE: CodeOption[] = [
  { value: 'exchanged', label: 'Dipertukarkan internasional (WIS/GTS)' },
  { value: 'notExchanged', label: 'Tidak dipertukarkan internasional' }
]

/** 9-02 Data policy, mengacu WMO Unified Data Policy (Resolusi 1 Cg-Ext(2021)). */
export const DATA_POLICIES: CodeOption[] = [
  { value: 'core', label: 'WMO Core - dipertukarkan bebas tanpa syarat' },
  { value: 'recommended', label: 'WMO Recommended - dipertukarkan dengan syarat' },
  { value: 'restricted', label: 'Terbatas - kebijakan data BMKG' }
]

export type ElementStatus = 'M' | 'C' | 'O'

/** Daftar elemen WMDS (Tabel 2 WMO-No. 1192). */
export const WMDS_ELEMENTS: Array<{ id: string; category: number; name: string; label: string; status: ElementStatus; condition?: string }> = [
  { id: '1-01', category: 1, name: 'Observed variable - measurand', label: 'Variabel teramati', status: 'M' },
  { id: '1-02', category: 1, name: 'Measurement unit', label: 'Satuan pengukuran', status: 'C', condition: 'Wajib untuk variabel terukur' },
  { id: '1-03', category: 1, name: 'Temporal extent', label: 'Rentang waktu observasi', status: 'M' },
  { id: '1-04', category: 1, name: 'Spatial extent', label: 'Cakupan spasial', status: 'M' },
  { id: '1-05', category: 1, name: 'Representativeness', label: 'Keterwakilan', status: 'O' },
  { id: '2-01', category: 2, name: 'Application area(s)', label: 'Area aplikasi', status: 'O' },
  { id: '2-02', category: 2, name: 'Programme/network affiliation', label: 'Afiliasi program/jaringan', status: 'M' },
  { id: '3-01', category: 3, name: 'Region of origin of data', label: 'Region WMO', status: 'C', condition: 'Wajib untuk stasiun darat tetap' },
  { id: '3-02', category: 3, name: 'Territory of origin of data', label: 'Negara/teritori', status: 'C', condition: 'Wajib untuk stasiun darat tetap' },
  { id: '3-03', category: 3, name: 'Station/platform name', label: 'Nama stasiun/platform', status: 'M' },
  { id: '3-04', category: 3, name: 'Station/platform type', label: 'Jenis stasiun/platform', status: 'M' },
  { id: '3-06', category: 3, name: 'Station/platform unique identifier', label: 'WIGOS ID', status: 'M' },
  { id: '3-07', category: 3, name: 'Geospatial location', label: 'Lokasi geospasial', status: 'M' },
  { id: '3-08', category: 3, name: 'Data communication method', label: 'Metode komunikasi data', status: 'O' },
  { id: '3-09', category: 3, name: 'Station operating status', label: 'Status operasi stasiun', status: 'M' },
  { id: '3-10', category: 3, name: 'Station/platform cluster', label: 'Klaster stasiun', status: 'O' },
  { id: '4-01', category: 4, name: 'Surface cover', label: 'Tutupan permukaan', status: 'O' },
  { id: '4-02', category: 4, name: 'Surface cover classification scheme', label: 'Skema klasifikasi tutupan', status: 'C', condition: 'Wajib untuk observasi permukaan' },
  { id: '4-03', category: 4, name: 'Topography or bathymetry', label: 'Topografi/batimetri', status: 'O' },
  { id: '4-04', category: 4, name: 'Events at observing facility', label: 'Kejadian di lokasi observasi', status: 'O' },
  { id: '4-05', category: 4, name: 'Site information', label: 'Informasi lokasi', status: 'O' },
  { id: '4-06', category: 4, name: 'Surface roughness', label: 'Kekasaran permukaan', status: 'O' },
  { id: '4-07', category: 4, name: 'Climate zone', label: 'Zona iklim', status: 'O' },
  { id: '5-01', category: 5, name: 'Source of observation', label: 'Sumber observasi', status: 'M' },
  { id: '5-02', category: 5, name: 'Measurement/observing method', label: 'Metode pengukuran', status: 'M' },
  { id: '5-03', category: 5, name: 'Instrument specifications', label: 'Spesifikasi instrumen', status: 'O' },
  { id: '5-04', category: 5, name: 'Instrument operating status', label: 'Status operasi instrumen', status: 'O' },
  { id: '5-05', category: 5, name: 'Vertical distance of sensor', label: 'Jarak vertikal sensor', status: 'C', condition: 'Wajib bila permukaan acuan memengaruhi observasi' },
  { id: '5-06', category: 5, name: 'Configuration of instrumentation', label: 'Konfigurasi instrumentasi', status: 'C', condition: 'Wajib bila diatur praktik terbaik' },
  { id: '5-07', category: 5, name: 'Instrument control schedule', label: 'Jadwal kalibrasi/verifikasi', status: 'O' },
  { id: '5-08', category: 5, name: 'Instrument control result', label: 'Hasil kalibrasi/verifikasi', status: 'C', condition: 'Wajib untuk observasi instrumental' },
  { id: '5-09', category: 5, name: 'Instrument model and serial number', label: 'Model dan serial number', status: 'O' },
  { id: '5-10', category: 5, name: 'Instrument routine maintenance', label: 'Pemeliharaan rutin', status: 'O' },
  { id: '5-11', category: 5, name: 'Maintenance party', label: 'Pelaksana pemeliharaan', status: 'O' },
  { id: '5-12', category: 5, name: 'Geospatial location', label: 'Lokasi instrumen', status: 'C', condition: 'Wajib bila berbeda dari stasiun' },
  { id: '5-13', category: 5, name: 'Maintenance activity', label: 'Aktivitas pemeliharaan', status: 'O' },
  { id: '5-14', category: 5, name: 'Status of observation', label: 'Status observasi', status: 'O' },
  { id: '5-15', category: 5, name: 'Exposure of instruments', label: 'Exposure instrumen', status: 'C', condition: 'Wajib untuk observasi instrumental' },
  { id: '6-03', category: 6, name: 'Sampling strategy', label: 'Strategi sampling', status: 'O' },
  { id: '6-04', category: 6, name: 'Sampling time period', label: 'Periode sampling', status: 'O' },
  { id: '6-06', category: 6, name: 'Temporal sampling interval', label: 'Interval sampling', status: 'O' },
  { id: '6-08', category: 6, name: 'Schedule of observation', label: 'Jadwal observasi', status: 'M' },
  { id: '7-01', category: 7, name: 'Data-processing methods and algorithms', label: 'Metode pemrosesan data', status: 'O' },
  { id: '7-02', category: 7, name: 'Processing/analysis centre', label: 'Pusat pemrosesan', status: 'O' },
  { id: '7-03', category: 7, name: 'Temporal reporting period', label: 'Periode pelaporan', status: 'M' },
  { id: '7-04', category: 7, name: 'Spatial reporting interval', label: 'Interval pelaporan spasial', status: 'C', condition: 'Wajib untuk stasiun bergerak dan penginderaan jauh' },
  { id: '7-05', category: 7, name: 'Software/processor and version', label: 'Perangkat lunak dan versi', status: 'O' },
  { id: '7-06', category: 7, name: 'Level of data', label: 'Level data', status: 'O' },
  { id: '7-07', category: 7, name: 'Data format', label: 'Format data', status: 'O' },
  { id: '7-09', category: 7, name: 'Aggregation period', label: 'Periode agregasi', status: 'O' },
  { id: '7-10', category: 7, name: 'Reference time', label: 'Acuan waktu', status: 'O' },
  { id: '7-11', category: 7, name: 'Reference datum', label: 'Datum acuan', status: 'C', condition: 'Wajib bila besaran turunan bergantung pada datum lokal (misalnya tinggi muka air)' },
  { id: '7-13', category: 7, name: 'Timeliness (of reporting)', label: 'Ketepatan waktu pelaporan', status: 'O' },
  { id: '7-14', category: 7, name: 'Schedule of international exchange', label: 'Pertukaran internasional', status: 'M' },
  { id: '8-01', category: 8, name: 'Uncertainty of measurement', label: 'Ketidakpastian pengukuran', status: 'O' },
  { id: '8-03', category: 8, name: 'Quality flag', label: 'Flag kualitas', status: 'O' },
  { id: '8-04', category: 8, name: 'Quality flagging system', label: 'Sistem flag kualitas', status: 'C', condition: 'Wajib bila flag kualitas dilaporkan' },
  { id: '8-05', category: 8, name: 'Traceability', label: 'Ketertelusuran kalibrasi', status: 'C', condition: 'Wajib bila ketidakpastian dilaporkan' },
  { id: '9-01', category: 9, name: 'Supervising organization', label: 'Organisasi penanggung jawab', status: 'M' },
  { id: '9-02', category: 9, name: 'Data policy/use constraints', label: 'Kebijakan data', status: 'M' },
  { id: '10-01', category: 10, name: 'Contact (nominated focal point)', label: 'Kontak (focal point)', status: 'M' }
]

export const WMDS_CATEGORIES: Record<number, string> = {
  1: 'Variabel Teramati',
  2: 'Tujuan Observasi',
  3: 'Stasiun/Platform',
  4: 'Lingkungan',
  5: 'Instrumen dan Metode Observasi',
  6: 'Sampling',
  7: 'Pemrosesan dan Pelaporan Data',
  8: 'Kualitas Data',
  9: 'Kepemilikan dan Kebijakan Data',
  10: 'Kontak'
}

export const WIGOS_ID_PATTERN = /^0-\d{1,5}-\d{1,5}-[A-Za-z0-9]{1,16}$/

export function codeLabel(options: CodeOption[], value?: string) {
  return options.find(item => item.value === value)?.label || value || ''
}

/** Jenis stasiun bawaan per kategori aset MOAMS. */
export function defaultStationType(category: string) {
  if (category === 'VAWS') return 'seaMobile'
  return 'landFixed'
}
