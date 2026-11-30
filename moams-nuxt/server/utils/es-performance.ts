import { BACKDATE_MAX_DAYS, backdateStart } from '../../shared/monitoring-window'

const MAWS_PATH = 'mms-maws-ott/_search'
const VAWS_PATH = 'mms-vaws-sterela/_search'

export function esCredentialsConfigured() {
  const config = useRuntimeConfig()
  return Boolean(String(config.esPerformanceUsername || '') && String(config.esPerformancePassword || ''))
}

/**
 * Menolak dengan pesan yang jelas bila kredensial Elasticsearch belum diisi di
 * server. Tanpa ini halaman VAWS/MAWS menampilkan galat 401 mentah, atau lebih
 * buruk: seluruh kapal tampak ALERT karena penyimpanan jalur kapal kosong.
 */
export function assertEsConfigured() {
  if (esCredentialsConfigured()) return
  throw createError({
    statusCode: 503,
    statusMessage: 'Kredensial Elasticsearch belum diisi di server (NUXT_ES_PERFORMANCE_USERNAME dan NUXT_ES_PERFORMANCE_PASSWORD), sehingga data VAWS/MAWS belum dapat diambil. Hubungi administrator server.'
  })
}

async function esSearch(path: string, query: Record<string, any>): Promise<any> {
  assertEsConfigured()
  const config = useRuntimeConfig()
  const baseUrl = String(config.esPerformanceUrl).replace(/\/$/, '')
  const username = String(config.esPerformanceUsername)
  const password = String(config.esPerformancePassword)

  return await $fetch<any>(baseUrl, {
    method: 'POST',
    query: { path, method: 'GET' },
    headers: {
      'kbn-xsrf': 'true',
      'Content-Type': 'application/json',
      Authorization: `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`
    },
    body: query,
    signal: AbortSignal.timeout(60000)
  })
}

export function esSearchMaws(query: Record<string, any>): Promise<any> {
  return esSearch(MAWS_PATH, query)
}

export function esSearchVaws(query: Record<string, any>) {
  return esSearch(VAWS_PATH, query)
}

/**
 * Menolak permintaan yang menengok lebih jauh dari masa simpan monitoring.
 * Dipakai semua endpoint MAWS/VAWS yang menerima rentang tanggal, supaya
 * batasnya seragam dan tidak ditulis ulang di tiap berkas.
 */
export function assertBackdateRange(startTime: string | undefined) {
  const start = startTime ? Date.parse(startTime) : Number.NaN
  if (Number.isFinite(start) && start < backdateStart()) {
    throw createError({
      statusCode: 400,
      statusMessage: `Data monitoring hanya tersedia ${BACKDATE_MAX_DAYS} hari terakhir. Pilih tanggal yang lebih baru.`
    })
  }
}

export function toIsoRange(value: string | undefined, endOfDay = false) {
  if (!value) return undefined
  if (value.includes('T')) return value
  return `${value}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`
}
