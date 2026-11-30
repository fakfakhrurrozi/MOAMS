/**
 * Konfigurasi monitoring X-Band yang dipakai server dan halaman.
 *
 * Metode availability mengikuti dasbor X-Band sebelumnya (Streamlit) dan API
 * monitoring: satu jam dibagi enam slot 10 menit, dan sebuah slot dianggap
 * tersedia bila memuat minimal satu berkas HRC. Jumlah berkas per jam hanya
 * pengamatan, tidak dibandingkan dengan angka target, karena tiap site
 * menghasilkan HRC dengan selang yang berbeda.
 */

export const XBAND_SYSTEM = 'X-BAND'
export const XBAND_SLOT_MINUTES = 10
export const XBAND_SLOTS_PER_HOUR = 60 / XBAND_SLOT_MINUTES
export const XBAND_SLA_TARGET_PERCENT = 97

/**
 * Koordinat cadangan bila site belum ditautkan ke aset MOAMS. Bila sudah
 * ditautkan, koordinat aset yang dipakai. Site baru yang muncul di API tetap
 * ditampilkan walau belum tercantum di sini.
 */
export const XBAND_SITES: Record<string, { label: string; lat: number; lon: number }> = {
  BATAM: { label: 'Batam', lat: 1.164566667, lon: 103.9967167 },
  BELAWAN: { label: 'Belawan', lat: 3.78835, lon: 98.7151 },
  PADANG: { label: 'Padang', lat: -1.04052, lon: 100.38025 }
}

export function xbandSiteLabel(site: string) {
  return XBAND_SITES[site]?.label || site.charAt(0) + site.slice(1).toLowerCase()
}
