import { BACKDATE_MAX_DAYS } from '~~/shared/monitoring-window'
import { VAWS_VESSEL_MAP } from '~~/shared/vaws-vessels'
import { vesselName, vesselNumber } from '~~/shared/vaws-vessels-lookup'
import { vawsAssetFinder } from '../../utils/vaws-assets'
import { requireUser } from '../../utils/auth'
import { assertEsConfigured } from '../../utils/es-performance'
import { readData } from '../../utils/store'
import { queryTrajectoryPoints, readTrajectorySyncState, trajectoryRetentionDays } from '../../utils/vaws-trajectory'

/**
 * Performance VAWS mengikuti definisi monitoring BMKG yang sudah dipakai:
 * - Status per jam: NORMAL bila pada jam tersebut ada minimal 1 data, ALERT bila tidak.
 * - Performance 24 jam: jumlah jam yang memiliki data dibagi 24, dihitung dari
 *   24 jam yang SUDAH selesai (jam yang sedang berjalan tidak ikut).
 * Jam dihitung dalam WIB. Jumlah laporan per jam tidak berpengaruh, sehingga
 * kapal yang melapor tiap 15 menit dinilai dengan skala yang sama.
 */

const HOUR_MS = 3600 * 1000
const WIB_OFFSET_MS = 7 * HOUR_MS

/** Awal jam WIB (sebagai waktu UTC) yang memuat `time`. */
function wibHourStart(time: number) {
  return Math.floor((time + WIB_OFFSET_MS) / HOUR_MS) * HOUR_MS - WIB_OFFSET_MS
}

export default defineEventHandler(async (event) => {
  await requireUser(event)
  // Data tersimpan hanya terisi bila sinkronisasi Elasticsearch berjalan.
  assertEsConfigured()
  const query = getQuery(event)
  const now = Date.now()
  const currentHour = wibHourStart(now)
  /** Jam terakhir yang sudah selesai; dipakai untuk menilai status kapal. */
  const statusHour = currentHour - HOUR_MS

  const todayWib = new Date(now + WIB_OFFSET_MS).toISOString().slice(0, 10)
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(query.date || '')) ? String(query.date) : todayWib
  const dayStart = Date.parse(`${date}T00:00:00.000Z`) - WIB_OFFSET_MS
  const dayEnd = dayStart + 24 * HOUR_MS

  // Masa simpan penyimpanan tidak boleh melampaui batas backdate monitoring,
  // supaya angka yang dijanjikan antarmuka dan yang benar-benar ada tetap sama.
  const backdateDays = Math.min(trajectoryRetentionDays(), BACKDATE_MAX_DAYS)
  const retentionStart = now - backdateDays * 86400 * 1000
  if (dayEnd <= retentionStart) {
    throw createError({ statusCode: 400, statusMessage: `Data performance hanya tersedia ${backdateDays} hari terakhir` })
  }
  if (dayStart > now) {
    throw createError({ statusCode: 400, statusMessage: 'Tanggal performance tidak boleh di masa depan' })
  }

  // Satu pembacaan mencakup hari terpilih dan 24 jam terakhir untuk status realtime.
  const readFrom = Math.min(dayStart, currentHour - 24 * HOUR_MS)
  const readTo = Math.max(Math.min(dayEnd, now), now)
  const points = await queryTrajectoryPoints(new Date(readFrom), new Date(readTo))

  const hoursByImei = new Map<string, Map<number, number>>()
  const latestByImei = new Map<string, (typeof points)[number]>()
  for (const point of points) {
    const time = Date.parse(point.messageDate)
    const hour = wibHourStart(time)
    let hours = hoursByImei.get(point.imei)
    if (!hours) hoursByImei.set(point.imei, hours = new Map())
    hours.set(hour, (hours.get(hour) || 0) + 1)
    const latest = latestByImei.get(point.imei)
    if (!latest || point.messageDate > latest.messageDate) latestByImei.set(point.imei, point)
  }

  const isToday = date === todayWib
  // Jam yang dinilai pada hari terpilih: seluruh 24 jam untuk hari lampau,
  // hanya jam yang sudah selesai untuk hari ini.
  const completedHoursInDay = isToday ? Math.max(0, Math.round((currentHour - dayStart) / HOUR_MS)) : 24

  const data = await readData()
  const findAsset = vawsAssetFinder(data.assets)

  const vessels = Object.keys(VAWS_VESSEL_MAP).map((imei) => {
    const hours = hoursByImei.get(imei) || new Map<number, number>()
    const latest = latestByImei.get(imei)

    const hourly = Array.from({ length: 24 }, (_, index) => {
      const start = dayStart + index * HOUR_MS
      const state = start > currentHour ? 'FUTURE' : start === currentHour ? 'RUNNING' : 'DONE'
      return { hour: new Date(start).toISOString(), count: hours.get(start) || 0, state }
    })
    const dayHoursWithData = hourly.filter(item => item.state === 'DONE' && item.count > 0).length

    let rollingHours = 0
    for (let index = 1; index <= 24; index += 1) {
      if ((hours.get(currentHour - index * HOUR_MS) || 0) > 0) rollingHours += 1
    }

    const { asset, assetCode } = findAsset(imei, latest?.bmkgId)
    return {
      imei,
      vessel: vesselName(imei),
      vesselNumber: vesselNumber(imei),
      assetId: asset?.id || null,
      assetCode,
      // Status dinilai dari jam terakhir yang SUDAH SELESAI, bukan jam berjalan.
      // Seluruh kapal melapor tepat di menit ke-0 dan laporannya baru sampai ke
      // sumber belasan menit kemudian, sehingga menilai jam berjalan membuat
      // semua kapal tampak ALERT pada awal tiap jam meski sebenarnya sehat.
      currentStatus: (hours.get(statusHour) || 0) > 0 ? 'NORMAL' : 'ALERT',
      statusHourCount: hours.get(statusHour) || 0,
      currentHourCount: hours.get(currentHour) || 0,
      performance24: { hours: rollingHours, percent: Math.round(rollingHours / 24 * 1000) / 10 },
      day: {
        hoursWithData: dayHoursWithData,
        expectedHours: completedHoursInDay,
        percent: completedHoursInDay ? Math.round(dayHoursWithData / completedHoursInDay * 1000) / 10 : null
      },
      lastReport: latest?.messageDate || null,
      // Cuaca ikut dikirim supaya peta armada dapat menampilkan parameter yang
      // sama dengan dasbor monitoring: angin, arah, suhu udara, suhu laut,
      // kelembapan, dan tekanan.
      lastPosition: latest
        ? {
            lat: latest.lat,
            lon: latest.lon,
            sog: latest.sog,
            cog: latest.cog,
            windSpeed: latest.windSpeed,
            windDirection: latest.windDirection,
            airTemperature: latest.airTemperature,
            seaTemperature: latest.seaTemperature,
            humidity: latest.humidity,
            pressure: latest.pressure
          }
        : null,
      hourly
    }
  })

  const average = (values: number[]) => values.length
    ? Math.round(values.reduce((total, value) => total + value, 0) / values.length * 10) / 10
    : 0

  return {
    date,
    isToday,
    evaluatedHour: new Date(currentHour).toISOString(),
    statusHour: new Date(statusHour).toISOString(),
    completedHoursInDay,
    retentionDays: trajectoryRetentionDays(),
    lastSync: (await readTrajectorySyncState()).lastSuccessAt,
    summary: {
      total: vessels.length,
      normal: vessels.filter(item => item.currentStatus === 'NORMAL').length,
      alert: vessels.filter(item => item.currentStatus === 'ALERT').length,
      averagePerformance24: average(vessels.map(item => item.performance24.percent)),
      averageDayPerformance: average(vessels.map(item => item.day.percent).filter((value): value is number => value !== null))
    },
    vessels
  }
})
