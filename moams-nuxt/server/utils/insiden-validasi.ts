import type { KodeSumber, KodeVariabel, UnitAngin } from '../../shared/insiden'
import { BATAS, JENIS_KEJADIAN, SUMBER, VARIABEL, normalisasiSumber, waktuLokalKeUtc, zonaWaktu } from '../../shared/insiden'
import { CoordinateParseError, parseCoordinate } from '../../shared/coordinate-parser'

function teks(nilai: unknown, maks: number) {
  return String(nilai ?? '').trim().slice(0, maks)
}

function gagal(pesan: string): never {
  throw createError({ statusCode: 400, statusMessage: pesan })
}

/**
 * Memvalidasi isian kasus dan mengembalikan bentuk yang siap disimpan.
 * Waktu kejadian ditafsirkan pada zona pilihan pengguna lalu dikonversi ke
 * UTC; input mentah tetap disimpan untuk ditampilkan ulang.
 */
export function validasiKasus(body: Record<string, any>) {
  const judul = teks(body.judul, 160)
  if (!judul) gagal('Judul kejadian wajib diisi.')
  const jenis = teks(body.jenis, 60)
  if (!JENIS_KEJADIAN.includes(jenis)) gagal('Jenis kejadian tidak dikenal.')

  const zonaInput = String(body.waktuInput?.zona || '')
  if (!zonaWaktu(zonaInput)) gagal('Zona waktu kejadian tidak valid.')
  const tanggal = String(body.waktuInput?.tanggal || '')
  const jam = String(body.waktuInput?.jam || '')
  const waktuUtc = waktuLokalKeUtc(tanggal, jam, zonaInput)
  if (!waktuUtc) gagal('Tanggal atau jam kejadian tidak valid.')
  if (Date.parse(waktuUtc) > Date.now() + 3600_000) gagal('Waktu kejadian berada di masa depan.')

  const koordinatInput = teks(body.koordinat, 200)
  let latitude: number
  let longitude: number
  try {
    const hasil = parseCoordinate(koordinatInput)
    latitude = hasil.latitude
    longitude = hasil.longitude
  } catch (error) {
    gagal(error instanceof CoordinateParseError ? error.message : 'Koordinat kejadian tidak dapat dibaca.')
  }

  const sebelum = Number(body.jendelaSebelumJam)
  const sesudah = Number(body.jendelaSesudahJam)
  if (!Number.isFinite(sebelum) || !Number.isFinite(sesudah) || sebelum < 0 || sesudah < 0 || sebelum + sesudah <= 0
    || sebelum > BATAS.jendelaMaksJam || sesudah > BATAS.jendelaMaksJam) {
    gagal(`Jendela analisis harus 0–${BATAS.jendelaMaksJam} jam sebelum dan sesudah kejadian.`)
  }
  const radiusKm = Number(body.radiusKm)
  if (!Number.isFinite(radiusKm) || radiusKm <= 0 || radiusKm > BATAS.radiusMaksKm) {
    gagal(`Radius harus antara 1 dan ${BATAS.radiusMaksKm} km.`)
  }

  // Satu zona waktu untuk input dan laporan, agar waktu di laporan selalu sama dengan waktu kejadian.
  const zonaTampilan = zonaInput
  const unitAngin = String(body.unitAngin) as UnitAngin
  if (unitAngin !== 'ms' && unitAngin !== 'knot') gagal('Unit angin harus m/s atau knot.')

  const kodeSumber = new Set(SUMBER.map(s => s.kode))
  // Kasus lama yang memilih AWS Maritim dipetakan ke MAWS (keduanya kini satu sumber).
  const sumber = normalisasiSumber(Array.isArray(body.sumber) ? body.sumber : []).filter(s => kodeSumber.has(s))
  if (!sumber.length) gagal('Pilih minimal satu sumber data.')
  const nonaktif = sumber.filter(kode => !SUMBER.find(s => s.kode === kode)?.aktif)
  if (nonaktif.length) gagal(`Sumber belum dapat dipakai: ${nonaktif.join(', ')}.`)

  const kodeVariabel = new Set(VARIABEL.map(v => v.kode))
  const variabel = [...new Set<KodeVariabel>(Array.isArray(body.variabel) ? body.variabel : [])].filter(v => kodeVariabel.has(v))
  if (!variabel.length) gagal('Pilih minimal satu variabel.')

  return {
    judul,
    jenis,
    namaKapal: teks(body.namaKapal, 120),
    referensi: teks(body.referensi, 80),
    deskripsiLokasi: teks(body.deskripsiLokasi, 200),
    catatan: teks(body.catatan, 2000),
    waktuInput: { tanggal, jam, zona: zonaInput },
    waktuUtc,
    latitude: Math.round(latitude! * 1e6) / 1e6,
    longitude: Math.round(longitude! * 1e6) / 1e6,
    koordinatInput,
    jendelaSebelumJam: sebelum,
    jendelaSesudahJam: sesudah,
    radiusKm,
    zonaTampilan,
    unitAngin,
    sumber,
    variabel
  }
}
