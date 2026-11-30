<script setup lang="ts">
import { Crosshair } from 'lucide-vue-next'
import type { LayerGroup, Map as LeafletMap } from 'leaflet'

const props = defineProps<{
  target: { lat: number; lon: number } | null
  fixed: any[]
  vaws: any[]
  /** Klik peta hanya memindahkan titik kejadian bila mode penitikan dinyalakan. */
  pickEnabled?: boolean
}>()

const emit = defineEmits<{
  pick: [lat: number, lon: number]
  'toggle-pick': []
}>()

const mapElement = ref<HTMLElement | null>(null)
// Tampilan hanya dipusatkan ulang bila susunan titik benar-benar berubah.
// Sebelumnya setiap render memanggil fitBounds, sehingga peta melompat kembali
// setiap kali pengguna mengetik koordinat atau menggeser petanya sendiri.
let tandaTitik = ''
let lewatiPemusatan = false
let L: typeof import('leaflet')
let map: LeafletMap | null = null
let layer: LayerGroup | null = null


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

function formatKm(value: number) {
  return `${Number(value).toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`
}

function markerIcon(kind: string, label: string, size: number) {
  return L.divIcon({
    className: `nearest-marker nearest-${kind}`,
    html: `<span>${escapeHtml(label)}</span>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2]
  })
}

function render() {
  if (!map || !layer || !L) return
  layer.clearLayers()
  const points: [number, number][] = []
  const target = props.target

  if (target) {
    // Titik kejadian digeser, bukan dipindah dengan klik: klik pada peta mudah
    // terjadi tanpa sengaja saat pengguna hendak menekan marker aloptama.
    const penanda = L.marker([target.lat, target.lon], {
      icon: markerIcon('target', '', 28), zIndexOffset: 1000, draggable: true, autoPan: true
    })
      .bindTooltip('Titik kejadian — seret untuk memindahkan', { direction: 'top', offset: [0, -14] })
      .addTo(layer)
    penanda.on('dragend', () => {
      const posisi = penanda.getLatLng()
      lewatiPemusatan = true
      emit('pick', posisi.lat, posisi.lng)
    })
    points.push([target.lat, target.lon])
  }

  props.fixed.forEach((item, index) => {
    L.marker([item.latitude, item.longitude], { icon: markerIcon('fixed', String(index + 1), 26) })
      .bindPopup(`<div class="map-popup"><strong>#${index + 1} · ${escapeHtml(item.code)}</strong><h3>${escapeHtml(item.name)}</h3><p>${escapeHtml(item.categoryLabel)} · ${formatKm(item.distanceKm)}</p></div>`)
      .addTo(layer!)
    points.push([item.latitude, item.longitude])
  })

  props.vaws.forEach((item, index) => {
    L.marker([item.latitude, item.longitude], { icon: markerIcon('vaws', `V${index + 1}`, 30) })
      .bindPopup(`<div class="map-popup"><strong>V${index + 1} · VAWS</strong><h3>${escapeHtml(item.vessel)}</h3><p>Posisi estimasi · ${formatKm(item.distanceKm)}</p></div>`)
      .addTo(layer!)
    points.push([item.latitude, item.longitude])
  })

  // Garis putus-putus hanya ke yang terdekat agar peta tetap terbaca.
  if (target && props.fixed[0]) {
    L.polyline([[target.lat, target.lon], [props.fixed[0].latitude, props.fixed[0].longitude]], { color: '#0b3566', weight: 2, dashArray: '6 6' }).addTo(layer)
  }
  if (target && props.vaws[0]) {
    L.polyline([[target.lat, target.lon], [props.vaws[0].latitude, props.vaws[0].longitude]], { color: '#16a34a', weight: 2, dashArray: '6 6' }).addTo(layer)
  }

  const tandaBaru = points.map(([lat, lon]) => `${lat.toFixed(4)},${lon.toFixed(4)}`).join('|')
  const berubah = tandaBaru !== tandaTitik
  tandaTitik = tandaBaru
  if (lewatiPemusatan) {
    // Titik baru saja digeser pengguna; biarkan tampilan apa adanya.
    lewatiPemusatan = false
    return
  }
  if (!berubah) return
  if (points.length === 1) map.setView(points[0]!, 8)
  else if (points.length > 1) map.fitBounds(points, { padding: [40, 40], maxZoom: 9 })
}

onMounted(async () => {
  if (!mapElement.value) return
  L = (await import('leaflet')).default
  map = L.map(mapElement.value, { zoomControl: true, scrollWheelZoom: false, dragging: true, keyboard: true }).setView([-2.5, 118], 5)
  pasangGeserGulir(mapElement.value, () => map)
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 18,
    attribution: '&copy; OpenStreetMap contributors'
  }).addTo(map)
  layer = L.layerGroup().addTo(map)
  map.on('click', (event) => {
    if (!props.pickEnabled) return
    emit('pick', event.latlng.lat, event.latlng.lng)
  })
  requestAnimationFrame(() => {
    map?.invalidateSize()
    render()
  })
})

// Peta di dalam tab yang disimpan (KeepAlive) perlu dihitung ulang ukurannya saat tampil lagi.
onActivated(() => {
  requestAnimationFrame(() => {
    map?.invalidateSize()
    render()
  })
})

watch(() => [props.target, props.fixed, props.vaws], render, { deep: true })

onBeforeUnmount(() => {
  map?.remove()
  map = null
  layer = null
})
</script>

<template>
  <div class="nearest-map-wrap">
    <div ref="mapElement" class="nearest-map" />
    <button
      type="button" class="map-pick-button" :class="{ aktif: pickEnabled }"
      @click="emit('toggle-pick')"
    >
      <Crosshair />{{ pickEnabled ? 'Selesai menandai' : 'Tandai titik di peta' }}
    </button>
    <div class="nearest-map-legend">
      <span><i class="legend-target" />Titik kejadian</span>
      <span><i class="legend-fixed" />Aloptama tetap</span>
      <span><i class="legend-vaws" />VAWS (posisi estimasi)</span>
      <span class="legend-hint">{{ pickEnabled ? 'Mode menandai aktif: klik peta untuk menaruh titik' : 'Seret atau gulir untuk menggeser peta · Ctrl+gulir untuk memperbesar' }}</span>
    </div>
  </div>
</template>

<style>
/* Tidak scoped: ikon marker dibuat Leaflet di luar cakupan komponen. */
.nearest-map-wrap { position: relative; height: 100%; min-height: 520px; }
.nearest-map { position: absolute; inset: 0; }
.map-pick-button {
  position: absolute; z-index: 600; top: 12px; right: 12px;
  display: inline-flex; padding: 8px 12px; gap: 6px; align-items: center;
  color: var(--th-info-text, #0b3566); font-size: 12px; font-weight: 700;
  background: var(--th-surface-glass, rgba(255, 255, 255, 0.96)); border: 1px solid var(--line); border-radius: 8px; cursor: pointer;
  box-shadow: 0 6px 18px rgba(15, 23, 42, 0.18);
}
.map-pick-button:hover { border-color: #0b3566; }
.map-pick-button.aktif { color: #fff; background: #0b3566; border-color: #0b3566; }
.map-pick-button svg { width: 15px; height: 15px; }
.nearest-map-legend {
  position: absolute; z-index: 500; left: 12px; bottom: 12px;
  display: flex; max-width: calc(100% - 24px); padding: 8px 10px; gap: 6px 12px; flex-wrap: wrap;
  color: var(--th-text-2, #334155); font-size: 11px; font-weight: 700;
  background: var(--th-surface-glass, rgba(255, 255, 255, 0.95)); border: 1px solid var(--line); border-radius: 8px;
  box-shadow: 0 6px 18px rgba(15, 23, 42, 0.14);
}
.nearest-map-legend span { display: inline-flex; gap: 6px; align-items: center; }
.nearest-map-legend i { display: inline-block; width: 12px; height: 12px; border-radius: 999px; }
.nearest-map-legend .legend-target { background: #dc2626; box-shadow: 0 0 0 3px rgba(220, 38, 38, 0.25); }
.nearest-map-legend .legend-fixed { background: #0b3566; }
.nearest-map-legend .legend-vaws { background: #16a34a; border-radius: 3px; }
.nearest-map-legend .legend-hint { color: var(--muted); font-weight: 600; }
.nearest-marker { display: grid; place-items: center; }
.nearest-marker span {
  display: grid; width: 100%; height: 100%; place-items: center;
  color: #fff; font-size: 11px; font-weight: 800;
  border: 2px solid var(--th-surface, #fff); box-shadow: 0 4px 12px rgba(15, 23, 42, 0.35);
}
.nearest-fixed span { background: #0b3566; border-radius: 999px; }
.nearest-vaws span { background: #16a34a; border-radius: 7px; }
.nearest-target span { background: #dc2626; border-radius: 999px; animation: nearest-pulse 1.8s ease-out infinite; }
@keyframes nearest-pulse {
  0% { box-shadow: 0 0 0 0 rgba(220, 38, 38, 0.55); }
  100% { box-shadow: 0 0 0 18px rgba(220, 38, 38, 0); }
}
</style>
