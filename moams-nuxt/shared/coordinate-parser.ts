/**
 * Pengurai koordinat lokasi kejadian.
 *
 * Laporan kecelakaan kapal datang dalam bentuk yang beragam dan sering ditempel
 * apa adanya, misalnya:
 *   4°59'12,96"S 121°21'9.24"E        derajat-menit-detik dengan koma desimal
 *   8°48.755' S -115° 24.442'E         derajat-menit desimal, tanda minus keliru
 *   05°38.031 S 112°09.011 E           tanpa tanda menit
 *   -4.98693, 121.35257                derajat desimal
 *   4°59'12.96" LS 121°21'9.24" BT     penulisan Indonesia
 *
 * Semua bentuk tersebut diterima. Kejanggalan seperti tanda minus yang
 * bertentangan dengan huruf arah dilaporkan sebagai peringatan, tidak ditebak
 * diam-diam, karena salah titik pada kasus kecelakaan berakibat fatal.
 */

export interface ParsedCoordinate {
  latitude: number
  longitude: number
  warnings: string[]
}

export class CoordinateParseError extends Error {}

type Axis = 'lat' | 'lon'

interface Hemisphere {
  axis: Axis
  sign: 1 | -1
  label: string
}

const HEMISPHERES: Record<string, Hemisphere> = {
  N: { axis: 'lat', sign: 1, label: 'Utara' },
  U: { axis: 'lat', sign: 1, label: 'Utara' },
  LU: { axis: 'lat', sign: 1, label: 'Utara' },
  S: { axis: 'lat', sign: -1, label: 'Selatan' },
  LS: { axis: 'lat', sign: -1, label: 'Selatan' },
  E: { axis: 'lon', sign: 1, label: 'Timur' },
  T: { axis: 'lon', sign: 1, label: 'Timur' },
  BT: { axis: 'lon', sign: 1, label: 'Timur' },
  W: { axis: 'lon', sign: -1, label: 'Barat' },
  B: { axis: 'lon', sign: -1, label: 'Barat' },
  BB: { axis: 'lon', sign: -1, label: 'Barat' }
}

const AXIS_LABEL: Record<Axis, string> = { lat: 'lintang', lon: 'bujur' }

interface Part {
  value: number
  // 0 = derajat, 1 = menit, 2 = detik
  slot: number
}

interface RawCoordinate {
  sign?: 1 | -1
  hemisphere?: string
  parts: Part[]
}

// Pasangan derajat desimal diperiksa sebelum koma desimal diubah menjadi titik,
// supaya "-4.98693,121.35257" tidak terbaca sebagai satu angka.
const DECIMAL_PAIR = /^\s*([+-]?\d+(?:\.\d+)?)\s*(?:[,;]\s*|\s+)([+-]?\d+(?:\.\d+)?)\s*$/

// Huruf arah hanya dikenali bila berdiri sendiri, agar label seperti
// "Target Coordinate:" yang ikut tertempel tidak terbaca sebagai arah.
const TOKEN = /(?<![A-Z])(LS|LU|BT|BB|[NSEWUTB])(?![A-Z])|([+-])(?=\s*\d)|(\d+(?:\.\d+)?)\s*(°|DEG(?![A-Z])|'|")?|([,;|/])/g

function normalize(input: string) {
  return input
    .replace(/[″”“]/g, '"')
    .replace(/[′’‘`´]/g, "'")
    .replace(/''/g, '"')
    .replace(/[º˚∘]/g, '°')
    .replace(/[−–—]/g, '-')
    .toUpperCase()
}

function tokenize(text: string): RawCoordinate[] {
  const coordinates: RawCoordinate[] = []
  let current: RawCoordinate = { parts: [] }
  const flush = () => {
    if (current.parts.length) coordinates.push(current)
    current = { parts: [] }
  }

  for (const match of text.matchAll(TOKEN)) {
    const [, hemisphere, sign, number, unit, separator] = match
    if (hemisphere) {
      if (!current.parts.length) {
        // Huruf arah di depan angka, misalnya "S 4°59'".
        current.hemisphere = hemisphere
      } else if (!current.hemisphere) {
        // Huruf arah di belakang angka menutup nilai ini.
        current.hemisphere = hemisphere
        flush()
      } else {
        // Nilai ini sudah punya huruf arah di depan, jadi huruf baru milik nilai berikutnya.
        flush()
        current.hemisphere = hemisphere
      }
    } else if (sign) {
      if (current.parts.length) flush()
      current.sign = sign === '-' ? -1 : 1
    } else if (number !== undefined) {
      const value = Number(number)
      const unitSlot = unit === '°' || unit === 'DEG' ? 0 : unit === "'" ? 1 : unit === '"' ? 2 : undefined
      const last = current.parts[current.parts.length - 1]
      // Angka baru memulai nilai berikutnya bila satuannya mundur (derajat setelah
      // menit), bila sudah melewati detik, atau bila tanpa satuan tetapi terlalu
      // besar untuk menjadi menit/detik (mis. bujur 121 setelah lintang desimal).
      const startsNext = last && (
        (unitSlot !== undefined && unitSlot <= last.slot)
        || (unitSlot === undefined && (last.slot + 1 > 2 || value >= 60))
      )
      if (startsNext) flush()
      const previous = current.parts[current.parts.length - 1]
      current.parts.push({ value, slot: unitSlot ?? (previous ? previous.slot + 1 : 0) })
    } else if (separator) {
      flush()
    }
  }
  flush()
  return coordinates
}

function toDecimal(coordinate: RawCoordinate, axis: Axis, warnings: string[]) {
  const degrees = coordinate.parts.find(part => part.slot === 0)?.value
  const minutes = coordinate.parts.find(part => part.slot === 1)?.value ?? 0
  const seconds = coordinate.parts.find(part => part.slot === 2)?.value ?? 0
  if (degrees === undefined) {
    throw new CoordinateParseError(`Nilai derajat ${AXIS_LABEL[axis]} tidak ditemukan.`)
  }
  if (minutes >= 60) {
    throw new CoordinateParseError(`Menit ${AXIS_LABEL[axis]} (${minutes}) harus kurang dari 60.`)
  }
  if (seconds >= 60) {
    throw new CoordinateParseError(`Detik ${AXIS_LABEL[axis]} (${seconds}) harus kurang dari 60.`)
  }

  const magnitude = degrees + minutes / 60 + seconds / 3600
  const hemisphere = coordinate.hemisphere ? HEMISPHERES[coordinate.hemisphere] : undefined
  if (!hemisphere) return (coordinate.sign ?? 1) * magnitude
  if (coordinate.sign === -1 && hemisphere.sign === 1) {
    warnings.push(`Tanda minus pada ${AXIS_LABEL[axis]} diabaikan karena tertulis ${hemisphere.label} (${coordinate.hemisphere}).`)
  }
  return hemisphere.sign * magnitude
}

export function parseCoordinate(input: string): ParsedCoordinate {
  const text = normalize(String(input || '')).trim()
  if (!text) throw new CoordinateParseError('Koordinat belum diisi.')

  const warnings: string[] = []
  let latitude: number
  let longitude: number

  const pair = text.match(DECIMAL_PAIR)
  if (pair) {
    latitude = Number(pair[1])
    longitude = Number(pair[2])
  } else {
    const coordinates = tokenize(text.replace(/(\d),(\d)/g, '$1.$2'))
    if (coordinates.length < 2) {
      throw new CoordinateParseError('Koordinat belum lengkap. Masukkan lintang dan bujur, misalnya 4°59\'12.96"S 121°21\'9.24"E.')
    }
    if (coordinates.length > 2) {
      throw new CoordinateParseError('Terbaca lebih dari dua nilai. Pastikan kolom hanya berisi lintang dan bujur.')
    }

    const hemispheres = coordinates.map(item => item.hemisphere ? HEMISPHERES[item.hemisphere] : undefined)
    if (hemispheres[0] && hemispheres[1] && hemispheres[0].axis === hemispheres[1].axis) {
      const other = hemispheres[0].axis === 'lat' ? 'bujur (E/W atau BT/BB)' : 'lintang (N/S atau LU/LS)'
      throw new CoordinateParseError(`Kedua nilai bertanda ${AXIS_LABEL[hemispheres[0].axis]}. Salah satunya harus ${other}.`)
    }

    // Tanpa huruf arah, urutan baku adalah lintang lalu bujur.
    let latitudeIndex = 0
    if (hemispheres[0]) latitudeIndex = hemispheres[0].axis === 'lat' ? 0 : 1
    else if (hemispheres[1]) latitudeIndex = hemispheres[1].axis === 'lat' ? 1 : 0

    // Dua koordinat sudah dipastikan ada sebelum bagian ini.
    latitude = toDecimal(coordinates[latitudeIndex]!, 'lat', warnings)
    longitude = toDecimal(coordinates[1 - latitudeIndex]!, 'lon', warnings)
  }

  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
    throw new CoordinateParseError('Lintang harus berada di antara -90 dan 90 derajat.')
  }
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    throw new CoordinateParseError('Bujur harus berada di antara -180 dan 180 derajat.')
  }
  if (latitude < -15 || latitude > 10 || longitude < 90 || longitude > 145) {
    warnings.push('Titik berada di luar perkiraan wilayah perairan Indonesia. Periksa kembali koordinatnya.')
  }

  return { latitude, longitude, warnings }
}

/** Menampilkan derajat desimal sebagai derajat-menit-detik, misalnya 4°59'12.96" S. */
export function formatDms(value: number, axis: Axis) {
  const hemisphere = axis === 'lat' ? (value < 0 ? 'S' : 'N') : (value < 0 ? 'W' : 'E')
  const absolute = Math.abs(value)
  let degrees = Math.floor(absolute)
  const minutesFloat = (absolute - degrees) * 60
  let minutes = Math.floor(minutesFloat)
  let seconds = Math.round((minutesFloat - minutes) * 60 * 100) / 100
  if (seconds >= 60) {
    seconds = 0
    minutes += 1
  }
  if (minutes >= 60) {
    minutes = 0
    degrees += 1
  }
  return `${degrees}°${String(minutes).padStart(2, '0')}'${seconds.toFixed(2).padStart(5, '0')}" ${hemisphere}`
}
