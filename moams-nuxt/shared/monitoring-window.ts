/**
 * Batas masa simpan data monitoring MAWS, VAWS, dan X-Band.
 *
 * MOAMS hanya menyimpan 30 hari terakhir: data yang lebih tua dari itu dihapus
 * oleh sinkronisasi trajectory VAWS dan laporan X-Band, lalu digantikan data terbaru. Karena itu seluruh
 * penelusuran mundur (backdate) di halaman Performance dibatasi pada rentang
 * yang sama, supaya pengguna tidak diberi tanggal yang datanya sudah tidak ada.
 *
 * Satu-satunya pengecualian adalah halaman Aloptama Terdekat: kecelakaan kapal kerap
 * dilaporkan terlambat, sehingga untuk kejadian yang lebih tua dari 30 hari
 * pencarian tetap dilayani langsung dari Elasticsearch dan hasilnya diberi
 * keterangan bahwa sumbernya bukan penyimpanan MOAMS.
 */

export const BACKDATE_MAX_DAYS = 30

export const DAY_MS = 86400 * 1000

/** Selisih WIB terhadap UTC, dipakai agar batas tanggal mengikuti hari kalender WIB. */
export const WIB_OFFSET_MS = 7 * 3600 * 1000

export const BACKDATE_MESSAGE = `Data monitoring hanya tersedia ${BACKDATE_MAX_DAYS} hari terakhir`

/** Batas waktu paling awal yang boleh diminta (dalam milidetik epoch). */
export function backdateStart(now: number = Date.now()) {
  return now - BACKDATE_MAX_DAYS * DAY_MS
}

/** `true` bila waktu tersebut masih berada dalam masa simpan. */
export function isWithinBackdate(time: number, now: number = Date.now()) {
  return Number.isFinite(time) && time >= backdateStart(now)
}

/** Waktu yang dinaikkan ke batas masa simpan bila terlalu tua. */
export function clampToBackdate(time: number, now: number = Date.now()) {
  return Math.max(time, backdateStart(now))
}

/**
 * Tanggal terawal (YYYY-MM-DD, kalender WIB) yang boleh dipilih pada input
 * tanggal. Dipakai sebagai atribut `min` supaya batasnya terlihat di antarmuka,
 * bukan hanya ditolak oleh API.
 */
export function earliestBackdateDate(now: number = Date.now()) {
  return new Date(now + WIB_OFFSET_MS - (BACKDATE_MAX_DAYS - 1) * DAY_MS).toISOString().slice(0, 10)
}

/** Tanggal hari ini pada kalender WIB, dipakai sebagai atribut `max`. */
export function todayWibDate(now: number = Date.now()) {
  return new Date(now + WIB_OFFSET_MS).toISOString().slice(0, 10)
}
