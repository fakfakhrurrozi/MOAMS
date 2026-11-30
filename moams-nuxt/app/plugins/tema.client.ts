/**
 * Menyelaraskan tema saat aplikasi berjalan di browser:
 * - menerapkan pilihan tema (cookie);
 * - Chart.js: warna teks, grid, dan garis batas grafik disesuaikan untuk tema gelap,
 *   tanpa mengubah tiap komponen grafik (warna asli dipulihkan di tema terang).
 */

const TEKS_GELAP = '#aab6c8'
const GRID_GELAP = 'rgba(148, 163, 184, 0.16)'
const PERMUKAAN_GELAP = '#111a2b'

function gelap() {
  return document.documentElement.dataset.theme === 'dark'
}

/** Simpan nilai asli sekali, lalu pasang nilai sesuai tema. */
function setel(obj: any, kunci: string, nilaiGelap: string) {
  if (!obj) return
  const simpan = `__asli_${kunci}`
  if (!(simpan in obj)) obj[simpan] = obj[kunci]
  obj[kunci] = gelap() ? nilaiGelap : obj[simpan]
}

export default defineNuxtPlugin(() => {
  const { pilihan } = useTema()
  terapkanTema(pilihan.value)

  // Chart.js dimuat malas: hanya halaman bergrafik yang benar-benar memakainya.
  import('chart.js').then(({ Chart }) => {
    // Grafik memakai huruf yang sama dengan aplikasi (bawaan Chart.js: Helvetica).
    Chart.defaults.font.family = '"Plus Jakarta Sans Variable", ui-sans-serif, system-ui, sans-serif'
    Chart.defaults.font.size = 12
    const sesuaikan = (chart: any) => {
      const o = chart.options || {}
      for (const skala of Object.values<any>(o.scales || {})) {
        skala.ticks ||= {}
        skala.grid ||= {}
        setel(skala.ticks, 'color', TEKS_GELAP)
        setel(skala.grid, 'color', GRID_GELAP)
        if (skala.title) setel(skala.title, 'color', TEKS_GELAP)
      }
      const legenda = o.plugins?.legend
      if (legenda) {
        legenda.labels ||= {}
        setel(legenda.labels, 'color', TEKS_GELAP)
      }
      if (o.plugins?.title) setel(o.plugins.title, 'color', '#e5ecf5')
      for (const ds of chart.data?.datasets || []) {
        // Garis pemisah batang berwarna putih terlihat mencolok di latar gelap.
        if (typeof ds.borderColor === 'string' && /^#fff(fff)?$/i.test(ds.borderColor)) setel(ds, 'borderColor', PERMUKAAN_GELAP)
        else if (ds.__asli_borderColor !== undefined) setel(ds, 'borderColor', PERMUKAAN_GELAP)
      }
    }
    const terapkanDefault = () => {
      Chart.defaults.color = gelap() ? TEKS_GELAP : '#666'
      Chart.defaults.borderColor = gelap() ? GRID_GELAP : 'rgba(0,0,0,0.1)'
    }
    terapkanDefault()
    Chart.register({ id: 'temaMoams', beforeUpdate: (chart: any) => { sesuaikan(chart) } })
    const segarkan = () => {
      terapkanDefault()
      for (const chart of Object.values<any>((Chart as any).instances || {})) {
        sesuaikan(chart)
        chart.update('none')
      }
    }
    window.addEventListener('moams-tema', segarkan)
    segarkan()
  }).catch(() => undefined)
})
