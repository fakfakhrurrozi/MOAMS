<script setup lang="ts">
import type { LayerGroup, Map as LeafletMap } from 'leaflet'
import { formatWaktu, kecepatanAngin, labelUnitAngin, mataAngin, type UnitAngin } from '~~/shared/insiden'

/**
 * Peta hasil analisis: titik kejadian, lingkaran radius, stasiun MAWS, dan
 * setiap pesan VAWS di dalam radius. Pesan VAWS tanpa data angin digambar
 * berlubang (posisi saja), sesuai aturan blueprint.
 */
const props = defineProps<{
  kejadian: { lat: number; lon: number }
  radiusKm: number
  hasil: any
  zona: string
  unitAngin: UnitAngin
}>()

const elemen = ref<HTMLElement | null>(null)
let L: typeof import('leaflet')
let map: LeafletMap | null = null
let layer: LayerGroup | null = null

function esc(v: unknown) {
  return String(v ?? '').replace(/[&<>'"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[c] || c)
}
const angka = (v: number | null | undefined, d = 1) => v === null || v === undefined ? '-' : v.toLocaleString('id-ID', { maximumFractionDigits: d, minimumFractionDigits: d })

function render() {
  if (!map || !layer || !L) return
  layer.clearLayers()
  const pusat: [number, number] = [props.kejadian.lat, props.kejadian.lon]
  const lingkar = L.circle(pusat, { radius: props.radiusKm * 1000, color: '#64748b', weight: 1.2, dashArray: '6 6', fill: false }).addTo(layer)

  // Satelit: sampel SWH along-track (ungu) dan sel angin scatterometer (abu-abu),
  // digambar dengan renderer canvas karena jumlahnya bisa ribuan.
  const kanvas = L.canvas({ padding: 0.3 })
  for (const r of (props.hasil?.rekaman || []).filter((x: any) => x.sumber === 'COPERNICUS_L3')) {
    const swh = r.nilai?.wave_height
    const gelombang = swh !== null && swh !== undefined
    L.circleMarker([r.latitude, r.longitude], {
      renderer: kanvas, radius: gelombang ? 3 : 2.5, weight: 0,
      fillColor: gelombang ? '#8e5cd9' : '#94a3b8', fillOpacity: gelombang ? 0.85 : 0.6
    }).bindTooltip(
      `<strong>${esc(r.platformNama)}</strong> · ${esc(r.flagSumber?.jenisBukti || '')}<br>${esc(formatWaktu(r.waktuUtc, props.zona))}<br>`
      + (gelombang ? `SWH ${angka(swh, 2)} m` : `Angin ${angka(kecepatanAngin(r.nilai?.wind_speed, props.unitAngin))} ${labelUnitAngin(props.unitAngin)} dari ${angka(r.nilai?.wind_direction, 0)}°`)
      + ` · QC ${esc(r.qc?.wave_height || r.qc?.wind_speed || '-')}<br>${angka(r.jarakKm)} km dari kejadian`
    ).addTo(layer!)
  }

  // HF Radar: titik grid terdekat per jam; arus digambar sebagai panah ke arah aliran (TO).
  for (const r of (props.hasil?.rekaman || []).filter((x: any) => String(x.sumber).startsWith('HF_RADAR'))) {
    const kec = r.nilai?.current_speed
    const arah = r.nilai?.current_direction
    const adaArus = kec !== null && kec !== undefined
    const isi = adaArus
      ? `Arus ${angka(kec, 2)} m/s${arah !== null && arah !== undefined ? ` menuju ${angka(arah, 0)}° ${mataAngin(arah)}` : ''}`
      : `Hs ${angka(r.nilai?.wave_height, 2)} m`
    L.marker([r.latitude, r.longitude], {
      icon: L.divIcon({
        className: 'insiden-marker-hfr',
        html: adaArus && arah !== null && arah !== undefined ? `<span class="panah" style="transform: rotate(${arah}deg)"></span>` : '<span class="titik"></span>',
        iconSize: [16, 16], iconAnchor: [8, 8]
      })
    }).bindTooltip(
      `<strong>${esc(r.platformNama)}</strong> · titik grid<br>${esc(formatWaktu(r.waktuUtc, props.zona))}<br>${isi} · QC ${esc(r.qc?.current_speed || r.qc?.wave_height || '-')}<br>${angka(r.jarakKm)} km dari kejadian`
    ).addTo(layer!)
  }

  const vaws = (props.hasil?.rekaman || []).filter((r: any) => r.sumber === 'VAWS')
  for (const r of vaws) {
    const adaAngin = r.nilai?.wind_speed !== null && r.nilai?.wind_speed !== undefined
    const kec = kecepatanAngin(r.nilai?.wind_speed, props.unitAngin)
    L.circleMarker([r.latitude, r.longitude], {
      radius: 4, color: '#15803d', weight: 1.4, fillColor: '#22c55e', fillOpacity: adaAngin ? 0.9 : 0
    }).bindTooltip(
      `<strong>${esc(r.platformNama)}</strong><br>${esc(formatWaktu(r.waktuUtc, props.zona))}<br>`
      + (adaAngin ? `Angin ${angka(kec)} ${labelUnitAngin(props.unitAngin)} dari ${angka(r.nilai.wind_direction, 0)}° ${mataAngin(r.nilai.wind_direction)}` : 'Posisi saja — angin tidak tersedia')
      + `<br>${angka(r.jarakKm)} km dari kejadian`
    ).addTo(layer!)
  }

  const tetap = (props.hasil?.sumber || []).filter((s: any) => s.sumber === 'MAWS' || s.sumber === 'AWS_MARITIM')
  for (const s of tetap) for (const p of s.platform || []) {
    if (!p.posisiTerdekat) continue
    const a = p.anginTerdekat
    // Semua stasiun disebut MAWS; kode AWSM- hanya membedakan warna penanda. Hasil run lama memisahkannya per sumber.
    const awsm = p.jaringan === 'AWSM' || s.sumber === 'AWS_MARITIM'
    const tanpaAwalan = String(p.nama).replace(/^AWS(\s+Maritim)?\s+/i, 'MAWS ')
    const nama = /^MAWS\b/i.test(tanpaAwalan) ? tanpaAwalan : `MAWS ${tanpaAwalan}`
    L.marker([p.posisiTerdekat.latitude, p.posisiTerdekat.longitude], {
      icon: L.divIcon({ className: awsm ? 'insiden-marker-aws' : 'insiden-marker-maws', html: '<span></span>', iconSize: [16, 16], iconAnchor: [8, 8] })
    }).bindTooltip(
      `<strong>${esc(nama)}</strong>${p.kodeAset ? ` (${esc(p.kodeAset)})` : ''}<br>${angka(p.jarakMinKm)} km dari kejadian · ${p.jumlahRekaman} pesan`
      + (a ? `<br>Angin terdekat waktu kejadian: ${angka(kecepatanAngin(a.kecepatanMs, props.unitAngin))} ${labelUnitAngin(props.unitAngin)}${a.jenis === 'MAKS_1_JAM' ? ' (maks 1 jam)' : ''}${a.arahDeg !== null ? ` dari ${angka(a.arahDeg, 0)}°` : ''}` : '')
    ).addTo(layer!)
  }

  L.marker(pusat, {
    icon: L.divIcon({ className: 'insiden-marker-kejadian', html: '<span></span>', iconSize: [22, 22], iconAnchor: [11, 11] }),
    zIndexOffset: 1000
  }).bindTooltip('Titik kejadian').addTo(layer)

  map.fitBounds(lingkar.getBounds(), { padding: [16, 16] })
}

onMounted(async () => {
  if (!elemen.value) return
  L = (await import('leaflet')).default
  map = L.map(elemen.value, { scrollWheelZoom: false }).setView([props.kejadian.lat, props.kejadian.lon], 7)
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '&copy; OpenStreetMap contributors' }).addTo(map)
  layer = L.layerGroup().addTo(map)
  requestAnimationFrame(() => { map?.invalidateSize(); render() })
})

watch(() => [props.hasil, props.unitAngin, props.radiusKm], render)
onBeforeUnmount(() => { map?.remove(); map = null; layer = null })
</script>

<template>
  <div class="insiden-map-wrap">
    <div ref="elemen" class="insiden-map-el" />
    <div class="insiden-map-legend">
      <span><i class="lg-kejadian" />Titik kejadian</span>
      <span><i class="lg-maws" />MAWS (kode MAWS-)</span>
      <span><i class="lg-aws" />MAWS (kode AWSM-)</span>
      <span><i class="lg-swh" />SWH satelit</span>
      <span><i class="lg-scat" />Angin scatterometer</span>
      <span><i class="lg-hfr" />HF Radar (panah = arah arus)</span>
      <span><i class="lg-vaws" />Pesan VAWS</span>
      <span><i class="lg-vaws kosong" />VAWS posisi saja</span>
      <span><i class="lg-radius" />Radius {{ radiusKm }} km</span>
    </div>
  </div>
</template>

<style>
.insiden-map-wrap { position: relative; height: 460px; }
.insiden-map-el { position: absolute; inset: 0; border-radius: 8px; }
.insiden-map-legend {
  position: absolute; z-index: 500; left: 10px; bottom: 10px; display: flex; flex-wrap: wrap; gap: 6px 12px;
  max-width: calc(100% - 20px); padding: 7px 10px; color: var(--th-text-2, #334155); font-size: 11px; font-weight: 700;
  background: var(--th-surface-glass, rgba(255, 255, 255, 0.95)); border: 1px solid var(--line); border-radius: 8px;
}
.insiden-map-legend span { display: inline-flex; gap: 6px; align-items: center; }
.insiden-map-legend i { display: inline-block; width: 11px; height: 11px; border-radius: 999px; }
.lg-kejadian { background: #dc2626; }
.lg-maws { background: #005bac; border-radius: 2px !important; transform: rotate(45deg); }
.lg-aws { background: #eb6834; border-radius: 2px !important; }
.lg-swh { background: #8e5cd9; }
.lg-scat { background: #94a3b8; }
.insiden-marker-aws span { display: block; width: 15px; height: 15px; background: #eb6834; border: 2px solid var(--th-surface, #fff); border-radius: 3px; box-shadow: 0 2px 6px rgba(15, 23, 42, 0.35); }
.lg-vaws { background: #22c55e; border: 1.5px solid #15803d; }
.lg-vaws.kosong { background: transparent; }
.lg-hfr { background: #0d9488; border-radius: 2px !important; clip-path: polygon(50% 0, 100% 100%, 50% 75%, 0 100%); }
.insiden-marker-hfr span { display: block; width: 16px; height: 16px; }
.insiden-marker-hfr .panah { background: #0d9488; clip-path: polygon(50% 0, 100% 100%, 50% 75%, 0 100%); filter: drop-shadow(0 1px 2px rgba(15, 23, 42, 0.4)); }
.insiden-marker-hfr .titik { width: 9px; height: 9px; margin: 3px; background: #14b8a6; border: 1.5px solid var(--th-surface, #fff); border-radius: 999px; }
.lg-radius { width: 16px !important; height: 0 !important; border-top: 2px dashed #64748b; border-radius: 0 !important; }
.insiden-marker-kejadian span { display: block; width: 22px; height: 22px; background: #dc2626; border: 3px solid var(--th-surface, #fff); border-radius: 999px; box-shadow: 0 0 0 3px rgba(220, 38, 38, 0.35); }
.insiden-marker-maws span { display: block; width: 16px; height: 16px; background: #005bac; border: 2px solid var(--th-surface, #fff); transform: rotate(45deg); box-shadow: 0 2px 6px rgba(15, 23, 42, 0.35); }
</style>
