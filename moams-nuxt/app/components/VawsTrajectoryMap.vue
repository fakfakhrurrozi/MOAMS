<script setup lang="ts">
import type { LayerGroup, Map as LeafletMap } from 'leaflet'

const props = defineProps<{
  points: any[]
  incident?: { lat: number; lon: number } | null
  estimated?: { lat: number; lon: number } | null
  timeZone?: string
  zoneLabel?: string
}>()

const mapElement = ref<HTMLElement | null>(null)
let L: typeof import('leaflet')
let map: LeafletMap | null = null
let layer: LayerGroup | null = null


// Gulir menggeser peta, bukan memperbesar; perbesaran lewat Ctrl+gulir atau
// tombol zoom. Perilaku ini disamakan dengan peta lain di MOAMS.
function pasangGeserGulir(elemen: HTMLElement, petaAktif: () => any) {
  elemen.addEventListener('wheel', (event: WheelEvent) => {
    const peta = petaAktif()
    if (!peta) return
    event.preventDefault()
    if (event.ctrlKey || event.metaKey) {
      peta.setZoom(peta.getZoom() + (event.deltaY < 0 ? 1 : -1))
      return
    }
    peta.panBy([event.deltaX, event.deltaY], { animate: false })
  }, { passive: false })
}

function escapeHtml(value: unknown) {
  return String(value ?? '').replace(/[&<>'"]/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'
  })[character] || character)
}

function formatTime(iso: string) {
  const text = new Intl.DateTimeFormat('id-ID', {
    timeZone: props.timeZone || 'Asia/Jakarta',
    day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit'
  }).format(new Date(iso))
  return `${text} ${props.zoneLabel || 'WIB'}`
}

const fixed = (value: number | null | undefined, digits = 1) => value === null || value === undefined ? '-' : Number(value).toFixed(digits)

function pointTooltip(point: any) {
  return `<div class="traj-tooltip">
    <strong>${escapeHtml(formatTime(point.messageDate))}</strong>
    <span>${fixed(point.lat, 4)}, ${fixed(point.lon, 4)}</span>
    <span>Kecepatan ${fixed(point.speedKnots)} knot &middot; haluan ${fixed(point.cog, 0)}°</span>
    <span>Angin ${fixed(point.windSpeed)} m/s dari ${fixed(point.windDirection, 0)}°</span>
  </div>`
}

function labelIcon(className: string, text: string) {
  return L.divIcon({ className: `traj-label ${className}`, html: `<span>${escapeHtml(text)}</span>`, iconSize: [52, 22], iconAnchor: [26, 30] })
}

function render() {
  if (!map || !layer || !L) return
  layer.clearLayers()
  const bounds: [number, number][] = []
  const points = props.points || []

  if (points.length) {
    const path = points.map(point => [point.lat, point.lon] as [number, number])
    L.polyline(path, { color: '#005bac', weight: 3, opacity: 0.85 }).addTo(layer)
    for (const point of points) {
      L.circleMarker([point.lat, point.lon], { radius: 3.5, color: '#005bac', weight: 1.5, fillColor: '#fff', fillOpacity: 1 })
        .bindTooltip(pointTooltip(point), { direction: 'top', sticky: true })
        .addTo(layer)
    }
    const first = points[0]
    const last = points[points.length - 1]
    L.marker([first.lat, first.lon], { icon: labelIcon('traj-start', 'Awal') }).bindTooltip(pointTooltip(first)).addTo(layer)
    L.marker([last.lat, last.lon], { icon: labelIcon('traj-end', 'Akhir') }).bindTooltip(pointTooltip(last)).addTo(layer)
    bounds.push(...path)
  }

  if (props.incident) {
    L.marker([props.incident.lat, props.incident.lon], {
      icon: L.divIcon({ className: 'traj-incident', html: '<span></span>', iconSize: [24, 24], iconAnchor: [12, 12] }),
      zIndexOffset: 1000
    }).bindTooltip('Titik kejadian', { direction: 'top' }).addTo(layer)
    bounds.push([props.incident.lat, props.incident.lon])
  }

  if (props.estimated) {
    L.circleMarker([props.estimated.lat, props.estimated.lon], { radius: 9, color: '#ea580c', weight: 3, fillColor: '#ea580c', fillOpacity: 0.2 })
      .bindTooltip('Posisi kapal saat kejadian (estimasi)', { direction: 'top' })
      .addTo(layer)
    if (props.incident) {
      L.polyline([[props.incident.lat, props.incident.lon], [props.estimated.lat, props.estimated.lon]], { color: '#ea580c', weight: 2, dashArray: '6 6' }).addTo(layer)
    }
    bounds.push([props.estimated.lat, props.estimated.lon])
  }

  if (bounds.length === 1) map.setView(bounds[0]!, 9)
  else if (bounds.length > 1) map.fitBounds(bounds, { padding: [40, 40], maxZoom: 11 })
}

onMounted(async () => {
  if (!mapElement.value) return
  L = (await import('leaflet')).default
  // Kanvas jauh lebih ringan untuk ratusan titik trajectory dibanding elemen SVG.
  map = L.map(mapElement.value, { preferCanvas: true, scrollWheelZoom: false, dragging: true, keyboard: true }).setView([-2.5, 118], 5)
  pasangGeserGulir(mapElement.value, () => map)
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '&copy; OpenStreetMap contributors' }).addTo(map)
  layer = L.layerGroup().addTo(map)
  requestAnimationFrame(() => {
    map?.invalidateSize()
    render()
  })
})

onActivated(() => {
  requestAnimationFrame(() => {
    map?.invalidateSize()
    render()
  })
})

watch(() => [props.points, props.incident, props.estimated], render, { deep: true })

onBeforeUnmount(() => {
  map?.remove()
  map = null
  layer = null
})
</script>

<template>
  <div ref="mapElement" class="asset-map traj-map" />
</template>

<style>
/* Tidak scoped: elemen penanda dibuat Leaflet di luar cakupan komponen. */
.traj-map { min-height: 460px; height: 460px; }
.traj-tooltip { display: grid; gap: 2px; font-size: 12px; }
.traj-tooltip span { color: var(--th-text-2, #475569); }
.traj-label { display: grid; place-items: center; }
.traj-label span {
  padding: 2px 8px; color: #fff; font-size: 11px; font-weight: 700;
  border: 2px solid var(--th-surface, #fff); border-radius: 999px; box-shadow: 0 3px 10px rgba(15, 23, 42, 0.3);
}
.traj-start span { background: #16a34a; }
.traj-end span { background: #0f172a; }
.traj-incident span {
  display: block; width: 100%; height: 100%;
  background: #dc2626; border: 2px solid var(--th-surface, #fff); border-radius: 999px;
  animation: traj-pulse 1.8s ease-out infinite;
}
@keyframes traj-pulse {
  0% { box-shadow: 0 0 0 0 rgba(220, 38, 38, 0.55); }
  100% { box-shadow: 0 0 0 16px rgba(220, 38, 38, 0); }
}
</style>
