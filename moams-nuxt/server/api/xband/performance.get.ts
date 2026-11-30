import { backdateStart, BACKDATE_MAX_DAYS, DAY_MS } from '../../../shared/monitoring-window'
import { XBAND_SITES, XBAND_SLA_TARGET_PERCENT, XBAND_SYSTEM, xbandSiteLabel } from '../../../shared/xband-sites'
import { requireUser } from '../../utils/auth'
import { matchingMonitoringAssets } from '../../utils/monitoring'
import { reportWindow } from '../../utils/report-window'
import { readData } from '../../utils/store'
import { oldestXbandHour, queryXbandReports, readXbandState, xbandBackend, type XbandReport } from '../../utils/xband-store'

const WIB_MS = 7 * 3600 * 1000

/**
 * Performa X-Band untuk halaman Monitoring X-Band.
 * - Tanpa `date`: 24 jam terakhir yang laporannya semestinya sudah terbit.
 * - Dengan `date` (YYYY-MM-DD, kalender WIB): satu hari penuh, paling jauh
 *   30 hari ke belakang.
 * Jam yang laporannya tidak tersimpan tidak dihitung sebagai data hilang:
 * kosongnya laporan bukan bukti radar mati, jadi dipisahkan dari slot kosong.
 */
export default defineEventHandler(async (event) => {
  await requireUser(event)
  const query = getQuery(event)
  const now = Date.now()
  const state = await readXbandState()

  const { date, rangeStart, rangeEnd, buckets, latestReport } = reportWindow(state, query.date, now)

  const [hourRecords, dayRecords, oldestHour, data] = await Promise.all([
    queryXbandReports('hour', new Date(rangeStart), new Date(rangeEnd)),
    queryXbandReports('day', new Date(backdateStart(now) - DAY_MS), new Date(now)),
    oldestXbandHour(),
    readData()
  ])

  const lastHour = buckets.at(-1)
  const knownOrder = Object.keys(XBAND_SITES)
  const siteNames = [...new Set([...knownOrder, ...hourRecords.map(r => r.site), ...dayRecords.map(r => r.site)])]
    .sort((a, b) => {
      const ia = knownOrder.indexOf(a)
      const ib = knownOrder.indexOf(b)
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b)
    })

  const sites = siteNames.map((site) => {
    const records = new Map(hourRecords.filter(r => r.site === site).map(r => [Date.parse(r.start), r]))
    const hours = buckets.map((start) => {
      const record = records.get(start)
      return {
        start: new Date(start).toISOString(),
        reported: Boolean(record),
        status: record?.status || null,
        receivedSlot: record?.receivedSlot ?? null,
        expectedSlot: record?.expectedSlot ?? null,
        totalFile: record?.totalFile ?? null,
        firstTime: record?.firstTime || null,
        lastTime: record?.lastTime || null,
        missingInterval: record?.missingInterval || []
      }
    })
    const reported = [...records.values()]
    const received = reported.reduce((sum, r) => sum + r.receivedSlot, 0)
    const expected = reported.reduce((sum, r) => sum + r.expectedSlot, 0)
    const availabilityPercent = expected > 0 ? Math.round((received / expected) * 10000) / 100 : null
    const lastBucket = lastHour !== undefined ? records.get(lastHour) : undefined
    const lastDataAt = reported.map(r => r.lastDataAt).filter(Boolean).sort().pop() || null

    const asset = matchingMonitoringAssets({ stationName: site, system: XBAND_SYSTEM } as any, data.assets)[0]
    const assetHasCoordinate = asset && Number.isFinite(Number(asset.latitude)) && Number.isFinite(Number(asset.longitude))
    const fallback = XBAND_SITES[site]

    return {
      site,
      label: xbandSiteLabel(site),
      // Status mengikuti laporan jam terakhir dalam rentang. Bila jam itu belum
      // dilaporkan, status tidak ditebak dari jam sebelumnya.
      status: lastBucket?.status || 'BELUM ADA LAPORAN',
      statusHour: lastHour !== undefined ? new Date(lastHour).toISOString() : null,
      filesLastHour: lastBucket?.totalFile ?? null,
      slotsLastHour: lastBucket ? `${lastBucket.receivedSlot}/${lastBucket.expectedSlot}` : null,
      availabilityPercent,
      slaStatus: availabilityPercent === null ? null : availabilityPercent >= XBAND_SLA_TARGET_PERCENT ? 'MEMENUHI SLA' : 'DI BAWAH SLA',
      receivedSlot: received,
      expectedSlot: expected,
      totalFile: reported.reduce((sum, r) => sum + r.totalFile, 0),
      hoursReported: reported.length,
      hoursInRange: buckets.length,
      lastDataAt,
      ageMinutes: lastDataAt ? Math.max(0, Math.round((now - Date.parse(lastDataAt)) / 60000)) : null,
      lat: assetHasCoordinate ? Number(asset.latitude) : fallback?.lat ?? null,
      lon: assetHasCoordinate ? Number(asset.longitude) : fallback?.lon ?? null,
      // 'manual': dipilih di tab Monitoring formulir aset. 'nama': belum dipilih,
      // tetapi dicocokkan otomatis dari kategori Radar Maritim dan nama aset.
      asset: asset
        ? {
            id: asset.id,
            code: asset.code,
            name: asset.name,
            linkMethod: String(asset.monitoringStationName || '').trim().toUpperCase() === site ? 'manual' : 'nama'
          }
        : null,
      hours,
      missing: reported.flatMap(r => r.missingInterval.map(interval => ({ hour: r.start, interval })))
    }
  })

  const byDate = new Map<string, Record<string, Pick<XbandReport, 'status' | 'availabilityPercent' | 'totalFile' | 'receivedSlot' | 'expectedSlot'>>>()
  for (const record of dayRecords) {
    const entry = byDate.get(record.reportDate) || {}
    entry[record.site] = {
      status: record.status,
      availabilityPercent: record.availabilityPercent,
      totalFile: record.totalFile,
      receivedSlot: record.receivedSlot,
      expectedSlot: record.expectedSlot
    }
    byDate.set(record.reportDate, entry)
  }

  const withAvailability = sites.filter(site => site.availabilityPercent !== null)

  return {
    mode: date ? 'tanggal' : '24jam',
    date: date || null,
    rangeStart: new Date(rangeStart).toISOString(),
    rangeEnd: new Date(rangeEnd).toISOString(),
    rangeStartWib: new Date(rangeStart + WIB_MS).toISOString().slice(0, 16).replace('T', ' '),
    slaTargetPercent: XBAND_SLA_TARGET_PERCENT,
    backdateDays: BACKDATE_MAX_DAYS,
    summary: {
      total: sites.length,
      ok: sites.filter(s => s.status === 'OK').length,
      warning: sites.filter(s => s.status === 'WARNING').length,
      notOk: sites.filter(s => s.status === 'NOT OK').length,
      noReport: sites.filter(s => s.status === 'BELUM ADA LAPORAN').length,
      averageAvailabilityPercent: withAvailability.length
        ? Math.round((withAvailability.reduce((sum, s) => sum + (s.availabilityPercent || 0), 0) / withAvailability.length) * 100) / 100
        : null
    },
    latestReport,
    sites,
    daily: [...byDate.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([reportDate, bySite]) => ({ date: reportDate, sites: bySite })),
    storage: {
      backend: xbandBackend(),
      oldestHour,
      lastRunAt: state.lastRunAt,
      lastSuccessAt: state.lastSuccessAt,
      lastError: state.lastError
    }
  }
})
