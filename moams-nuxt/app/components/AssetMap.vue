<script setup lang="ts">
import { grupMonitoringAset } from '~~/shared/maws-awsm'
import type { LayerGroup, Map } from 'leaflet'

const props = defineProps<{
  assets: any[]
  height?: string
  selectedAsset?: any
  showDetailLinks?: boolean
  showPopups?: boolean
}>()

const mapElement = ref<HTMLElement | null>(null)
let L: typeof import('leaflet')
let map: Map | null = null
let layer: LayerGroup | null = null

const categoryColors: Record<string, string> = {
  // AWS Maritim (kategori MAWS, kode AWSM-) tetap diberi warna sendiri agar mudah dibedakan.
  AWS_MARITIM: '#00aeef',
  MAWS: '#005bac',
  VAWS: '#16a34a',
  HF_RADAR_ARRAY: '#dc2626',
  HF_RADAR_MONOPOLES: '#9f1239',
  TIDE_GAUGE: '#facc15',
  RADAR_MARITIM: '#7f1d1d',
  WAVE_BUOY: '#9333ea',
  MET_BUOY: '#a855f7'
}

function markerIcon(asset: any) {
  const color = categoryColors[grupMonitoringAset(asset)] || '#334155'
  const statusClass = asset.apiStatus === 'NOT OK'
    ? 'marker-not-ok'
    : asset.apiStatus === 'NO REPORT'
      ? 'marker-no-report'
      : 'marker-ok'
  // Aset yang secara administratif tidak aktif ditandai tersendiri, karena
  // status tersebut tidak selalu sejalan dengan status dari monitoring API.
  const adminClass = asset.status && asset.status !== 'ACTIVE' ? ' marker-asset-inactive' : ''
  // VAWS yang tidak mengirim data digambar di posisi terakhirnya, dengan tanda berbeda.
  const lastKnownClass = asset.positionIsLastKnown ? ' marker-last-known' : ''
  return L.divIcon({
    className: 'asset-marker',
    html: `<span class="${statusClass}${adminClass}${lastKnownClass}" style="background:${color}"></span>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9]
  })
}

function escapeHtml(value: unknown) {
  return String(value ?? '').replace(/[&<>'"]/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    "'": '&#39;',
    '"': '&quot;'
  })[character] || character)
}

function positionTime(asset: any) {
  if (!asset.positionTimestamp) return ''
  const date = new Date(asset.positionTimestamp)
  if (!Number.isFinite(date.getTime())) return escapeHtml(asset.positionTimestamp)
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Jakarta'
  }).format(date)
}

function renderMarkers() {
  if (!map || !layer || !L) return
  layer.clearLayers()
  const bounds: [number, number][] = []

  for (const asset of props.assets || []) {
    const latitude = Number(asset.latitude)
    const longitude = Number(asset.longitude)
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || (latitude === 0 && longitude === 0)) continue
    const marker = L.marker([latitude, longitude], { icon: markerIcon(asset), interactive: props.showPopups !== false })
    if (props.showPopups !== false) {
      // Dua hal berbeda yang sering tertukar: "Status Operasional" adalah status
      // administratif pada registry (diisi manual, sama dengan nama fieldnya di
      // form aset), sedangkan "Status" beserta "Performance" berasal dari sistem
      // monitoring. Keduanya diberi label tegas agar tidak dibaca keliru.
      const assetStatus = asset.statusLabel
        ? `<p>Status Operasional: ${escapeHtml(asset.statusLabel)}</p>`
        : ''
      const monitoringDetails = asset.monitoringSystem
        ? `<p>Status: ${escapeHtml(asset.apiStatus || asset.monitoringStatus || '-')} &middot; Performance ${escapeHtml(asset.availabilityPercent ?? '-')}%</p>
           ${asset.positionIsLastKnown
             ? `<p class="map-popup-last-known">Posisi terakhir sebelum berhenti mengirim data: ${positionTime(asset) || '-'}</p>`
             : asset.isMobile ? `<p>Posisi terakhir: ${positionTime(asset) || '-'}</p>` : ''}`
        : '<p>Status: Belum terhubung</p>'
      const detailLink = props.showDetailLinks !== false && (asset.assetId || asset.id)
        ? `<a href="/assets/${encodeURIComponent(asset.assetId || asset.id)}">Lihat detail aset</a>`
        : '<a href="/login">Masuk untuk melihat detail</a>'
      marker.bindPopup(`
        <div class="map-popup">
          <strong>${escapeHtml(asset.code)}</strong>
          <h3>${escapeHtml(asset.name)}</h3>
          <p>${escapeHtml(asset.categoryLabel || asset.category)} &middot; ${escapeHtml(asset.provinceLabel || asset.province)}</p>
          ${assetStatus}
          ${monitoringDetails}
          ${detailLink}
        </div>
      `)
    }
    marker.addTo(layer)
    bounds.push([latitude, longitude])
  }

  batasTitik = bounds
  pusatkan()
}

let batasTitik: [number, number][] = []
let pengamatUkuran: ResizeObserver | null = null
let diaturPengguna = false

/**
 * Jarak tepi tampilan dari panel yang menutupi peta (Dashboard: bilah filter di atas,
 * panel Status/Ringkasan di kiri, Top Issues di kanan, atau panel bawah di ponsel),
 * supaya titik aloptama tidak tersembunyi di balik panel.
 */
function jarakPanel() {
  const el = mapElement.value
  const shell = el?.closest('.dashboard-map-shell')
  const jarak = { kiri: 24, kanan: 24, atas: 24, bawah: 24 }
  if (!el || !shell) return jarak
  const peta = el.getBoundingClientRect()
  const ukur = (sel: string) => {
    const p = shell.querySelector(sel) as HTMLElement | null
    if (!p || !p.offsetParent) return null
    const r = p.getBoundingClientRect()
    return r.width && r.height ? r : null
  }
  const atas = ukur('.dashboard-commandbar')
  if (atas) jarak.atas = Math.max(jarak.atas, atas.bottom - peta.top + 16)
  const kiri = ukur('.map-dashboard-left-stack')
  const kanan = ukur('.dashboard-right-panel')
  // Panel samping hanya dihindari bila masih tersisa ruang peta yang cukup di tengah.
  const sisa = peta.width - (kiri ? kiri.right - peta.left : 0) - (kanan ? peta.right - kanan.left : 0)
  // Panel di samping (bukan lembar di bawah): bagian atasnya ada di separuh atas peta.
  const diSamping = (r: DOMRect | null) => !!r && r.top < peta.top + peta.height / 2
  if (sisa >= 260) {
    if (diSamping(kiri)) jarak.kiri = kiri!.right - peta.left + 16
    if (diSamping(kanan)) jarak.kanan = peta.right - kanan!.left + 16
  } else if (diSamping(kiri) && peta.width - (kiri!.right - peta.left) >= 220) {
    jarak.kiri = kiri!.right - peta.left + 16
  }
  // Ponsel: panel ringkasan berada di bawah peta.
  const bawah = ukur('.map-dashboard-overlays')
  if (bawah && bawah.top > peta.top + peta.height * 0.3 && bawah.top < peta.bottom - 40) jarak.bawah = peta.bottom - bawah.top + 16
  return jarak
}

function pusatkan(paksa = false) {
  if (!map || !L || !batasTitik.length) return
  if (diaturPengguna && !paksa) return
  if (batasTitik.length === 1) { map.setView(batasTitik[0]!, 9); return }
  const j = jarakPanel()
  map.fitBounds(batasTitik, { paddingTopLeft: [j.kiri, j.atas], paddingBottomRight: [j.kanan, j.bawah], maxZoom: 8 })
}

onMounted(async () => {
  if (!mapElement.value) return
  const leafletModule = await import('leaflet')
  L = leafletModule.default
  map = L.map(mapElement.value, {
    zoomControl: false,
    scrollWheelZoom: true,
    // Zoom bertahap seperempat level supaya tampilan awal pas mengisi ruang di antara panel.
    zoomSnap: 0.25,
    zoomDelta: 0.5
  }).setView([-2.5, 118], 5)
  L.control.zoom({ position: 'bottomleft' }).addTo(map)
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 18,
    attribution: '&copy; OpenStreetMap contributors'
  }).addTo(map)
  layer = L.layerGroup().addTo(map)
  requestAnimationFrame(() => {
    map?.invalidateSize()
    renderMarkers()
  })
  setTimeout(() => {
    map?.invalidateSize()
    renderMarkers()
  }, 250)
  map.on('dragstart', () => { diaturPengguna = true })
  map.on('zoomstart', (e: any) => { if (e?.originalEvent) diaturPengguna = true })
  mapElement.value.addEventListener('wheel', () => { diaturPengguna = true }, { passive: true })
  // Ukuran wadah berubah (layar diputar, panel muncul): hitung ulang supaya titik tetap tepat.
  pengamatUkuran = new ResizeObserver(() => { map?.invalidateSize({ pan: false }); pusatkan() })
  pengamatUkuran.observe(mapElement.value)
})

// Filter berubah: tampilkan ulang semua titik hasil filter.
watch(() => props.assets, () => { diaturPengguna = false; renderMarkers() }, { deep: true })

onBeforeUnmount(() => {
  pengamatUkuran?.disconnect()
  map?.remove()
  map = null
  layer = null
})
</script>

<template>
  <div ref="mapElement" class="asset-map" :style="{ minHeight: height || '610px' }" />
</template>
