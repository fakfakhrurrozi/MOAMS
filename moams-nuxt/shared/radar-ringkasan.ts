/**
 * Ringkasan Monitoring Radar per lokasi dan per jaringan untuk bagian Gambaran Umum
 * dan Ringkasan Eksekutif. Masukannya ringkasan seri (shared/radar-monitoring.ts).
 */
import { AMBANG_RADAR, type SeriRingkas } from './radar-monitoring.ts'

export type StatusLokasi = 'NORMAL' | 'WASPADA' | 'KRITIS' | 'TIDAK_TERBACA' | 'BELUM'

export interface JamLokasi { jam: number, persen: number | null, kosong: number }

export interface RingkasLokasi {
  kunci: string
  radar: string
  lokasi: string
  jaringan: SeriRingkas['jaringan']
  status: StatusLokasi
  produk: number
  ok: number
  warning: number
  notOk: number
  offline: number
  berkasKosong: number
  rataEfektif: number | null
  rataBerkas: number | null
  terakhirBerkas: string | null
  pesanServer: string
  masalah: Masalah[]
  jam: JamLokasi[]
}

export const LABEL_STATUS_LOKASI: Record<StatusLokasi, string> = {
  NORMAL: 'Normal',
  WASPADA: 'Perlu dipantau',
  KRITIS: 'Bermasalah',
  TIDAK_TERBACA: 'Server tidak terbaca',
  BELUM: 'Belum ada data'
}

export const NAMA_JARINGAN: Record<SeriRingkas['jaringan'], string> = {
  ARRAY: 'HF Radar Array', MONO: 'HF Radar Monopoles', XBAND: 'X-Band'
}

const rata = (n: (number | null)[]) => {
  const v = n.filter((x): x is number => typeof x === 'number')
  return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length * 10) / 10 : null
}

/** Nama produk pendek ("Radial arus A10-DLolak (.ruv)" -> "Radial arus A10-DLolak"). */
const pendek = (s: SeriRingkas) => {
  const nama = s.produk.replace(/\s*\((?:grid gabungan|NetCDF|\.tuv|\.ruv|sampel[^)]*)\)/g, '').replace(/\s+\(.*\)$/, '')
  const frek = s.kelompok && /frequency/.test(s.kelompok) ? ` (${s.kelompok.replace(' frequency', '')})` : ''
  return nama + frek
}
const unik = (seri: SeriRingkas[]) => [...new Set(seri.map(pendek))]

export type JenisMasalah = 'server' | 'tanpa' | 'berhenti' | 'terlambat' | 'rendah' | 'kosong' | 'sebagian'

/** Satu jenis masalah pada satu lokasi: judul singkat, penjelasan dalam bahasa biasa, dan produk yang terkena. */
export interface Masalah { jenis: JenisMasalah, judul: string, keterangan: string, produk: string[] }

/** Masalah satu lokasi, urut dari yang paling berat. */
function daftarMasalah(seri: SeriRingkas[]): Masalah[] {
  const keluar: Masalah[] = []
  const tanpaBerkas = seri.filter(s => s.statusTunda === 'OFFLINE' && !s.terakhirBerkas)
  const berhenti = seri.filter(s => s.statusTunda === 'OFFLINE' && s.terakhirBerkas)
  if (tanpaBerkas.length) {
    keluar.push({ jenis: 'tanpa', judul: 'Belum ada berkas hari ini', produk: unik(tanpaBerkas),
      keterangan: 'Sejak 00.00 UTC tidak satu pun berkas masuk untuk produk berikut. Kemungkinan site atau proses pengolahannya mati.' })
  }
  if (berhenti.length) {
    const jam = berhenti.map(s => s.terakhirBerkas!.slice(0, 5)).sort()
    const rentang = jam[0] === jam.at(-1) ? `pukul ${jam[0]}` : `antara ${jam[0]} dan ${jam.at(-1)}`
    keluar.push({ jenis: 'berhenti', judul: 'Berhenti mengirim', produk: unik(berhenti),
      keterangan: `Berkas terakhir masuk ${rentang} UTC, dan sudah lebih dari 90 menit tidak ada berkas baru.` })
  }
  const terlambat = seri.filter(s => s.statusTunda === 'TERLAMBAT')
  if (terlambat.length) {
    keluar.push({ jenis: 'terlambat', judul: 'Terlambat masuk', produk: unik(terlambat),
      keterangan: 'Berkas terakhir sudah melewati batas normal (Array 55 menit, Monopoles 35 menit) tetapi belum 90 menit. Biasanya menyusul sendiri.' })
  }
  const rendah = seri.filter(s => s.statusTunda !== 'OFFLINE' && (s.status === 'NOT OK' || s.status === 'WARNING'))
  if (rendah.length) {
    const min = Math.min(...rendah.map(s => s.persenEfektif ?? 0))
    keluar.push({ jenis: 'rendah', judul: 'Data yang bisa dipakai sedikit', produk: unik(rendah),
      keterangan: `Ketersediaan efektif di bawah ${AMBANG_RADAR.okPersen}% (terendah ${min.toLocaleString('id-ID')}%): banyak jam yang berkasnya tidak ada atau kosong.` })
  }
  const kosong = seri.filter(s => s.berkasKosong > 0)
  if (kosong.length) {
    const n = kosong.reduce((a, s) => a + s.berkasKosong, 0)
    const alasan = kosong.find(s => s.alasanUtama)?.alasanUtama
    keluar.push({ jenis: 'kosong', judul: `${n.toLocaleString('id-ID')} berkas masuk tetapi kosong`, produk: unik(kosong),
      keterangan: `Berkas tiba tepat waktu tetapi isinya tidak dapat dipakai${alasan ? ` (${alasan})` : ''}.` })
  }
  const sebagian = seri.filter(s => s.alasanUtama && !s.berkasKosong && s.status === 'OK' && s.berkasSebagian > 0)
  if (sebagian.length) {
    keluar.push({ jenis: 'sebagian', judul: 'Isi sebagian', produk: unik(sebagian),
      keterangan: `Berkas berisi data, tetapi cakupannya lebih kecil dari biasanya (${[...new Set(sebagian.map(s => s.alasanUtama))].slice(0, 2).join('; ')}).` })
  }
  return keluar
}

export function ringkasLokasi(seri: SeriRingkas[]): RingkasLokasi[] {
  const grup = new Map<string, SeriRingkas[]>()
  for (const s of seri) {
    const k = `${s.radar}|${s.lokasi}`
    grup.set(k, [...(grup.get(k) || []), s])
  }
  return [...grup.entries()].map(([kunci, daftar]) => {
    const tidakTerbaca = daftar.every(s => s.status === 'TIDAK TERBACA')
    const offline = daftar.filter(s => s.statusTunda === 'OFFLINE').length
    const notOk = daftar.filter(s => s.status === 'NOT OK' || s.status === 'TIDAK TERBACA').length
    const warning = daftar.filter(s => s.status === 'WARNING').length
    const berkasKosong = daftar.reduce((a, s) => a + s.berkasKosong, 0)
    let status: StatusLokasi
    if (tidakTerbaca) status = 'TIDAK_TERBACA'
    else if (daftar.every(s => s.status === 'BELUM WAKTUNYA')) status = 'BELUM'
    else if (notOk || offline) status = 'KRITIS'
    else if (warning || berkasKosong || daftar.some(s => s.statusTunda === 'TERLAMBAT')) status = 'WASPADA'
    else status = 'NORMAL'
    // Pita 24 jam gabungan: slot berisi dibagi slot yang diharapkan, semua produk lokasi ini.
    const jam: JamLokasi[] = Array.from({ length: 24 }, (_, j) => {
      let harapan = 0
      let efektif = 0
      let kosong = 0
      for (const s of daftar) {
        const x = s.jam[j]
        if (!x || x.status === 'MENDATANG' || x.status === 'TIDAK_TERBACA') continue
        harapan += x.harapan
        efektif += x.efektif
        kosong += x.kosong
      }
      return { jam: j, persen: harapan ? Math.round(efektif / harapan * 100) : null, kosong }
    })
    const terakhir = daftar.map(s => s.terakhirBerkas).filter((x): x is string => !!x).sort().at(-1) ?? null
    return {
      kunci, radar: daftar[0]!.radar, lokasi: daftar[0]!.lokasi, jaringan: daftar[0]!.jaringan, status,
      produk: daftar.length, ok: daftar.filter(s => s.status === 'OK').length, warning, notOk, offline, berkasKosong,
      rataEfektif: rata(daftar.map(s => s.persenEfektif)), rataBerkas: rata(daftar.map(s => s.persenBerkas)),
      terakhirBerkas: terakhir, pesanServer: tidakTerbaca ? daftar[0]!.pesan : '',
      masalah: tidakTerbaca
        ? [{ jenis: 'server', judul: 'Server radar tidak dapat dibaca', keterangan: daftar[0]!.pesan || 'Tanpa keterangan dari layanan analisis.', produk: [] }]
        : daftarMasalah(daftar),
      jam
    }
  })
}

export interface RingkasJaringan {
  jaringan: SeriRingkas['jaringan']
  nama: string
  lokasi: number
  normal: number
  waspada: number
  kritis: number
  rataEfektif: number | null
}

export function ringkasJaringan(lokasi: RingkasLokasi[]): RingkasJaringan[] {
  return (['ARRAY', 'MONO', 'XBAND'] as const).map((j) => {
    const l = lokasi.filter(x => x.jaringan === j)
    return {
      jaringan: j, nama: NAMA_JARINGAN[j], lokasi: l.length,
      normal: l.filter(x => x.status === 'NORMAL').length,
      waspada: l.filter(x => x.status === 'WASPADA' || x.status === 'BELUM').length,
      kritis: l.filter(x => x.status === 'KRITIS' || x.status === 'TIDAK_TERBACA').length,
      rataEfektif: rata(l.map(x => x.rataEfektif))
    }
  }).filter(x => x.lokasi)
}

/** Kelas warna pita/peta untuk persentase efektif satu jam (null = belum waktunya). */
export function kelasPersen(p: number | null) {
  if (p === null) return 'p-na'
  if (p >= AMBANG_RADAR.okPersen) return 'p-ok'
  if (p >= AMBANG_RADAR.warningPersen) return 'p-warn'
  if (p > 0) return 'p-low'
  return 'p-nol'
}

const URUTAN: Record<StatusLokasi, number> = { TIDAK_TERBACA: 0, KRITIS: 1, WASPADA: 2, BELUM: 3, NORMAL: 4 }
export const urutBerat = (a: RingkasLokasi, b: RingkasLokasi) => URUTAN[a.status] - URUTAN[b.status] || (a.rataEfektif ?? 0) - (b.rataEfektif ?? 0)
