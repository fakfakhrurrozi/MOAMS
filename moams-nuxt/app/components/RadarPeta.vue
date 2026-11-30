<script setup lang="ts">
import { Maximize2 } from 'lucide-vue-next'
import type { LayerGroup, Map as LeafletMap } from 'leaflet'
import { LOKASI_RADAR, pusatLokasi } from '~~/shared/radar-lokasi'
import { LABEL_STATUS_LOKASI, NAMA_JARINGAN, type RingkasLokasi } from '~~/shared/radar-ringkasan'

/**
 * Peta status lokasi radar: satu penanda per lokasi (warna = status hari itu) dan titik kecil per site.
 * Pengoperasian sama dengan peta MOAMS lain: seret atau gulir dua jari untuk menggeser,
 * cubit / Ctrl+gulir / tombol +- untuk memperbesar.
 */
const props = defineProps<{ lokasi: RingkasLokasi[] }>()
const emit = defineEmits<{ pilih: [kunci: string] }>()

const elemen = ref<HTMLElement | null>(null)
let L: any = null
let peta: LeafletMap | null = null
let lapis: LayerGroup | null = null
let pengamatUkuran: ResizeObserver | null = null
let batasSemua: any = null
// Setelah pengguna menggeser/memperbesar sendiri, tampilan tidak dipusatkan ulang otomatis.
let diaturPengguna = false

const esc = (v: unknown) => String(v ?? '').replace(/[&<>'"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[c] || c)
const angka = (v: number | null) => v === null ? '-' : `${v.toLocaleString('id-ID', { maximumFractionDigits: 1 })}%`
const BENTUK: Record<string, string> = { ARRAY: 'bulat', MONO: 'wajik', XBAND: 'kotak' }

function tampilkanSemua(paksa = false) {
  if (!peta || !batasSemua) return
  if (diaturPengguna && !paksa) return
  // Jarak tepi bawah untuk legenda dan kanan untuk label nama lokasi.
  peta.fitBounds(batasSemua, { paddingTopLeft: [30, 30], paddingBottomRight: [90, 80], maxZoom: 8, animate: false })
  if (paksa) diaturPengguna = false
}

function gambar() {
  if (!peta || !lapis || !L) return
  lapis.clearLayers()
  const status = new Map(props.lokasi.map(l => [l.kunci, l]))
  const titik: [number, number][] = []
  for (const lok of LOKASI_RADAR) {
    const r = status.get(lok.kunci)
    if (!r) continue
    for (const s of lok.site) {
      titik.push([s.lat, s.lon])
      L.circleMarker([s.lat, s.lon], { radius: 4, weight: 1.5, color: '#0f172a', fillColor: '#ffffff', fillOpacity: 1 })
        .bindTooltip(`${esc(NAMA_JARINGAN[lok.jaringan])} ${esc(lok.lokasi)} · site ${esc(s.nama)}<br>${s.lat.toFixed(4)}, ${s.lon.toFixed(4)}`, { direction: 'top' })
        .addTo(lapis)
    }
    const ikon = L.divIcon({
      className: `radar-penanda st-lok-${r.status} bentuk-${BENTUK[lok.jaringan]}`,
      html: `<span>${r.notOk + r.offline > 0 ? '!' : ''}</span><b>${esc(lok.singkat)}</b>`,
      iconSize: [22, 22], iconAnchor: [11, 11], popupAnchor: [0, -12]
    })
    const isiPopup = `<strong>${esc(NAMA_JARINGAN[r.jaringan])} · ${esc(r.lokasi)}</strong><br>`
      + `<span class="radar-popup-status st-lok-${r.status}">${esc(LABEL_STATUS_LOKASI[r.status])}</span><br>`
      + `${r.ok}/${r.produk} produk OK · ketersediaan efektif ${angka(r.rataEfektif)}`
      + (r.masalah[0] ? `<br><small>${esc(r.masalah[0].judul)}: ${esc(r.masalah[0].produk.slice(0, 3).join(', '))}</small>` : '')
      + '<br><a href="#" class="radar-popup-buka">Lihat rincian →</a>'
    const penanda = L.marker(pusatLokasi(lok), { icon: ikon, zIndexOffset: r.status === 'NORMAL' ? 0 : 500, keyboard: true, title: `${NAMA_JARINGAN[lok.jaringan]} ${lok.lokasi}` })
      .bindPopup(isiPopup, { maxWidth: 300 })
      .addTo(lapis)
    penanda.on('popupopen', (e: any) => {
      e.popup.getElement()?.querySelector('.radar-popup-buka')?.addEventListener('click', (ev: Event) => {
        ev.preventDefault()
        emit('pilih', lok.kunci)
      })
    })
  }
  batasSemua = titik.length ? L.latLngBounds(titik) : null
  tampilkanSemua()
}

// Gulir dua jari pada touchpad (atau roda mouse) menggeser peta; Ctrl+gulir dan cubit memperbesar.
function pasangGulir(el: HTMLElement) {
  el.addEventListener('wheel', (event: WheelEvent) => {
    if (!peta) return
    event.preventDefault()
    diaturPengguna = true
    if (event.ctrlKey || event.metaKey) {
      // Cubit touchpad dikirim browser sebagai wheel + ctrlKey dengan delta kecil.
      const pusat = peta.mouseEventToLatLng(event as any)
      peta.setZoomAround(pusat, peta.getZoom() + (event.deltaY < 0 ? 0.5 : -0.5), { animate: false } as any)
      return
    }
    peta.panBy([event.deltaX, event.deltaY], { animate: false })
  }, { passive: false })
}

onMounted(async () => {
  L = (await import('leaflet')).default
  if (!elemen.value) return
  const m: LeafletMap = L.map(elemen.value, {
    zoomControl: true, scrollWheelZoom: false, dragging: true, keyboard: true, touchZoom: true,
    doubleClickZoom: true, zoomSnap: 0.5, zoomDelta: 0.5, minZoom: 3, maxZoom: 14, worldCopyJump: false
  }).setView([-2.5, 115], 5)
  peta = m
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 14, attribution: '&copy; OpenStreetMap' }).addTo(m)
  lapis = L.layerGroup().addTo(m)
  m.on('dragstart zoomstart', (e: any) => { if (e.originalEvent || e.type === 'dragstart') diaturPengguna = true })
  pasangGulir(elemen.value)
  // Ukuran wadah bisa berubah setelah peta dibuat (grid, panel di sebelahnya terisi, layar diputar);
  // tanpa ini lapisan penanda bergeser dari posisi koordinatnya.
  pengamatUkuran = new ResizeObserver(() => {
    peta?.invalidateSize({ pan: false })
    tampilkanSemua()
  })
  pengamatUkuran.observe(elemen.value)
  requestAnimationFrame(() => { peta?.invalidateSize(); gambar() })
})
watch(() => props.lokasi, () => { diaturPengguna = false; gambar() }, { deep: true })
onBeforeUnmount(() => { pengamatUkuran?.disconnect(); peta?.remove(); peta = null; lapis = null })
</script>

<template>
  <div class="radar-peta-bungkus">
    <div ref="elemen" class="radar-peta" role="application" aria-label="Peta status lokasi radar. Gunakan tombol panah untuk menggeser dan tombol plus/minus untuk memperbesar." tabindex="0" />
    <button type="button" class="radar-peta-semua" title="Tampilkan semua lokasi" @click="tampilkanSemua(true)"><Maximize2 />Semua lokasi</button>
    <div class="radar-peta-legenda">
      <span><i class="st-lok-NORMAL" />Normal</span>
      <span><i class="st-lok-WASPADA" />Perlu dipantau</span>
      <span><i class="st-lok-KRITIS" />Bermasalah</span>
      <span><i class="st-lok-TIDAK_TERBACA" />Tidak terbaca</span>
      <span class="pemisah">● HF Array · ◆ Monopoles · ■ X-Band · ○ site</span>
      <span class="petunjuk">Seret / gulir dua jari untuk menggeser · cubit atau Ctrl+gulir untuk zoom</span>
    </div>
  </div>
</template>

<style>
/* Tidak scoped: ikon dibuat Leaflet di luar cakupan komponen. */
.radar-peta-bungkus { position: relative; height: 100%; min-height: 420px; border-radius: 10px; overflow: hidden; border: 1px solid var(--th-line, #e8edf4); }
.radar-peta { position: absolute; inset: 0; background: var(--th-surface-3, #dfe6ee); }
.radar-peta:focus-visible { outline: 3px solid var(--primary); outline-offset: -3px; }
.radar-peta-semua {
  position: absolute; z-index: 600; top: 10px; right: 10px; display: inline-flex; gap: 6px; align-items: center; padding: 6px 10px;
  color: var(--th-text-2, #334155); font-size: 12px; font-weight: 700; cursor: pointer;
  background: var(--th-surface-glass, rgba(255, 255, 255, 0.95)); border: 1px solid var(--line); border-radius: 8px;
  box-shadow: 0 4px 12px rgba(15, 23, 42, 0.15);
}
.radar-peta-semua svg { width: 14px; height: 14px; }
.radar-peta-legenda {
  position: absolute; z-index: 500; left: 10px; bottom: 10px; display: flex; flex-wrap: wrap; gap: 4px 12px; max-width: calc(100% - 20px);
  padding: 7px 10px; font-size: 11px; font-weight: 700; color: var(--th-text-2, #334155);
  background: var(--th-surface-glass, rgba(255, 255, 255, 0.94)); border: 1px solid var(--line); border-radius: 8px;
}
.radar-peta-legenda span { display: inline-flex; gap: 5px; align-items: center; }
.radar-peta-legenda i { width: 11px; height: 11px; border-radius: 999px; display: inline-block; }
.radar-peta-legenda .pemisah, .radar-peta-legenda .petunjuk { color: var(--muted); font-weight: 600; }
.radar-peta-legenda .petunjuk { flex-basis: 100%; }
.leaflet-marker-icon.radar-penanda { background: none; border: 0; }
.radar-penanda span {
  display: grid; width: 22px; height: 22px; place-items: center; color: #fff; font-size: 12px; font-weight: 900; box-sizing: border-box;
  border: 2px solid #fff; box-shadow: 0 3px 10px rgba(15, 23, 42, 0.35); border-radius: 999px;
}
.radar-penanda.bentuk-wajik span { border-radius: 4px; transform: rotate(45deg) scale(0.86); }
.radar-penanda.bentuk-kotak span { border-radius: 5px; }
.radar-penanda b {
  position: absolute; left: 26px; top: 3px; white-space: nowrap; font-size: 11px; font-weight: 800; color: #0f172a; pointer-events: none;
  text-shadow: 0 0 3px #fff, 0 0 3px #fff, 0 0 3px #fff;
}
html[data-theme='dark'] .radar-penanda b { color: #e2e8f0; text-shadow: 0 0 3px #0b1220, 0 0 3px #0b1220, 0 0 3px #0b1220; }
.st-lok-NORMAL, .radar-penanda.st-lok-NORMAL span { background: #16a34a; }
.st-lok-WASPADA, .radar-penanda.st-lok-WASPADA span { background: #d97706; }
.st-lok-KRITIS, .radar-penanda.st-lok-KRITIS span { background: #dc2626; }
.st-lok-TIDAK_TERBACA, .radar-penanda.st-lok-TIDAK_TERBACA span { background: #6b7280; }
.st-lok-BELUM, .radar-penanda.st-lok-BELUM span { background: #94a3b8; }
.radar-penanda.st-lok-KRITIS span { animation: radar-denyut 1.8s ease-out infinite; }
@keyframes radar-denyut { 0% { box-shadow: 0 0 0 0 rgba(220, 38, 38, 0.55); } 100% { box-shadow: 0 0 0 14px rgba(220, 38, 38, 0); } }
@media (prefers-reduced-motion: reduce) { .radar-penanda.st-lok-KRITIS span { animation: none; } }
.radar-popup-status { display: inline-block; margin: 3px 0; padding: 1px 8px; color: #fff; font-size: 11px; font-weight: 800; border-radius: 999px; }
</style>
