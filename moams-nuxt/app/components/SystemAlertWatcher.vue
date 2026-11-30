<script setup lang="ts">
import { AlertTriangle, Bell, BellRing, CheckCircle2, MonitorUp, Volume2, VolumeX, X } from 'lucide-vue-next'
import { ALERT_POLL_MS, ALERT_REMIND_MS, ALERT_SOUND_REPEAT_MS, type SystemAlert, type SystemAlertsResponse } from '~~/shared/system-alerts'

/**
 * Pemantau alert sistem monitoring. Memeriksa /api/alerts tiap menit; bila ada
 * sumber data yang gagal atau berhenti masuk, membuka pop-up, membunyikan
 * alarm (diulang sampai ditandai sudah dilihat), dan mengirim notifikasi
 * desktop bila tab sedang tidak dibuka. Alert yang sudah ditandai diingatkan
 * lagi setelah 1 jam bila masalahnya belum selesai.
 */
const { user } = useAuthSession()
const aktif = computed(() => Boolean(user.value) && user.value?.role !== 'PUBLIC')

const response = ref<SystemAlertsResponse | null>(null)
const serverOffline = ref(false)
const gagalBeruntun = ref(0)
const popupOpen = ref(false)
const pulih = ref<string[]>([])
const soundOn = ref(true)
const audioSiap = ref(false)
const notifPermission = ref<'default' | 'granted' | 'denied' | 'unsupported'>('unsupported')
const acks = ref<Record<string, number>>({})
const sekarang = ref(Date.now())

const SERVER_ALERT: SystemAlert = {
  id: 'server:offline',
  source: 'Server MOAMS',
  severity: 'critical',
  title: 'Server MOAMS tidak dapat dihubungi',
  message: 'Peramban tidak mendapat jawaban dari server MOAMS pada dua pemeriksaan berturut-turut.',
  since: null,
  checks: [
    'Periksa koneksi internet/VPN (Tailscale) komputer ini.',
    'Periksa layanan di server: systemctl status moams, lalu journalctl -u moams.',
    'Periksa apakah PostgreSQL di server berjalan.'
  ]
}

// Waktu mulai offline menjadi bagian kunci, sehingga server yang mati lagi di
// lain waktu memicu alarm baru walau kejadian sebelumnya sudah ditandai.
const offlineSejak = ref<string | null>(null)
const alerts = computed<SystemAlert[]>(() => serverOffline.value
  ? [{ ...SERVER_ALERT, since: offlineSejak.value }, ...(response.value?.alerts || [])]
  : (response.value?.alerts || []))
const kunci = (alert: SystemAlert) => `${alert.id}|${alert.since || ''}`
const perluPerhatian = computed(() => alerts.value.filter((alert) => {
  const ack = acks.value[kunci(alert)]
  return !ack || sekarang.value - ack > ALERT_REMIND_MS
}))
const adaKritis = computed(() => alerts.value.some(alert => alert.severity === 'critical'))

function baca<T>(key: string, fallback: T): T {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) as T : fallback } catch { return fallback }
}
function simpan(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch {}
}

// ---------------------------------------------------------------- suara
let audio: AudioContext | null = null
function siapkanAudio() {
  try {
    audio ||= new (window.AudioContext || (window as any).webkitAudioContext)()
    if (audio.state === 'suspended') audio.resume()
    audioSiap.value = audio.state === 'running'
  } catch { audioSiap.value = false }
}
function nada(frekuensi: number, mulai: number, lama: number, volume = 0.22) {
  if (!audio) return
  const osc = audio.createOscillator()
  const gain = audio.createGain()
  osc.type = 'square'
  osc.frequency.value = frekuensi
  gain.gain.setValueAtTime(0.0001, mulai)
  gain.gain.exponentialRampToValueAtTime(volume, mulai + 0.02)
  gain.gain.exponentialRampToValueAtTime(0.0001, mulai + lama)
  osc.connect(gain).connect(audio.destination)
  osc.start(mulai)
  osc.stop(mulai + lama + 0.02)
}
function bunyikanAlarm() {
  if (!soundOn.value) return
  siapkanAudio()
  if (!audio || audio.state !== 'running') return
  const t = audio.currentTime + 0.05
  for (let i = 0; i < 3; i++) {
    nada(988, t + i * 0.5, 0.18)
    nada(740, t + i * 0.5 + 0.22, 0.18)
  }
}
function bunyikanPulih() {
  if (!soundOn.value) return
  siapkanAudio()
  if (!audio || audio.state !== 'running') return
  const t = audio.currentTime + 0.05
  nada(660, t, 0.15, 0.12)
  nada(990, t + 0.17, 0.25, 0.12)
}

// ---------------------------------------------------------------- notifikasi desktop
function notifikasiDesktop(daftar: SystemAlert[]) {
  if (notifPermission.value !== 'granted' || !document.hidden) return
  try {
    const n = new Notification(`MOAMS: ${daftar.length} alert monitoring`, {
      body: daftar.map(alert => `• ${alert.title}`).join('\n'),
      tag: 'moams-alert',
      requireInteraction: true
    })
    n.onclick = () => { window.focus(); popupOpen.value = true; n.close() }
  } catch {}
}
async function mintaIzinNotifikasi() {
  if (!('Notification' in window)) return
  notifPermission.value = await Notification.requestPermission() as any
}

// ---------------------------------------------------------------- pemeriksaan
let timerPeriksa: ReturnType<typeof setInterval> | undefined
let timerSuara: ReturnType<typeof setInterval> | undefined

async function periksa() {
  if (!aktif.value) return
  sekarang.value = Date.now()
  const sebelumnya = new Map(alerts.value.map(alert => [alert.id, alert]))
  try {
    response.value = await $fetch<SystemAlertsResponse>('/api/alerts', { timeout: 20000 })
    gagalBeruntun.value = 0
    serverOffline.value = false
    offlineSejak.value = null
  } catch (error: any) {
    // 401 berarti sesi habis, bukan server mati.
    if (error?.statusCode === 401 || error?.status === 401) return
    gagalBeruntun.value += 1
    if (gagalBeruntun.value === 1) offlineSejak.value = new Date().toISOString()
    if (gagalBeruntun.value >= 2) serverOffline.value = true
  }
  const kini = new Set(alerts.value.map(alert => alert.id))
  const selesai = [...sebelumnya.values()].filter(alert => !kini.has(alert.id))
  if (selesai.length) {
    pulih.value = selesai.map(alert => alert.title)
    bunyikanPulih()
    setTimeout(() => { pulih.value = [] }, 12000)
  }
  const baru = perluPerhatian.value.filter(alert => !sebelumnya.has(alert.id) || !popupOpen.value)
  if (perluPerhatian.value.length && baru.length) {
    popupOpen.value = true
    bunyikanAlarm()
    notifikasiDesktop(perluPerhatian.value)
  }
  if (!alerts.value.length) popupOpen.value = false
}

function tandaiDilihat() {
  const now = Date.now()
  const next = { ...acks.value }
  for (const alert of alerts.value) next[kunci(alert)] = now
  // Tanda untuk alert yang sudah selesai dibuang agar penyimpanan tidak membengkak.
  const aktifKini = new Set(alerts.value.map(kunci))
  for (const key of Object.keys(next)) if (!aktifKini.has(key) && now - (next[key] ?? 0) > 7 * 86400000) delete next[key]
  acks.value = next
  simpan('moams-alert-ack', next)
  popupOpen.value = false
}

function toggleSuara() {
  soundOn.value = !soundOn.value
  simpan('moams-alert-sound', soundOn.value)
  if (soundOn.value) { siapkanAudio(); bunyikanPulih() }
}

// Uji alarm dari Panel Admin: menampilkan pop-up contoh dan membunyikan suara.
const ujiAktif = ref(false)
const CONTOH: SystemAlert = {
  id: 'uji', source: 'Uji alarm', severity: 'critical', title: 'Uji alarm MOAMS',
  message: 'Ini hanya uji. Bila suara terdengar dan pop-up ini muncul, alert monitoring sudah berfungsi di komputer ini.',
  since: null, checks: ['Tidak ada yang perlu dicek. Tutup pop-up ini.']
}
function ujiAlarm() {
  siapkanAudio()
  ujiAktif.value = true
  popupOpen.value = true
  const lama = soundOn.value
  soundOn.value = true
  bunyikanAlarm()
  soundOn.value = lama
}
const tampil = computed(() => ujiAktif.value ? [CONTOH, ...alerts.value] : alerts.value)
function tutup() {
  if (ujiAktif.value && !alerts.value.length) { ujiAktif.value = false; popupOpen.value = false; return }
  ujiAktif.value = false
  tandaiDilihat()
}

function bukaPopup() {
  siapkanAudio()
  popupOpen.value = true
}

const formatWaktu = (iso?: string | null) => {
  if (!iso) return '-'
  const date = new Date(String(iso).replace(' ', 'T'))
  return Number.isFinite(date.getTime())
    ? `${new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' }).format(date)} WIB`
    : String(iso)
}

const buka = () => siapkanAudio()
onMounted(() => {
  acks.value = baca('moams-alert-ack', {})
  soundOn.value = baca('moams-alert-sound', true)
  notifPermission.value = 'Notification' in window ? Notification.permission as any : 'unsupported'
  // Peramban baru mengizinkan suara setelah ada interaksi pengguna.
  window.addEventListener('pointerdown', buka, { passive: true })
  window.addEventListener('keydown', buka)
  window.addEventListener('moams:uji-alarm', ujiAlarm)
  document.addEventListener('visibilitychange', onVisible)
  periksa()
  timerPeriksa = setInterval(periksa, ALERT_POLL_MS)
  // Alarm diulang selama pop-up terbuka dan alert belum ditandai.
  timerSuara = setInterval(() => {
    sekarang.value = Date.now()
    if (popupOpen.value && perluPerhatian.value.length) bunyikanAlarm()
  }, ALERT_SOUND_REPEAT_MS)
})
function onVisible() { if (!document.hidden) periksa() }
onBeforeUnmount(() => {
  clearInterval(timerPeriksa)
  clearInterval(timerSuara)
  window.removeEventListener('pointerdown', buka)
  window.removeEventListener('keydown', buka)
  window.removeEventListener('moams:uji-alarm', ujiAlarm)
  document.removeEventListener('visibilitychange', onVisible)
  audio?.close().catch(() => undefined)
})

// Judul tab ikut menandai alert agar terlihat dari tab lain.
useHead({
  titleTemplate: computed(() => perluPerhatian.value.length ? `(${perluPerhatian.value.length}) ⚠ %s` : '%s')
})
watch(aktif, (nilai) => { if (nilai) periksa(); else { response.value = null; popupOpen.value = false } })
</script>

<template>
  <div v-if="aktif" class="system-alert-watcher">
    <button
      class="icon-button alert-bell" :class="{ 'has-alert': alerts.length, critical: adaKritis }" type="button"
      :title="alerts.length ? `${alerts.length} alert monitoring` : 'Semua sumber data monitoring normal'" @click="bukaPopup"
    >
      <BellRing v-if="alerts.length" /><Bell v-else />
      <span v-if="alerts.length" class="alert-count">{{ alerts.length }}</span>
    </button>

    <Teleport to="body">
      <div v-if="pulih.length" class="alert-recovered" role="status">
        <CheckCircle2 /><div><strong>Pulih</strong><span v-for="item in pulih" :key="item">{{ item }}</span></div>
      </div>

      <div v-if="popupOpen" class="alert-modal-backdrop" @click.self="tutup">
        <section class="alert-modal" role="alertdialog" aria-modal="true" aria-labelledby="alert-modal-title">
          <header :class="{ normal: !tampil.length }">
            <AlertTriangle v-if="tampil.length" /><CheckCircle2 v-else />
            <div>
              <h2 id="alert-modal-title">{{ tampil.length ? `${tampil.length} Alert Monitoring` : 'Semua sumber data normal' }}</h2>
              <small>Diperiksa {{ formatWaktu(response?.checkedAt) }}</small>
            </div>
            <button class="icon-button" type="button" title="Tutup" @click="tutup"><X /></button>
          </header>

          <div class="alert-modal-body">
            <article v-for="alert in tampil" :key="alert.id" class="alert-item" :class="alert.severity">
              <div class="alert-item-head">
                <span class="alert-source">{{ alert.source }}</span>
                <strong>{{ alert.title }}</strong>
              </div>
              <p>{{ alert.message }}</p>
              <small v-if="alert.since">Data/sinkron terakhir: {{ formatWaktu(alert.since) }}</small>
              <div class="alert-checks">
                <span>Yang perlu dicek</span>
                <ol><li v-for="check in alert.checks" :key="check">{{ check }}</li></ol>
              </div>
            </article>

            <details class="alert-sources" :open="!tampil.length">
              <summary>Status semua sumber data</summary>
              <table>
                <thead><tr><th>Sumber</th><th>Status</th><th>Data terakhir</th><th>Keterangan</th></tr></thead>
                <tbody>
                  <tr v-for="source in response?.sources || []" :key="source.source">
                    <td>{{ source.label }}</td>
                    <td><span class="status-pill" :class="source.ok ? 'monitoring-ok' : 'monitoring-not-ok'">{{ source.ok ? 'OK' : 'Bermasalah' }}</span></td>
                    <td>{{ formatWaktu(source.lastDataAt) }}</td>
                    <td>{{ source.note || '-' }}</td>
                  </tr>
                </tbody>
              </table>
            </details>
          </div>

          <footer>
            <button class="button ghost" type="button" :title="soundOn ? 'Matikan suara alarm' : 'Nyalakan suara alarm'" @click="toggleSuara">
              <Volume2 v-if="soundOn" /><VolumeX v-else />{{ soundOn ? 'Suara aktif' : 'Suara mati' }}
            </button>
            <button v-if="notifPermission === 'default'" class="button ghost" type="button" @click="mintaIzinNotifikasi">
              <MonitorUp />Aktifkan notifikasi desktop
            </button>
            <span v-if="soundOn && !audioSiap" class="muted alert-sound-hint">Klik di mana saja pada halaman agar suara dapat berbunyi.</span>
            <button class="button primary" type="button" @click="tutup">{{ tampil.length ? 'Tandai sudah dilihat' : 'Tutup' }}</button>
          </footer>
        </section>
      </div>
    </Teleport>
  </div>
</template>
