<script setup lang="ts">
import type { GeoJSON as LGeoJSON, ImageOverlay, Layer, Map as LMap, TileLayer } from 'leaflet'
import { formatKoordinat } from '~~/shared/satelit'

/**
 * Peta produk (PRD 07 §4.4, 08 §3.1). Urutan lapisan dari bawah:
 *   data (overlay PNG Web Mercator) → arus (partikel/panah, kanvas) → daratan vektor
 *   (Natural Earth, garis pantai tegas). Daratan digambar di atas data sehingga data
 *   kasar tidak pernah "menabrak" darat. OSM hanya opsi.
 * Tampilan awal "cover": peta langsung terisi data, geser dibatasi ke domain.
 */
export type ModeArus = 'partikel' | 'panah' | 'mati'

const props = defineProps<{
  overlayUrl: string | null
  gridUrl: string | null
  vektorUrl?: string | null
  modeArus?: ModeArus
  referensiVektor?: number
  domain: [number, number, number, number]
  format: (v: number) => string
  petaDasarUrl?: string | null
  tutupDarat?: boolean
}>()
const emit = defineEmits<{ kursor: [nilai: number | null] }>()

const el = ref<HTMLElement | null>(null)
const { muat, nilai, didukung, galat: galatGrid } = useSatelitGrid()
const opasitas = ref(0.95)
const pakaiOsm = ref(false)
const sedangMuat = ref(false)
const tooltip = reactive({ tampil: false, x: 0, y: 0, nilai: '', koordinat: '' })

let L: typeof import('leaflet')
let map: LMap | null = null
let overlay: ImageOverlay | null = null
let darat: LGeoJSON | null = null
let osm: TileLayer | null = null
let lapisanArus: (Layer & { setData: (d: Medan | null) => void; setMode: (m: ModeArus) => void }) | null = null
const gambarSiap = new Map<string, Promise<void>>()

function batas(): [[number, number], [number, number]] {
  const [lon0, lon1, lat0, lat1] = props.domain
  return [[lat0, lon0], [lat1, lon1]]
}

/** Preload & decode gambar agar pergantian frame tidak berkedip (FE-06). */
function siapkan(url: string): Promise<void> {
  let janji = gambarSiap.get(url)
  if (!janji) {
    const img = new Image()
    img.src = url
    janji = img.decode().catch(() => {})
    gambarSiap.set(url, janji)
    if (gambarSiap.size > 12) gambarSiap.delete(gambarSiap.keys().next().value!)
  }
  return janji
}
defineExpose({ siapkan })

async function gantiOverlay() {
  if (!map) return
  const url = props.overlayUrl
  if (!url) {
    overlay?.remove()
    overlay = null
    return
  }
  sedangMuat.value = true
  await siapkan(url)
  if (url !== props.overlayUrl || !map) return
  if (!overlay) overlay = L.imageOverlay(url, batas(), { opacity: opasitas.value, interactive: false, className: 'satelit-overlay', pane: 'satelitData' }).addTo(map)
  else overlay.setUrl(url)
  sedangMuat.value = false
}

// ------------------------------------------------------------------ tampilan awal "cover"
function aturTampilanAwal() {
  if (!map) return
  const b = L.latLngBounds(batas())
  map.setMinZoom(0)
  // inside=true: zoom terkecil yang membuat seluruh layar berada di dalam domain data.
  const zoom = map.getBoundsZoom(b, true)
  map.setMinZoom(zoom)
  map.setMaxBounds(b)
  map.setView(b.getCenter(), zoom, { animate: false })
}

// ------------------------------------------------------------------ daratan & OSM
async function aturDarat() {
  if (!map || !props.petaDasarUrl || darat) return
  try {
    const data = JSON.parse(new TextDecoder().decode(await ambilBerkasGz(props.petaDasarUrl)))
    darat = L.geoJSON(data, {
      pane: 'satelitDarat',
      renderer: L.canvas({ pane: 'satelitDarat', padding: 0.5 }) as any,
      interactive: false,
      style: () => gayaDarat()
    } as any).addTo(map)
  } catch { /* peta tetap berfungsi tanpa lapisan daratan */ }
}
function gayaDarat() {
  // Produk yang berlaku di darat (OLR) hanya diberi garis pantai, tanpa isi.
  const isi = props.tutupDarat !== false && !pakaiOsm.value
  // Tema gelap: daratan abu tua dan garis pantai terang agar kontras dengan data.
  const gelap = import.meta.client && document.documentElement.dataset.theme === 'dark'
  return { color: gelap ? '#cbd5e1' : '#111827', weight: 1.3, opacity: 1, fillColor: gelap ? '#1f2937' : '#eef1f5', fillOpacity: isi ? 1 : 0 }
}
function gantiTemaDarat() { darat?.setStyle(gayaDarat()) }
onMounted(() => window.addEventListener('moams-tema', gantiTemaDarat))
onBeforeUnmount(() => window.removeEventListener('moams-tema', gantiTemaDarat))
watch([pakaiOsm, () => props.tutupDarat], () => {
  darat?.setStyle(gayaDarat())
  if (!map) return
  if (pakaiOsm.value && !osm) {
    osm = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18, opacity: 0.85, attribution: '&copy; OpenStreetMap contributors', pane: 'satelitOsm'
    } as any).addTo(map)
  } else if (!pakaiOsm.value && osm) {
    osm.remove()
    osm = null
  }
})

// ------------------------------------------------------------------ medan arus
interface Medan { lon0: number; lat0: number; d: number; nx: number; ny: number; u: Float32Array; v: Float32Array; referensi: number }

function bangunMedan(data: any): Medan | null {
  // Tiap titik: [lon, lat, u, v].
  const titik: [number, number, number, number][] = data?.titik || []
  if (!titik.length) return null
  const d = data.jarak
  let lon0 = Infinity, lat0 = Infinity, lon1 = -Infinity, lat1 = -Infinity
  for (const [lo, la] of titik) { lon0 = Math.min(lon0, lo); lat0 = Math.min(lat0, la); lon1 = Math.max(lon1, lo); lat1 = Math.max(lat1, la) }
  const nx = Math.round((lon1 - lon0) / d) + 1
  const ny = Math.round((lat1 - lat0) / d) + 1
  const u = new Float32Array(nx * ny).fill(NaN)
  const v = new Float32Array(nx * ny).fill(NaN)
  for (const [lo, la, uu, vv] of titik) {
    const k = Math.round((la - lat0) / d) * nx + Math.round((lo - lon0) / d)
    u[k] = uu; v[k] = vv
  }
  return { lon0, lat0, d, nx, ny, u, v, referensi: data.referensi || 0.3 }
}

/** Bilinear; sel di tepi pantai memakai tetangga yang valid. Null di darat/luar medan. */
function sampelArus(m: Medan, lon: number, lat: number): [number, number] | null {
  const fx = (lon - m.lon0) / m.d, fy = (lat - m.lat0) / m.d
  const i0 = Math.floor(fx), j0 = Math.floor(fy)
  if (i0 < 0 || j0 < 0 || i0 >= m.nx - 1 || j0 >= m.ny - 1) return null
  const wx = fx - i0, wy = fy - j0
  let su = 0, sv = 0, sw = 0
  for (const [di, dj, w] of [[0, 0, (1 - wx) * (1 - wy)], [1, 0, wx * (1 - wy)], [0, 1, (1 - wx) * wy], [1, 1, wx * wy]] as const) {
    const k = (j0 + dj) * m.nx + i0 + di
    const uu = m.u[k] ?? NaN
    const vv = m.v[k] ?? NaN
    if (Number.isFinite(uu) && Number.isFinite(vv) && w > 0) { su += uu * w; sv += vv * w; sw += w }
  }
  if (sw < 0.5) return null
  return [su / sw, sv / sw]
}

function buatLapisanArus() {
  const Kelas = (L.Layer as any).extend({
    onAdd(this: any, m: LMap) {
      this._map = m
      this._canvas = L.DomUtil.create('canvas', 'satelit-vektor')
      m.getPane('satelitArus')!.appendChild(this._canvas)
      m.on('movestart zoomstart', this._jeda, this)
      m.on('moveend zoomend resize', this._mulai, this)
      this._mulai()
    },
    onRemove(this: any, m: LMap) {
      m.off('movestart zoomstart', this._jeda, this)
      m.off('moveend zoomend resize', this._mulai, this)
      this._jeda()
      this._canvas.remove()
    },
    setData(this: any, medan: Medan | null) { this._medan = medan; if (this._map) this._mulai() },
    setMode(this: any, mode: ModeArus) { this._mode = mode; if (this._map) this._mulai() },
    _siapkanKanvas(this: any) {
      const m: LMap = this._map
      const ukuran = m.getSize()
      L.DomUtil.setPosition(this._canvas, m.containerPointToLayerPoint([0, 0]))
      const r = window.devicePixelRatio || 1
      this._canvas.width = ukuran.x * r
      this._canvas.height = ukuran.y * r
      this._canvas.style.width = `${ukuran.x}px`
      this._canvas.style.height = `${ukuran.y}px`
      const ctx = this._canvas.getContext('2d')!
      ctx.setTransform(r, 0, 0, r, 0, 0)
      ctx.clearRect(0, 0, ukuran.x, ukuran.y)
      return { ctx, ukuran }
    },
    _jeda(this: any) {
      cancelAnimationFrame(this._raf)
      this._raf = 0
      const ctx = this._canvas?.getContext('2d')
      ctx?.clearRect(0, 0, this._canvas.width, this._canvas.height)
    },
    _mulai(this: any) {
      this._jeda()
      if (!this._medan) return
      if (this._mode === 'panah') this._panah()
      else if (this._mode === 'partikel') this._partikel()
    },
    _panah(this: any) {
      const m: LMap = this._map
      const medan: Medan = this._medan
      const { ctx, ukuran } = this._siapkanKanvas()
      const JARAK = 36                                     // px antarpanah, berapa pun zoom-nya
      ctx.lineCap = 'round'; ctx.lineJoin = 'round'
      for (let y = JARAK / 2; y < ukuran.y; y += JARAK) {
        for (let x = JARAK / 2; x < ukuran.x; x += JARAK) {
          const ll = m.containerPointToLatLng([x, y])
          const uv = sampelArus(medan, ll.lng, ll.lat)
          if (!uv) continue
          const kec = Math.hypot(uv[0], uv[1])
          if (kec < 1e-4) continue
          const pj = 6 + Math.min(kec / medan.referensi, 1.5) * 12      // 18 px = kecepatan referensi
          const ux = uv[0] / kec, uy = -uv[1] / kec
          const x0 = x - ux * pj / 2, y0 = y - uy * pj / 2, x1 = x + ux * pj / 2, y1 = y + uy * pj / 2
          for (const [warna, tebal] of [['rgba(255,255,255,0.65)', 2.4], ['#111827', 1.1]] as const) {
            ctx.strokeStyle = warna; ctx.lineWidth = tebal
            ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1)
            const s = Math.atan2(uy, ux)
            ctx.moveTo(x1 - 4 * Math.cos(s - 0.55), y1 - 4 * Math.sin(s - 0.55)); ctx.lineTo(x1, y1)
            ctx.lineTo(x1 - 4 * Math.cos(s + 0.55), y1 - 4 * Math.sin(s + 0.55))
            ctx.stroke()
          }
        }
      }
    },
    _partikel(this: any) {
      const m: LMap = this._map
      const medan: Medan = this._medan
      const { ctx, ukuran } = this._siapkanKanvas()
      const jumlah = Math.round(Math.min(5000, Math.max(800, (ukuran.x * ukuran.y) / 110)))
      const b = m.getBounds()
      // Kecepatan layar: 1 m/s ≈ 2,2 px per frame, berapa pun zoom-nya.
      const pxPerDerajat = (256 * Math.pow(2, m.getZoom())) / 360
      const f = 2.2
      const lahir = (p: any) => {
        for (let coba = 0; coba < 20; coba++) {
          const lat = b.getSouth() + Math.random() * (b.getNorth() - b.getSouth())
          const lon = b.getWest() + Math.random() * (b.getEast() - b.getWest())
          if (sampelArus(medan, lon, lat)) {
            const t = m.latLngToContainerPoint([lat, lon])
            p.lon = lon; p.lat = lat; p.x = t.x; p.y = t.y
            p.umur = 0; p.batas = 40 + Math.random() * 60
            return
          }
        }
        p.umur = p.batas = 0
      }
      const partikel = Array.from({ length: jumlah }, () => { const p: any = {}; lahir(p); p.umur = Math.random() * p.batas; return p })
      const langkah = () => {
        // Jejak memudar: sisa frame sebelumnya dikalikan alpha.
        ctx.globalCompositeOperation = 'destination-in'
        ctx.fillStyle = 'rgba(0,0,0,0.92)'
        ctx.fillRect(0, 0, ukuran.x, ukuran.y)
        ctx.globalCompositeOperation = 'source-over'
        ctx.strokeStyle = 'rgba(255,255,255,0.9)'
        ctx.lineWidth = 1.2
        ctx.lineCap = 'round'
        ctx.beginPath()
        for (const p of partikel) {
          const uv = p.umur < p.batas ? sampelArus(medan, p.lon, p.lat) : null
          if (!uv) { lahir(p); continue }
          const nx = p.x + uv[0] * f, ny = p.y - uv[1] * f
          ctx.moveTo(p.x, p.y); ctx.lineTo(nx, ny)
          p.x = nx; p.y = ny
          p.lon += (uv[0] * f) / pxPerDerajat
          p.lat += (uv[1] * f * Math.cos(p.lat * Math.PI / 180)) / pxPerDerajat
          p.umur++
        }
        ctx.stroke()
        this._raf = document.hidden ? 0 : requestAnimationFrame(langkah)
        if (document.hidden) document.addEventListener('visibilitychange', () => this._mulai(), { once: true })
      }
      this._raf = requestAnimationFrame(langkah)
    }
  })
  return new Kelas()
}

async function aturArus() {
  if (!map) return
  const mode = props.modeArus || 'mati'
  if (mode === 'mati' || !props.vektorUrl) {
    lapisanArus?.remove()
    return
  }
  try {
    const medan = bangunMedan(JSON.parse(new TextDecoder().decode(await ambilBerkasGz(props.vektorUrl))))
    if (!lapisanArus) lapisanArus = buatLapisanArus()
    lapisanArus!.setMode(mode)
    lapisanArus!.setData(medan)
    if (!map.hasLayer(lapisanArus!)) lapisanArus!.addTo(map)
  } catch {
    lapisanArus?.remove()
  }
}

// ------------------------------------------------------------------ tooltip nilai
let rafKursor = 0
function tampilkanNilai(lat: number, lon: number, x: number, y: number) {
  const v = nilai(lat, lon)
  tooltip.tampil = true
  tooltip.x = x
  tooltip.y = y
  tooltip.koordinat = formatKoordinat(lat, lon)
  tooltip.nilai = v === null
    ? (didukung && !galatGrid.value ? 'Tidak ada data' : 'Nilai titik tidak tersedia')
    : props.format(v)
  emit('kursor', v)
}

let pengamatUkuran: ResizeObserver | null = null
onMounted(async () => {
  if (!el.value) return
  L = (await import('leaflet')).default
  const peta = L.map(el.value, {
    zoomControl: false,
    zoomSnap: 0.1,
    zoomDelta: 0.5,
    maxZoom: 10,
    maxBoundsViscosity: 1,
    attributionControl: true
  })
  map = peta
  peta.attributionControl.setPrefix(false)
  peta.attributionControl.addAttribution('Garis pantai © Natural Earth')
  peta.createPane('satelitOsm').style.zIndex = '200'
  peta.createPane('satelitData').style.zIndex = '400'
  peta.createPane('satelitArus').style.zIndex = '420'
  peta.createPane('satelitDarat').style.zIndex = '450'
  for (const nama of ['satelitArus', 'satelitDarat']) peta.getPane(nama)!.style.pointerEvents = 'none'
  L.control.zoom({ position: 'bottomleft' }).addTo(peta)
  aturTampilanAwal()
  peta.on('mousemove', (e: any) => {
    cancelAnimationFrame(rafKursor)
    rafKursor = requestAnimationFrame(() => tampilkanNilai(e.latlng.lat, e.latlng.lng, e.containerPoint.x, e.containerPoint.y))
  })
  peta.on('click', (e: any) => tampilkanNilai(e.latlng.lat, e.latlng.lng, e.containerPoint.x, e.containerPoint.y))
  peta.on('mouseout', () => {
    tooltip.tampil = false
    emit('kursor', null)
  })
  pengamatUkuran = new ResizeObserver(() => { map?.invalidateSize(); aturTampilanAwal() })
  pengamatUkuran.observe(el.value)
  await Promise.all([gantiOverlay(), aturDarat()])
  muat(props.gridUrl)
  aturArus()
})

watch(() => props.overlayUrl, gantiOverlay)
watch(() => props.gridUrl, url => muat(url))
watch(() => [props.vektorUrl, props.modeArus], aturArus)
watch(() => props.petaDasarUrl, aturDarat)
watch(opasitas, v => overlay?.setOpacity(v))

onBeforeUnmount(() => {
  cancelAnimationFrame(rafKursor)
  pengamatUkuran?.disconnect()
  lapisanArus?.remove()
  map?.remove()            // FE-10
  map = null
})
</script>

<template>
  <div class="satelit-peta">
    <div ref="el" class="satelit-peta-leaflet" />
    <div
      v-if="tooltip.tampil" class="satelit-tooltip"
      :style="{ left: `${tooltip.x + 14}px`, top: `${tooltip.y + 14}px` }"
    >
      <strong>{{ tooltip.nilai }}</strong>
      <small>{{ tooltip.koordinat }}</small>
    </div>
    <div v-if="modeArus === 'panah' && vektorUrl" class="satelit-legenda-vektor">
      <!-- Panah 18 px = kecepatan referensi, sama dengan skala panah di peta -->
      <svg width="22" height="10" aria-hidden="true"><line x1="2" y1="5" x2="20" y2="5" stroke="#111827" stroke-width="1.1" stroke-linecap="round" /><path d="M16.5 2 L20 5 L16.5 8" fill="none" stroke="#111827" stroke-width="1.1" stroke-linecap="round" /></svg>
      <span>{{ new Intl.NumberFormat('id-ID').format(referensiVektor || 0.3) }} m/s</span>
    </div>
    <div v-else-if="modeArus === 'partikel' && vektorUrl" class="satelit-legenda-vektor">
      <span>Animasi arus geostrofik · makin cepat partikel, makin kuat arus</span>
    </div>
    <div class="satelit-opasitas">
      <label>
        <span>Opasitas</span>
        <input v-model.number="opasitas" type="range" min="0.2" max="1" step="0.05" aria-label="Opasitas lapisan produk" />
      </label>
      <label class="satelit-saklar"><input v-model="pakaiOsm" type="checkbox" />Peta OSM</label>
    </div>
    <span v-if="sedangMuat" class="satelit-memuat">Memuat…</span>
  </div>
</template>
