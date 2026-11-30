import { distanceKm } from '~~/shared/geo'
import type { TrajectoryPoint } from './vaws-trajectory'

/**
 * Estimasi posisi kapal VAWS pada suatu waktu dari laporan-laporannya.
 *
 * Diuji dengan KM Legundi (laporan tiap 15 menit) sebagai kebenaran lapangan,
 * memprediksi posisi menit ke-15/30/45 hanya dari laporan tiap jam:
 *   interpolasi       median 1,7 km, p90 3,6 km
 *   laporan terdekat  median 3,5 km, p90 9,1 km
 *   dead reckoning    median 1,8 km, p90 9,8 km
 * Karena itu interpolasi dipakai bila ada laporan sebelum dan sesudah, dan
 * dead reckoning tidak dipakai.
 *
 * Mutu haluan cog10 diukur ulang 17 September 2026 pada 278 pasang laporan dari
 * 8 kapal selama 2 hari (hanya saat kapal benar-benar bergerak lebih dari 1 km):
 * selisih terhadap arah tempuh nyata median 3,4° tetapi p90 75,8°. Jadi haluan
 * umumnya tepat namun sesekali meleset jauh, misalnya saat kapal bermanuver atau
 * melaju pelan. Itu memperkuat keputusan menolak dead reckoning.
 */

// Celah laporan yang lebih panjang berarti kapal berhenti melapor, bukan berlayar lurus.
const INTERPOLATION_MAX_SPAN_MS = 3 * 3600 * 1000
// Lompatan posisi lebih cepat dari ini dianggap gangguan GPS.
const MAX_PLAUSIBLE_SPEED_KMH = 70
// sog10 tervalidasi dalam m/s (rasio terhadap kecepatan dari posisi = 1,00).
export const MS_TO_KNOTS = 1.943844

export type PositionBasis = 'LAPORAN' | 'INTERPOLASI' | 'LAPORAN_TERDEKAT'

export interface EstimatedPosition {
  lat: number
  lon: number
  basis: PositionBasis
  reportTime: string | null
  reportBefore: string | null
  reportAfter: string | null
  gapMinutes: number
  speedKnots: number | null
  courseDegrees: number | null
  weather: {
    windSpeed: number | null
    windDirection: number | null
    pressure: number | null
    airTemperature: number | null
    seaTemperature: number | null
    humidity: number | null
  } | null
}

function weatherOf(point: TrajectoryPoint) {
  return {
    windSpeed: point.windSpeed,
    windDirection: point.windDirection,
    pressure: point.pressure,
    airTemperature: point.airTemperature,
    seaTemperature: point.seaTemperature,
    humidity: point.humidity
  }
}

const toKnots = (sog: number | null) => sog === null ? null : Math.round(sog * MS_TO_KNOTS * 10) / 10

/** `points` adalah laporan satu kapal; urutan tidak harus sudah terurut. */
export function estimatePosition(points: TrajectoryPoint[], time: number): EstimatedPosition | null {
  let before: TrajectoryPoint | undefined
  let after: TrajectoryPoint | undefined
  let beforeTime = Number.NEGATIVE_INFINITY
  let afterTime = Number.POSITIVE_INFINITY
  for (const point of points) {
    const pointTime = Date.parse(point.messageDate)
    if (pointTime <= time && pointTime > beforeTime) {
      before = point
      beforeTime = pointTime
    }
    if (pointTime >= time && pointTime < afterTime) {
      after = point
      afterTime = pointTime
    }
  }
  if (!before && !after) return null

  if (before && after && beforeTime === afterTime) {
    return {
      lat: before.lat,
      lon: before.lon,
      basis: 'LAPORAN',
      reportTime: before.messageDate,
      reportBefore: null,
      reportAfter: null,
      gapMinutes: 0,
      speedKnots: toKnots(before.sog),
      courseDegrees: before.cog,
      weather: weatherOf(before)
    }
  }

  // Laporan yang paling dekat waktunya menjadi acuan kecepatan, haluan, dan cuaca.
  const closest = !before ? after! : !after ? before : (time - beforeTime <= afterTime - time ? before : after)

  if (before && after && afterTime - beforeTime <= INTERPOLATION_MAX_SPAN_MS) {
    const hours = (afterTime - beforeTime) / 3600000
    const speedKmh = distanceKm(before.lat, before.lon, after.lat, after.lon) / hours
    if (speedKmh <= MAX_PLAUSIBLE_SPEED_KMH) {
      const fraction = (time - beforeTime) / (afterTime - beforeTime)
      return {
        lat: before.lat + fraction * (after.lat - before.lat),
        lon: before.lon + fraction * (after.lon - before.lon),
        basis: 'INTERPOLASI',
        reportTime: null,
        reportBefore: before.messageDate,
        reportAfter: after.messageDate,
        gapMinutes: Math.round(Math.min(time - beforeTime, afterTime - time) / 60000),
        speedKnots: Math.round(speedKmh / 1.852 * 10) / 10,
        courseDegrees: closest.cog,
        weather: weatherOf(closest)
      }
    }
  }

  return {
    lat: closest.lat,
    lon: closest.lon,
    basis: 'LAPORAN_TERDEKAT',
    reportTime: closest.messageDate,
    reportBefore: null,
    reportAfter: null,
    gapMinutes: Math.round((Date.parse(closest.messageDate) - time) / 60000),
    speedKnots: toKnots(closest.sog),
    courseDegrees: closest.cog,
    weather: weatherOf(closest)
  }
}
