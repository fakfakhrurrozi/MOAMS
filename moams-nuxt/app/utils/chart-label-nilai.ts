/**
 * Plugin Chart.js kecil: menulis nilai tiap batang di ujungnya, termasuk 0,
 * sehingga batang yang kosong tetap punya keterangan tanpa harus diarahkan kursor.
 */
export function labelNilaiBatang(akhiran = '') {
  return {
    id: 'labelNilaiBatang',
    afterDatasetsDraw(chart: any) {
      const { ctx } = chart
      const horizontal = chart.options.indexAxis === 'y'
      ctx.save()
      ctx.font = '600 11px system-ui, sans-serif'
      ctx.fillStyle = '#334155'
      chart.data.datasets.forEach((dataset: any, i: number) => {
        const meta = chart.getDatasetMeta(i)
        if (meta.hidden) return
        meta.data.forEach((bar: any, j: number) => {
          const nilai = dataset.data[j]
          if (nilai == null || !Number.isFinite(Number(nilai))) return
          const teks = `${Math.round(Number(nilai) * 10) / 10}${akhiran}`
          if (horizontal) {
            ctx.textAlign = 'left'; ctx.textBaseline = 'middle'
            ctx.fillText(teks, bar.x + 4, bar.y)
          } else {
            ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'
            ctx.fillText(teks, bar.x, bar.y - 3)
          }
        })
      })
      ctx.restore()
    }
  }
}
