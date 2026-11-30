import { aksesBacaSatelit, muatTimeseries } from '../../../utils/satelit'

const sel = (v: unknown) => (v === null || v === undefined ? '' : String(v))

/** API-12: CSV time series (UTF-8 dengan BOM agar terbuka rapi di Excel, PRD 05 §7). */
export default defineEventHandler(async (event) => {
  await aksesBacaSatelit(event)
  const { kode, skala, tahun, bulan, isi } = await muatTimeseries(event)
  const baris: string[] = []
  if (skala === 'harian') {
    baris.push('tanggal,nilai,klimatologi,anomali,jumlah_sel,cakupan_rendah')
    for (const d of isi.data) baris.push([d.t, sel(d.v), sel(d.klim), sel(d.anom), sel(d.n), d.ragu ? 'ya' : ''].join(','))
  } else {
    baris.push('bulan,nilai,anomali,maks,tanggal_maks,min,tanggal_min,status,jumlah_hari')
    for (const d of isi.data) {
      baris.push([d.b, sel(d.v), sel(d.anom), sel(d.maks), sel(d.maks_t), sel(d.min), sel(d.min_t), d.status, sel(d.hari)].join(','))
    }
  }
  const nama = skala === 'harian' ? `${kode}_harian_${bulan || tahun}.csv` : `${kode}_bulanan.csv`
  setHeader(event, 'Content-Type', 'text/csv; charset=utf-8')
  setHeader(event, 'Content-Disposition', `attachment; filename="${nama}"`)
  setHeader(event, 'Cache-Control', 'public, max-age=300')
  return '﻿' + `# ${isi.produk} (${isi.satuan}) — ${isi.metode || 'rata-rata wilayah'}\n` + baris.join('\n') + '\n'
})
