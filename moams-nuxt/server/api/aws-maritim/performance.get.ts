import { AWS_MARITIM_SYSTEM, AWS_QC_PARAMETERS, awsStationLabel, type AwsQcParameter } from '../../../shared/aws-maritim'
import { backdateStart, BACKDATE_MAX_DAYS, DAY_MS } from '../../../shared/monitoring-window'
import { requireUser } from '../../utils/auth'
import { awsMaritimStore, type AwsReport } from '../../utils/aws-maritim'
import { matchingMonitoringAssets } from '../../utils/monitoring'
import { HOUR_MS, reportWindow } from '../../utils/report-window'
import { readData } from '../../utils/store'

const bulat = (value: number, digit = 2) => Math.round(value * 10 ** digit) / 10 ** digit
const rerata = (values: Array<number | null | undefined>) => {
  const valid = values.filter((value): value is number => typeof value === 'number' && Number.isFinite(value))
  return valid.length ? bulat(valid.reduce((sum, value) => sum + value, 0) / valid.length) : null
}

/**
 * Performa AWS Maritim untuk halaman Monitoring AWS Maritim.
 * Rentang mengikuti halaman X-Band: 24 jam terakhir, atau satu hari WIB bila
 * `date` diisi (paling jauh 30 hari). SLA rentang adalah rata-rata SLA per jam
 * yang sudah dilaporkan; jam tanpa laporan tidak dihitung sebagai 0%.
 */
export default defineEventHandler(async (event) => {
  await requireUser(event)
  const query = getQuery(event)
  const now = Date.now()
  const state = await awsMaritimStore.readState()
  const { date, rangeStart, rangeEnd, buckets, latestReport } = reportWindow(state, query.date, now)

  const [hourRecords, dayRecords, oldestHour, data] = await Promise.all([
    awsMaritimStore.query('hour', new Date(rangeStart), new Date(rangeEnd)),
    awsMaritimStore.query('day', new Date(backdateStart(now) - DAY_MS), new Date(now)),
    awsMaritimStore.oldestHour(),
    readData()
  ])

  const lastBucket = buckets[buckets.length - 1]
  const siteNames = [...new Set([...hourRecords.map(r => r.site), ...dayRecords.map(r => r.site)])]
    .sort((a, b) => a.localeCompare(b, 'id'))

  const stations = siteNames.map((site) => {
    const records = hourRecords.filter(r => r.site === site)
    const latest = records[records.length - 1] as AwsReport | undefined
    const current = lastBucket !== undefined ? records.find(r => Date.parse(r.start) === lastBucket) : undefined
    const qcPerformance = Object.fromEntries(AWS_QC_PARAMETERS.map(param => [param, rerata(records.map(r => r.qcScores?.[param]))])) as Record<AwsQcParameter, number | null>

    const asset = matchingMonitoringAssets({ stationName: site, system: AWS_MARITIM_SYSTEM } as any, data.assets)[0]
    const lat = Number(asset?.latitude)
    const lon = Number(asset?.longitude)
    const hasCoordinate = asset && Number.isFinite(lat) && Number.isFinite(lon) && !(lat === 0 && lon === 0)

    return {
      site,
      label: awsStationLabel(site),
      stationId: latest?.stationId || null,
      // Status mengikuti jam terakhir dalam rentang; bila jam itu belum
      // dilaporkan, status tidak ditebak dari jam sebelumnya.
      status: current?.status || 'BELUM ADA LAPORAN',
      slaPercent: rerata(records.map(r => r.slaPercent)),
      hoursReported: records.length,
      hoursInRange: buckets.length,
      totalData: records.reduce((sum, r) => sum + (r.totalData || 0), 0),
      performanceScore: latest?.performanceScore ?? null,
      performanceLevel: latest?.performanceLevel ?? null,
      sensorHealth: latest?.sensorHealth ?? null,
      issueSummary: latest?.issueSummary ?? null,
      qc: latest?.qc || null,
      conditions: latest?.conditions || null,
      qcPerformance,
      weather: latest?.weather || null,
      latestHour: latest?.start || null,
      updatedAt: latest ? new Date(Date.parse(latest.start) + HOUR_MS).toISOString() : null,
      lat: hasCoordinate ? lat : null,
      lon: hasCoordinate ? lon : null,
      asset: asset
        ? {
            id: asset.id,
            code: asset.code,
            name: asset.name,
            linkMethod: String(asset.monitoringStationName || '').trim().toUpperCase() === site.toUpperCase() ? 'manual' : 'nama'
          }
        : null
    }
  })

  const byDate = new Map<string, AwsReport[]>()
  for (const record of dayRecords) byDate.set(record.reportDate, [...(byDate.get(record.reportDate) || []), record])
  const daily = [...byDate.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([reportDate, records]) => ({
    date: reportDate,
    total: records.length,
    ok: records.filter(r => r.status === 'OK').length,
    warning: records.filter(r => r.status === 'WARNING').length,
    notOk: records.filter(r => r.status === 'NOT OK').length,
    averageSlaPercent: rerata(records.map(r => r.slaPercent))
  }))

  return {
    mode: date ? 'tanggal' : '24jam',
    date: date || null,
    rangeStart: new Date(rangeStart).toISOString(),
    rangeEnd: new Date(rangeEnd).toISOString(),
    statusHour: lastBucket !== undefined ? new Date(lastBucket).toISOString() : null,
    backdateDays: BACKDATE_MAX_DAYS,
    summary: {
      total: stations.length,
      ok: stations.filter(s => s.status === 'OK').length,
      warning: stations.filter(s => s.status === 'WARNING').length,
      notOk: stations.filter(s => s.status === 'NOT OK').length,
      noReport: stations.filter(s => s.status === 'BELUM ADA LAPORAN').length,
      averageSlaPercent: rerata(stations.map(s => s.slaPercent)),
      onMap: stations.filter(s => s.lat !== null).length
    },
    latestReport,
    stations,
    daily,
    storage: {
      backend: awsMaritimStore.backend(),
      oldestHour,
      lastRunAt: state.lastRunAt,
      lastSuccessAt: state.lastSuccessAt,
      lastError: state.lastError
    }
  }
})
