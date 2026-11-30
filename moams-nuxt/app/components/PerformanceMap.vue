<script setup lang="ts">
import type { LayerGroup, Map } from 'leaflet'

const props = defineProps<{
  points: Array<{
    id: string
    lat: number | null
    lon: number | null
    status: string
    title: string
    subtitle?: string
    tooltipRows?: Array<{ label: string; value: string }>
  }>
  height?: string
}>()

const mapElement = ref<HTMLElement | null>(null)
let L: typeof import('leaflet')
let map: Map | null = null
// Tampilan hanya dipusatkan ulang bila susunan titik berubah, supaya geseran
// pengguna tidak dibatalkan oleh penyegaran berkala tiap lima menit.
let tandaTitik = ''
let layer: LayerGroup | null = null

const statusColor: Record<string, string> = {
  ON: '#16a34a',
  OFF: '#dc2626',
  DOCKING: '#94a3b8',
  NORMAL: '#16a34a',
  ALERT: '#dc2626',
  // Status X-Band dari API monitoring.
  OK: '#16a34a',
  WARNING: '#ca8a04',
  'NOT OK': '#dc2626',
  'BELUM ADA LAPORAN': '#94a3b8'
}

// Peta di dalam tab yang disimpan (KeepAlive) perlu dihitung ulang ukurannya saat tampil lagi.
onActivated(() => {
  requestAnimationFrame(() => {
    map?.invalidateSize()
    renderMarkers()
  })
})


// Gulir menggeser peta, bukan memperbesar. Pada touchpad, gulir dua jari adalah
// cara paling alami untuk menggeser; perilaku bawaan Leaflet yang memperbesar
// membuat peta terasa tidak bisa digeser. Perbesaran tetap tersedia lewat
// tombol +/-, cubit dua jari, atau Ctrl+gulir.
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

function renderMarkers() {
  if (!map || !layer || !L) return
  layer.clearLayers()
  const bounds: [number, number][] = []

  for (const point of props.points || []) {
    const lat = Number(point.lat)
    const lon = Number(point.lon)
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || (lat === 0 && lon === 0)) continue

    const color = statusColor[point.status] || '#64748b'
    const marker = L.circleMarker([lat, lon], {
      radius: 7,
      color,
      weight: 2,
      fillColor: color,
      fillOpacity: 0.85
    })

    const rowsHtml = (point.tooltipRows || [])
      .map(row => `<div class="perf-map-row"><span>${escapeHtml(row.label)}</span><strong>${escapeHtml(row.value)}</strong></div>`)
      .join('')

    marker.bindTooltip(`
      <div class="perf-map-tooltip">
        <div class="perf-map-head">
          <strong>${escapeHtml(point.title)}</strong>
          <span class="status-pill" style="background:${color}22;color:${color}">${escapeHtml(point.status)}</span>
        </div>
        ${point.subtitle ? `<small>${escapeHtml(point.subtitle)}</small>` : ''}
        ${rowsHtml}
      </div>
    `, { sticky: true, direction: 'top' })

    marker.addTo(layer)
    bounds.push([lat, lon])
  }

  const tandaBaru = bounds.map(([lat, lon]) => `${lat.toFixed(3)},${lon.toFixed(3)}`).join('|')
  if (tandaBaru === tandaTitik) return
  tandaTitik = tandaBaru
  if (bounds.length === 1) map.setView(bounds[0]!, 6)
  if (bounds.length > 1) map.fitBounds(bounds, { padding: [36, 36], maxZoom: 7 })
}

onMounted(async () => {
  if (!mapElement.value) return
  const leafletModule = await import('leaflet')
  L = leafletModule.default
  map = L.map(mapElement.value, { zoomControl: false, scrollWheelZoom: false, dragging: true, keyboard: true }).setView([-2.5, 118], 5)
  pasangGeserGulir(mapElement.value, () => map)
  L.control.zoom({ position: 'bottomleft' }).addTo(map)
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 18,
    attribution: '&copy; OpenStreetMap contributors'
  }).addTo(map)
  layer = L.layerGroup().addTo(map)
  requestAnimationFrame(() => { map?.invalidateSize(); renderMarkers() })
  setTimeout(() => { map?.invalidateSize(); renderMarkers() }, 250)
})

watch(() => props.points, renderMarkers, { deep: true })

onBeforeUnmount(() => {
  map?.remove()
  map = null
  layer = null
})
</script>

<template>
  <div ref="mapElement" class="asset-map performance-map" :style="{ minHeight: height || '480px' }" />
</template>
