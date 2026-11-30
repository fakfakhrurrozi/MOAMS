/**
 * Tabel ramah ponsel. Setiap sel tabel data di dalam `.table-wrap` diberi
 * `data-label` dari judul kolomnya. Tabel diberi kelas `tabel-kartu` bila punya 5
 * kolom atau lebih, atau (di layar sempit) bila memang lebih lebar dari wadahnya.
 * Di layar ≤ 720px (lihat main.css) baris tabel itu tampil sebagai kartu
 * "Judul: nilai", sehingga tidak perlu digeser ke samping.
 * Tabel baru otomatis ikut, karena perubahan halaman diamati terus.
 *
 * Dikecualikan: tabel berkelas `tanpa-kartu` (atau di dalam wadah berkelas itu),
 * matriks slot X-Band, dan tabel isian sensor maintenance.
 */
const KECUALI = '.tanpa-kartu, .xband-slot-table, .mnt-sensor-table'
const MIN_KOLOM = 5
const LAYAR_SEMPIT = '(max-width: 720px)'

function labeli(tabel: HTMLTableElement) {
  if (tabel.closest(KECUALI)) return
  const judul = tabel.tHead?.rows[tabel.tHead.rows.length - 1]
  if (!judul) return
  // Judul per posisi kolom, memperhitungkan colspan.
  const nama: string[] = []
  for (const th of Array.from(judul.cells)) {
    for (let i = 0; i < (th.colSpan || 1); i++) nama.push((th.textContent || '').trim())
  }
  let kartu = nama.length >= MIN_KOLOM
  if (!kartu && window.matchMedia(LAYAR_SEMPIT).matches) {
    // Tabel kecil yang tetap tidak muat (isi panjang) ikut menjadi kartu.
    tabel.classList.remove('tabel-kartu')
    const wadah = tabel.parentElement
    kartu = !!wadah && tabel.scrollWidth > wadah.clientWidth + 2
  }
  tabel.classList.toggle('tabel-kartu', kartu)
  for (const tbody of Array.from(tabel.tBodies)) {
    for (const baris of Array.from(tbody.rows)) {
      let kolom = 0
      for (const sel of Array.from(baris.cells)) {
        const label = sel.colSpan > 1 ? '' : nama[kolom] || ''
        if (sel.getAttribute('data-label') !== label) sel.setAttribute('data-label', label)
        kolom += sel.colSpan || 1
      }
    }
  }
}

export default defineNuxtPlugin(() => {
  let terjadwal = false
  // Ukuran wadah bisa berubah tanpa perubahan isi (font selesai dimuat, panel melebar):
  // wadah diamati agar keputusan kartu/tabel dihitung ulang.
  const diamati = new WeakSet<Element>()
  const pengamatUkuran = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => jadwalkan())
  const proses = () => {
    terjadwal = false
    document.querySelectorAll<HTMLTableElement>('.table-wrap table').forEach((tabel) => {
      labeli(tabel)
      const wadah = tabel.parentElement
      if (pengamatUkuran && wadah && !diamati.has(wadah)) {
        diamati.add(wadah)
        pengamatUkuran.observe(wadah)
      }
    })
  }
  const jadwalkan = () => {
    if (terjadwal) return
    terjadwal = true
    requestAnimationFrame(proses)
  }
  const pengamat = new MutationObserver(jadwalkan)
  const mulai = () => {
    pengamat.observe(document.body, { childList: true, subtree: true, characterData: true })
    jadwalkan()
  }
  window.addEventListener('resize', jadwalkan, { passive: true })
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mulai, { once: true })
  else mulai()
})
