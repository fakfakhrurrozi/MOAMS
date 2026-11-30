import { aksesBacaSatelit, muatTimeseries } from '../../../utils/satelit'

/** API-11: time series rata-rata wilayah (harian per tahun/bulan, atau bulanan). */
export default defineEventHandler(async (event) => {
  await aksesBacaSatelit(event)
  const { isi } = await muatTimeseries(event)
  setHeader(event, 'Cache-Control', 'public, max-age=300')
  return isi
})
