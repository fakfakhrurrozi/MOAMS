/**
 * Monitoring Radar (HF Radar Array, HF Radar Monopoles, X-Band): klasifikasi isi
 * berkas dan ringkasan harian. Lihat RANCANGAN_MONITORING_RADAR.md §2.
 *
 * Layanan analisis hanya melaporkan angka mentah per berkas (ukuran, titik
 * valid, komponen). Penilaian dilakukan di sini supaya ambang bisa diubah tanpa
 * mengubah layanan.
 */

export const AMBANG_RADAR = {
  /** Cakupan relatif terhadap acuan: ≥ lengkap = LENGKAP, < kosong = KOSONG, di antaranya SEBAGIAN. */
  lengkapPersen: 50,
  kosongPersen: 10,
  /** Status harian dari ketersediaan efektif. */
  okPersen: 80,
  warningPersen: 50,
  /** Berkas biasanya baru muncul di server beberapa puluh menit setelah waktunya. */
  tundaMenit: 60
}

export type StatusBerkas = 'LENGKAP' | 'SEBAGIAN' | 'KOSONG' | 'BELUM' | 'ADA'
export type StatusSlot = StatusBerkas | 'TIDAK_ADA' | 'MENDATANG' | 'TIDAK_TERBACA'

export interface BerkasMentah {
  waktu: string
  nama: string
  ukuran: number
  dicek: boolean
  titik: number | null
  total?: number | null
  komponen?: Record<string, number> | null
  galat?: string | null
  antre?: boolean
  /** Produk tsunami: jumlah berkas dalam slot 10 menit (satu yang dibuka isinya). */
  jumlah?: number
}

export interface SeriMentah {
  id: string
  jaringan: 'ARRAY' | 'MONO' | 'XBAND'
  radar: string
  lokasi: string
  produk: string
  /** Subkelompok dalam satu lokasi: "Low frequency", "High frequency", "Tsunami", atau kosong. */
  kelompok?: string
  tingkat: 'ISI' | 'KETERSEDIAAN'
  harapan: number
  slotMenit: number
  sampel: boolean
  ok: boolean
  pesan: string
  /** Batas keterlambatan berkas terakhir (menit): <= normal ONLINE, <= kritis TERLAMBAT, selebihnya OFFLINE. */
  tunda?: { normal: number, kritis: number } | null
  /** Ukuran berkas minimum (byte), mis. radial CODAR 30 KB dan total 10 KB (FILE_RULES). */
  minUkuran?: number | null
  berkas: BerkasMentah[]
}

export interface HasilPeriksa {
  tanggal: string
  dibuat: string
  selesai: boolean
  statistik?: { dibuka: number, antre: number, detik: number }
  seri: SeriMentah[]
}

export interface BerkasDinilai extends BerkasMentah {
  status: StatusBerkas
  alasan: string
  cakupan: number | null
}

export interface JamRingkas {
  jam: number
  status: StatusSlot
  harapan: number
  ada: number
  efektif: number
  kosong: number
  berkas: number
  titikMaks: number | null
}

export interface SeriRingkas {
  id: string
  jaringan: SeriMentah['jaringan']
  radar: string
  lokasi: string
  produk: string
  kelompok: string
  tingkat: SeriMentah['tingkat']
  sampel: boolean
  ok: boolean
  pesan: string
  acuan: number | null
  slotHarapan: number
  slotBerkas: number
  slotEfektif: number
  slotKosong: number
  persenBerkas: number | null
  persenEfektif: number | null
  status: 'OK' | 'WARNING' | 'NOT OK' | 'TIDAK TERBACA' | 'BELUM WAKTUNYA'
  jumlahBerkas: number
  berkasKosong: number
  berkasSebagian: number
  belumDicek: number
  terakhirBerkas: string | null
  terakhirBerisi: string | null
  /** Hari ini saja: menit sejak berkas terakhir sampai waktu pemeriksaan, dan statusnya. */
  tundaMenit: number | null
  statusTunda: 'ONLINE' | 'TERLAMBAT' | 'OFFLINE' | null
  alasanUtama: string
  jam: JamRingkas[]
}

const PERINGKAT: Record<StatusBerkas, number> = { LENGKAP: 5, SEBAGIAN: 4, BELUM: 3, ADA: 3, KOSONG: 1 }

const persen = (a: number, b: number) => b > 0 ? Math.round(a / b * 1000) / 10 : null

/** Persentil 90 dari angka positif (acuan cakupan normal satu hari). */
export function persentil90(nilai: number[]) {
  const n = nilai.filter(v => v > 0).sort((a, b) => a - b)
  if (!n.length) return null
  return n[Math.min(n.length - 1, Math.floor(n.length * 0.9))]
}

export function nilaiBerkas(seri: SeriMentah, b: BerkasMentah, acuan: number | null): BerkasDinilai {
  const hasil = (status: StatusBerkas, alasan: string, cakupan: number | null = null) => ({ ...b, status, alasan, cakupan })
  if (seri.tingkat === 'KETERSEDIAAN') return hasil('ADA', 'isi tidak diperiksa (hanya keberadaan berkas)')
  if (b.dicek && b.galat) return hasil('KOSONG', b.galat)
  if (b.ukuran === 0) return hasil('KOSONG', 'berkas 0 byte')
  if (!b.dicek) return hasil('BELUM', b.antre ? 'antre diperiksa' : 'tidak disampel')
  const titik = b.titik ?? 0
  if (titik <= 0) return hasil('KOSONG', b.total ? `0 dari ${b.total.toLocaleString('id-ID')} titik valid` : '0 titik/vektor valid', 0)
  const cakupan = acuan ? Math.round(titik / acuan * 1000) / 10 : null
  if (cakupan !== null && cakupan < AMBANG_RADAR.kosongPersen) return hasil('KOSONG', `cakupan ${cakupan}% dari normal`, cakupan)
  const kosongKomponen = Object.entries(b.komponen || {}).filter(([, n]) => !n).map(([k]) => k)
  if (kosongKomponen.length) return hasil('SEBAGIAN', `${kosongKomponen.join(', ')} kosong`, cakupan)
  if (cakupan !== null && cakupan < AMBANG_RADAR.lengkapPersen) return hasil('SEBAGIAN', `cakupan ${cakupan}% dari normal`, cakupan)
  if (seri.minUkuran && b.ukuran < seri.minUkuran) {
    return hasil('SEBAGIAN', `ukuran ${(b.ukuran / 1024).toLocaleString('id-ID', { maximumFractionDigits: 1 })} KB < ${Math.round(seri.minUkuran / 1024)} KB`, cakupan)
  }
  return hasil('LENGKAP', '', cakupan)
}

const menitDari = (waktu: string) => {
  const [h, m] = waktu.split(':').map(Number)
  return (h || 0) * 60 + (m || 0)
}

export function nilaiSeri(seri: SeriMentah, acuan: number | null): BerkasDinilai[] {
  const dinilai = seri.berkas.map(b => nilaiBerkas(seri, b, acuan))
  if (!seri.sampel) return dinilai
  // Seri bersampel: berkas yang tidak disampel mengikuti hasil sampel pada jam yang sama.
  const perJam = new Map<number, BerkasDinilai>()
  for (const b of dinilai) {
    const jam = Math.floor(menitDari(b.waktu) / 60)
    if (b.status !== 'BELUM' && !perJam.has(jam)) perJam.set(jam, b)
  }
  return dinilai.map((b) => {
    if (b.status !== 'BELUM' || b.antre) return b
    const contoh = perJam.get(Math.floor(menitDari(b.waktu) / 60))
    return contoh ? { ...b, status: contoh.status, alasan: `mengikuti sampel ${contoh.waktu.slice(0, 5)}${contoh.alasan ? `: ${contoh.alasan}` : ''}` } : b
  })
}

/**
 * Ringkasan satu seri untuk satu hari. `batasMenit` = menit UTC hari itu yang
 * sudah semestinya terisi (hari ini: waktu pemeriksaan dikurangi tunda; hari
 * lampau: 1440).
 */
export function ringkasSeri(seri: SeriMentah, acuan: number | null, batasMenit: number, menitPeriksa: number | null = null): SeriRingkas {
  const berkas = nilaiSeri(seri, acuan)
  const slotMenit = Math.max(1, seri.slotMenit)
  const slot = new Map<number, BerkasDinilai[]>()
  for (const b of berkas) {
    const k = Math.floor(menitDari(b.waktu) / slotMenit)
    slot.set(k, [...(slot.get(k) || []), b])
  }
  const statusSlot = (k: number): StatusSlot => {
    const isi = slot.get(k)
    if (!isi?.length) {
      if (k * slotMenit >= batasMenit) return 'MENDATANG'
      return seri.ok ? 'TIDAK_ADA' : 'TIDAK_TERBACA'
    }
    return isi.reduce((a, b) => PERINGKAT[b.status] > PERINGKAT[a.status] ? b : a).status
  }
  const totalSlot = Math.round(1440 / slotMenit)
  const semua = Array.from({ length: totalSlot }, (_, k) => statusSlot(k))
  const jatuhTempo = semua.map((_, k) => k * slotMenit < batasMenit)
  const efektifSt = (s: StatusSlot) => s === 'LENGKAP' || s === 'SEBAGIAN' || (seri.tingkat === 'KETERSEDIAAN' && s === 'ADA')
  const adaSt = (s: StatusSlot) => !['TIDAK_ADA', 'MENDATANG', 'TIDAK_TERBACA'].includes(s)
  // Slot yang belum jatuh tempo tetapi sudah berisi tetap dihitung (berkas datang lebih cepat).
  const dihitung = semua.map((s, k) => jatuhTempo[k] || adaSt(s))
  const slotHarapan = dihitung.filter(Boolean).length
  const slotBerkas = semua.filter((s, k) => dihitung[k] && adaSt(s)).length
  const slotEfektif = semua.filter((s, k) => dihitung[k] && efektifSt(s)).length
  const slotKosong = semua.filter((s, k) => dihitung[k] && s === 'KOSONG').length

  const perJamSlot = Math.max(1, Math.round(60 / slotMenit))
  const jam: JamRingkas[] = Array.from({ length: 24 }, (_, j) => {
    const idx = Array.from({ length: perJamSlot }, (_, i) => Math.floor(j * 60 / slotMenit) + i).filter(k => k < totalSlot)
    const st = idx.map(k => semua[k]!)
    const isiJam = berkas.filter(b => Math.floor(menitDari(b.waktu) / 60) === j)
    const titik = isiJam.map(b => b.titik).filter((v): v is number => typeof v === 'number')
    const ada = st.filter(adaSt).length
    const efektif = st.filter(efektifSt).length
    const kosong = st.filter(s => s === 'KOSONG').length
    let status: StatusSlot
    if (!ada) status = st.every(s => s === 'MENDATANG') ? 'MENDATANG' : (seri.ok ? 'TIDAK_ADA' : 'TIDAK_TERBACA')
    else if (seri.tingkat === 'KETERSEDIAAN') status = 'ADA'
    else if (!efektif) status = kosong ? 'KOSONG' : 'BELUM'
    else if (efektif < ada || st.some(s => s === 'SEBAGIAN')) status = 'SEBAGIAN'
    else status = 'LENGKAP'
    return { jam: j, status, harapan: idx.length, ada, efektif, kosong, berkas: isiJam.length, titikMaks: titik.length ? Math.max(...titik) : null }
  })

  const persenBerkas = persen(slotBerkas, slotHarapan)
  const persenEfektif = persen(slotEfektif, slotHarapan)
  let status: SeriRingkas['status']
  if (!seri.ok && !berkas.length) status = 'TIDAK TERBACA'
  else if (!slotHarapan) status = 'BELUM WAKTUNYA'
  else {
    const p = persenEfektif ?? 0
    status = p >= AMBANG_RADAR.okPersen ? 'OK' : p >= AMBANG_RADAR.warningPersen ? 'WARNING' : 'NOT OK'
  }
  const bermasalah = berkas.filter(b => b.status === 'KOSONG' || b.status === 'SEBAGIAN')
  const hitungAlasan = new Map<string, number>()
  for (const b of bermasalah) {
    const kunci = b.alasan.replace(/^mengikuti sampel \d\d:\d\d: /, '').replace(/\d[\d.,]*%/, 'x%').replace(/^0 dari .*titik valid$/, '0 titik valid')
    hitungAlasan.set(kunci, (hitungAlasan.get(kunci) || 0) + 1)
  }
  const alasanUtama = [...hitungAlasan.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || ''
  const berisi = berkas.filter(b => b.status === 'LENGKAP' || b.status === 'SEBAGIAN' || b.status === 'ADA')
  const terakhir = berkas.at(-1)?.waktu
  let tundaMenit: number | null = null
  let statusTunda: SeriRingkas['statusTunda'] = null
  if (menitPeriksa !== null && seri.tunda && (seri.ok || berkas.length)) {
    tundaMenit = Math.max(0, Math.round(menitPeriksa - (terakhir ? menitDari(terakhir) : 0)))
    statusTunda = !terakhir || tundaMenit > seri.tunda.kritis ? 'OFFLINE' : tundaMenit > seri.tunda.normal ? 'TERLAMBAT' : 'ONLINE'
  }
  return {
    id: seri.id, jaringan: seri.jaringan, radar: seri.radar, lokasi: seri.lokasi, produk: seri.produk,
    kelompok: seri.kelompok || '', tingkat: seri.tingkat, sampel: seri.sampel, ok: seri.ok, pesan: seri.pesan, acuan,
    slotHarapan, slotBerkas, slotEfektif, slotKosong, persenBerkas, persenEfektif, status,
    jumlahBerkas: berkas.reduce((n, b) => n + (b.jumlah ?? 1), 0),
    berkasKosong: berkas.filter(b => b.status === 'KOSONG').length,
    berkasSebagian: berkas.filter(b => b.status === 'SEBAGIAN').length,
    belumDicek: berkas.filter(b => b.status === 'BELUM').length,
    terakhirBerkas: berkas.at(-1)?.waktu ?? null,
    terakhirBerisi: berisi.at(-1)?.waktu ?? null,
    tundaMenit,
    statusTunda,
    alasanUtama: alasanUtama.replace('x%', 'rendah'),
    jam
  }
}

/** Menit sejak awal hari `tanggal` saat pemeriksaan `dibuat`; null bila pemeriksaan bukan pada hari itu. */
export function menitPeriksaHari(tanggal: string, dibuat: string) {
  if (dibuat.slice(0, 10) !== tanggal) return null
  return (Date.parse(dibuat) - Date.parse(`${tanggal}T00:00:00Z`)) / 60000
}

/** Menit UTC hari `tanggal` yang sudah jatuh tempo pada saat pemeriksaan `dibuat`. */
export function batasMenitHari(tanggal: string, dibuat: string) {
  const awal = Date.parse(`${tanggal}T00:00:00Z`)
  const menit = (Date.parse(dibuat) - awal) / 60000 - AMBANG_RADAR.tundaMenit
  return Math.max(0, Math.min(1440, Math.floor(menit)))
}

export const LABEL_STATUS_SLOT: Record<StatusSlot, string> = {
  LENGKAP: 'Lengkap',
  SEBAGIAN: 'Sebagian',
  KOSONG: 'Berkas kosong',
  BELUM: 'Antre diperiksa',
  ADA: 'Berkas ada (isi tidak dicek)',
  TIDAK_ADA: 'Tidak ada berkas',
  TIDAK_TERBACA: 'Server tidak terbaca',
  MENDATANG: 'Belum waktunya'
}
