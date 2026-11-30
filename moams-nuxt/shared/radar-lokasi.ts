/**
 * Posisi site radar untuk peta Monitoring Radar. Kunci = `${radar}|${lokasi}`, sama dengan
 * pengelompokan seri dari layanan analisis (radar_cek.py). Koordinat HF Radar dari
 * server/utils/hf-radar-sites.json (daftar koordinat Array dan Monopole), X-Band dari
 * shared/xband-sites.ts.
 */
export interface SiteRadar { nama: string, lat: number, lon: number }
export interface LokasiRadar { kunci: string, radar: string, lokasi: string, singkat: string, jaringan: 'ARRAY' | 'MONO' | 'XBAND', site: SiteRadar[] }

const A = 'HF Radar Array'
const M = 'HF Radar Monopoles'
const X = 'X-Band'

export const LOKASI_RADAR: LokasiRadar[] = [
  { radar: A, lokasi: 'Selat Sunda', singkat: 'Sunda', jaringan: 'ARRAY', site: [{ nama: 'Carita', lat: -6.239177, lon: 105.82528 }, { nama: 'Tanjung Lesung', lat: -6.48092, lon: 105.650875 }] },
  { radar: A, lokasi: 'Yogyakarta', singkat: 'Yogyakarta', jaringan: 'ARRAY', site: [{ nama: 'Pandan', lat: -7.774562, lon: 109.57686 }, { nama: 'Glagah', lat: -7.912174, lon: 110.066273 }] },
  { radar: A, lokasi: 'Padang', singkat: 'Padang', jaringan: 'ARRAY', site: [{ nama: 'Anas', lat: -0.633124, lon: 100.119482 }, { nama: 'Al-Hakim', lat: -0.96136, lon: 100.353091 }] },
  { radar: A, lokasi: 'Natuna', singkat: 'Natuna', jaringan: 'ARRAY', site: [{ nama: 'Tanjung', lat: 4.025514, lon: 108.331414 }, { nama: 'Teluk Buton', lat: 4.151578, lon: 108.231161 }] },
  { radar: A, lokasi: 'Aceh', singkat: 'Aceh', jaringan: 'ARRAY', site: [{ nama: 'Ujong Batee', lat: 5.654357, lon: 95.428063 }, { nama: 'Lamteungoh', lat: 5.548255, lon: 95.255532 }] },
  { radar: A, lokasi: 'Nusa Tenggara Timur', singkat: 'NTT', jaringan: 'ARRAY', site: [{ nama: 'Haubenkase', lat: -10.357896, lon: 123.734691 }, { nama: 'Teres', lat: -10.303065, lon: 123.904325 }] },
  { radar: A, lokasi: 'Manado', singkat: 'Manado', jaringan: 'ARRAY', site: [{ nama: 'Lolak', lat: 0.890585, lon: 124.012367 }, { nama: 'Poigar', lat: 1.006278, lon: 124.293129 }] },
  { radar: A, lokasi: 'Selayar', singkat: 'Selayar', jaringan: 'ARRAY', site: [{ nama: 'Merpati', lat: -5.5533333, lon: 120.2044444 }, { nama: 'Opu Karajeng', lat: -5.9019444, lon: 120.4511111 }] },
  { radar: M, lokasi: 'Selat Bali', singkat: 'Bali', jaringan: 'MONO', site: [{ nama: 'Boom', lat: -8.20405, lon: 114.3857 }, { nama: 'Waru', lat: -8.1536667, lon: 114.3996833 }] },
  { radar: M, lokasi: 'Labuan Bajo', singkat: 'Labuan Bajo', jaringan: 'MONO', site: [{ nama: 'Lawa', lat: -8.45195, lon: 119.5842667 }, { nama: 'Kara', lat: -8.4482333, lon: 119.8627833 }] },
  { radar: M, lokasi: 'Selat Sunda', singkat: 'Sunda (Mono)', jaringan: 'MONO', site: [{ nama: 'Batu', lat: -5.9094833, lon: 106.0075 }, { nama: 'Dali', lat: -5.9937, lon: 105.981 }] },
  { radar: M, lokasi: 'Selat Lombok', singkat: 'Lombok', jaringan: 'MONO', site: [{ nama: 'Tiga', lat: -8.5478833, lon: 115.4886333 }, { nama: 'Sera', lat: -8.4450833, lon: 115.6692333 }] },
  { radar: X, lokasi: 'Batam', singkat: 'Batam', jaringan: 'XBAND', site: [{ nama: 'Batam', lat: 1.164566667, lon: 103.9967167 }] },
  { radar: X, lokasi: 'Belawan', singkat: 'Belawan', jaringan: 'XBAND', site: [{ nama: 'Belawan', lat: 3.78835, lon: 98.7151 }] },
  { radar: X, lokasi: 'Padang', singkat: 'Padang (X)', jaringan: 'XBAND', site: [{ nama: 'Teluk Bayur', lat: -1.04052, lon: 100.38025 }] }
].map(l => ({ ...l, kunci: `${l.radar}|${l.lokasi}` })) as LokasiRadar[]

export const lokasiRadar = (kunci: string) => LOKASI_RADAR.find(l => l.kunci === kunci)

/** Titik tengah site (posisi penanda lokasi di peta). */
export function pusatLokasi(l: LokasiRadar): [number, number] {
  return [l.site.reduce((a, s) => a + s.lat, 0) / l.site.length, l.site.reduce((a, s) => a + s.lon, 0) / l.site.length]
}
