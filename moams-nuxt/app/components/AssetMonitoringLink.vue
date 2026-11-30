<script setup lang="ts">
import { AlertTriangle, CheckCircle2, Link2, Lock, Search, Unlink, Wand2 } from 'lucide-vue-next'
import { monitoringSystemLabel } from '~~/shared/monitoring-systems'

/**
 * Tab Koneksi Monitoring pada formulir aset.
 *
 * Status aset tidak pernah diisi manual: status datang dari API monitoring.
 * Yang ditentukan di sini hanya stasiun API mana yang merupakan aset ini.
 * Bila dikosongkan, MOAMS mencocokkan otomatis dari kategori dan nama aset;
 * bila nama di API berbeda sama sekali (misalnya aset "Cilegon" dan stasiun
 * "Ciwandan"), stasiun dipilih dari saran atau pencarian.
 */
const props = defineProps<{ form: Record<string, any>; assetId?: string }>()

interface Station {
  system: string
  stationName: string
  status: string
  rawStatus: string
  availabilityPercent: number
  usedBy: Array<{ id: string; code: string; name: string }>
}
interface MatchResult {
  snapshotDate: string | null
  expectedSystem: string | null
  current: Station | null
  method: 'manual' | 'otomatis' | null
  missingManual: { system: string; stationName: string } | null
  suggestions: Array<Station & { score: number; reasons: string[] }>
  stations: Station[]
}

const hasil = ref<MatchResult | null>(null)
const memuat = ref(false)
const gagal = ref('')
const pencarianTerbuka = ref(false)
const kataCari = ref('')
const hanyaSistemIni = ref(true)

const isian = computed(() => ({
  assetId: props.assetId || '',
  code: props.form.code || '',
  category: props.form.category || '',
  name: props.form.name || '',
  siteName: props.form.siteName || '',
  regency: props.form.regency || '',
  monitoringSystem: props.form.monitoringSystem || '',
  monitoringStationName: props.form.monitoringStationName || ''
}))

let urutan = 0
let tunda: ReturnType<typeof setTimeout> | undefined
async function periksa() {
  const nomor = ++urutan
  memuat.value = true
  gagal.value = ''
  try {
    const jawaban = await $fetch<MatchResult>('/api/monitoring/match', { method: 'POST', body: isian.value })
    // Jawaban lama yang datang terlambat tidak boleh menimpa yang baru.
    if (nomor === urutan) hasil.value = jawaban
  } catch (error: any) {
    if (nomor === urutan) gagal.value = error?.data?.statusMessage || 'Status koneksi tidak dapat diperiksa.'
  } finally {
    if (nomor === urutan) memuat.value = false
  }
}

onMounted(periksa)
// Nama dan kategori memengaruhi pencocokan otomatis, jadi diperiksa ulang
// saat diubah, dengan jeda agar tidak memanggil server di setiap ketukan.
watch(isian, () => {
  if (tunda) clearTimeout(tunda)
  tunda = setTimeout(periksa, 350)
}, { deep: true })

const keadaan = computed(() => {
  const r = hasil.value
  if (!r) return 'memuat'
  if (r.current && r.method === 'manual') return 'manual'
  if (r.current) return 'otomatis'
  if (r.missingManual) return 'hilang'
  return 'belum'
})

function tautkan(station: Pick<Station, 'system' | 'stationName'>) {
  props.form.monitoringSystem = station.system
  props.form.monitoringStationName = station.stationName
  pencarianTerbuka.value = false
  kataCari.value = ''
}

function lepas() {
  props.form.monitoringSystem = ''
  props.form.monitoringStationName = ''
}

const kelasStatus = (raw?: string) => ({ OK: 'monitoring-ok', WARNING: 'monitoring-warning' } as Record<string, string>)[String(raw)] || 'monitoring-not-ok'

const daftarCari = computed(() => {
  const r = hasil.value
  if (!r) return []
  const kata = kataCari.value.trim().toLowerCase()
  return r.stations
    .filter(item => !hanyaSistemIni.value || !r.expectedSystem || item.system === r.expectedSystem)
    .filter(item => !kata || item.stationName.toLowerCase().includes(kata) || monitoringSystemLabel(item.system).toLowerCase().includes(kata))
    // Stasiun yang belum dipakai aset mana pun ditampilkan lebih dulu.
    .sort((a, b) => Number(a.usedBy.length > 0) - Number(b.usedBy.length > 0) || a.stationName.localeCompare(b.stationName, 'id'))
    .slice(0, 60)
})
const jumlahBebas = computed(() => (hasil.value?.stations || [])
  .filter(item => (!hasil.value?.expectedSystem || item.system === hasil.value.expectedSystem) && !item.usedBy.length).length)

const perluSaran = computed(() => keadaan.value === 'belum' || keadaan.value === 'hilang')
</script>

<template>
  <div class="monitoring-link">
    <p class="monitoring-link-intro">
      Status aset diambil otomatis dari API monitoring. Di sini Anda cukup memastikan aset ini terhubung ke stasiun API yang benar.
    </p>

    <p v-if="gagal" class="alert">{{ gagal }}</p>

    <!-- Keadaan koneksi -->
    <div class="link-card" :class="`link-${keadaan}`" data-test="link-status">
      <template v-if="keadaan === 'memuat'">
        <div class="skel-halaman" role="status" aria-label="Memeriksa koneksi ke API monitoring">
          <div class="skel-tombol"><SkeletonBlok w="22px" h="22px" r="50%" /><SkeletonBlok w="260px" h="16px" /></div>
          <SkeletonBlok w="80%" h="12px" />
          <SkeletonBlok w="60%" h="12px" />
        </div>
      </template>

      <template v-else-if="keadaan === 'manual' || keadaan === 'otomatis'">
        <div class="link-card-head">
          <CheckCircle2 class="link-icon" />
          <div>
            <strong>Terhubung ke {{ hasil!.current!.stationName }}</strong>
            <span>{{ monitoringSystemLabel(hasil!.current!.system) }} · {{ keadaan === 'manual' ? 'dipilih manual' : 'dicocokkan otomatis dari kategori dan nama aset' }}</span>
          </div>
          <span class="status-pill" :class="kelasStatus(hasil!.current!.rawStatus)">{{ hasil!.current!.rawStatus }}</span>
        </div>
        <p class="link-meta">
          Performance {{ hasil!.current!.availabilityPercent }}% pada laporan {{ hasil!.snapshotDate || '-' }}.
          <template v-if="hasil!.current!.usedBy.length">
            Stasiun ini juga dipakai {{ hasil!.current!.usedBy.map(item => item.code).join(', ') }}.
          </template>
        </p>
        <div class="link-actions">
          <button v-if="keadaan === 'otomatis'" type="button" class="button ghost" @click="tautkan(hasil!.current!)">
            <Lock /> Kunci pilihan ini
          </button>
          <button type="button" class="button ghost" @click="pencarianTerbuka = !pencarianTerbuka">
            <Search /> Pilih stasiun lain
          </button>
          <button v-if="keadaan === 'manual'" type="button" class="button ghost" @click="lepas">
            <Unlink /> Lepas pilihan manual
          </button>
        </div>
        <small v-if="keadaan === 'otomatis'" class="muted">Kunci pilihan agar tautan tetap sama walaupun nama aset nanti diubah.</small>
        <small v-else class="muted">Bila dilepas, MOAMS kembali mencocokkan otomatis dari kategori dan nama aset.</small>
      </template>

      <template v-else-if="keadaan === 'hilang'">
        <div class="link-card-head">
          <AlertTriangle class="link-icon" />
          <div>
            <strong>Stasiun yang dipilih tidak ada di API</strong>
            <span>{{ hasil!.missingManual!.stationName }} ({{ monitoringSystemLabel(hasil!.missingManual!.system) }}) tidak ditemukan pada laporan {{ hasil!.snapshotDate || '-' }}.</span>
          </div>
          <span class="status-pill monitoring-tidak-ada-di-api">TIDAK ADA DI API</span>
        </div>
        <p class="link-meta">Kemungkinan stasiun sudah tidak dipantau atau namanya berubah. Pilih stasiun penggantinya, atau hapus pilihan bila memang tidak ada.</p>
        <div class="link-actions">
          <button type="button" class="button ghost" @click="lepas"><Unlink /> Hapus pilihan</button>
        </div>
      </template>

      <template v-else>
        <div class="link-card-head">
          <Link2 class="link-icon" />
          <div>
            <strong>Belum terhubung ke API monitoring</strong>
            <span>Tidak ada stasiun {{ hasil!.expectedSystem ? monitoringSystemLabel(hasil!.expectedSystem) : '' }} yang namanya cocok dengan aset ini.</span>
          </div>
          <span class="status-pill monitoring-tidak-ada-di-api">BELUM TERHUBUNG</span>
        </div>
        <p class="link-meta">Selama belum terhubung, aset ini tampil sebagai <b>TIDAK ADA DI API</b> di Dashboard. Pilih stasiunnya dari saran atau cari manual di bawah.</p>
      </template>
    </div>

    <!-- Saran -->
    <section v-if="perluSaran && hasil" class="link-suggestions">
      <h4><Wand2 /> Saran stasiun</h4>
      <ul v-if="hasil.suggestions.length">
        <li v-for="item in hasil.suggestions" :key="`${item.system}:${item.stationName}`">
          <div>
            <strong>{{ item.stationName }}</strong>
            <span class="muted">{{ monitoringSystemLabel(item.system) }} · {{ item.usedBy.length ? `dipakai ${item.usedBy.map(u => u.code).join(', ')}` : 'belum dipakai aset lain' }}</span>
            <span class="link-reasons"><em v-for="reason in item.reasons" :key="reason">{{ reason }}</em></span>
          </div>
          <span class="status-pill" :class="kelasStatus(item.rawStatus)">{{ item.rawStatus }}</span>
          <button type="button" class="button primary" @click="tautkan(item)">Tautkan</button>
        </li>
      </ul>
      <p v-else class="muted">Tidak ada saran. Gunakan pencarian di bawah.</p>
    </section>

    <!-- Pencarian -->
    <section v-if="hasil && (perluSaran || pencarianTerbuka)" class="link-search">
      <div class="link-search-head">
        <h4><Search /> Cari stasiun</h4>
        <label v-if="hasil.expectedSystem" class="link-filter">
          <input v-model="hanyaSistemIni" type="checkbox" />
          <span>Hanya {{ monitoringSystemLabel(hasil.expectedSystem) }}</span>
        </label>
      </div>
      <input v-model="kataCari" type="search" placeholder="Ketik nama stasiun, misalnya Ciwandan" aria-label="Cari stasiun API" />
      <p class="muted link-hint">
        Nama di API bisa berbeda dengan nama aset. Stasiun yang belum dipakai aset mana pun tampil paling atas<template v-if="jumlahBebas"> ({{ jumlahBebas }} stasiun)</template>.
      </p>
      <ul class="link-search-list">
        <li v-for="item in daftarCari" :key="`${item.system}:${item.stationName}`" :class="{ bebas: !item.usedBy.length }">
          <div>
            <strong>{{ item.stationName }}</strong>
            <span class="muted">{{ monitoringSystemLabel(item.system) }} · {{ item.usedBy.length ? `dipakai ${item.usedBy.map(u => u.code).join(', ')}` : 'belum dipakai aset lain' }}</span>
          </div>
          <span class="status-pill" :class="kelasStatus(item.rawStatus)">{{ item.rawStatus }}</span>
          <button type="button" class="button ghost" @click="tautkan(item)">Pilih</button>
        </li>
        <li v-if="!daftarCari.length" class="muted">Tidak ada stasiun yang cocok.</li>
      </ul>
    </section>

    <p v-if="memuat && hasil" class="muted link-refresh">Memperbarui...</p>
    <p class="muted link-save-note">Perubahan tautan baru berlaku setelah aset disimpan.</p>
  </div>
</template>

<style scoped>
.monitoring-link { display: grid; gap: 14px; }
.monitoring-link-intro { margin: 0; color: var(--th-text-2, #334155); line-height: 1.5; }
.link-card { border: 1px solid var(--line); border-left-width: 4px; border-radius: 10px; padding: 14px 16px; display: grid; gap: 10px; background: var(--th-surface, #fff); }
.link-manual, .link-otomatis { border-left-color: var(--ok); background: var(--th-surface-2, #f7fef9); }
.link-hilang { border-left-color: #d97706; background: var(--th-tint-warn, #fffbeb); }
.link-belum { border-left-color: #94a3b8; background: var(--th-surface-2, #f8fafc); }
.link-card-head { display: grid; grid-template-columns: auto 1fr auto; gap: 10px; align-items: start; }
.link-card-head > div { display: grid; gap: 2px; }
.link-card-head strong { font-size: 15px; }
.link-card-head span:not(.status-pill) { color: var(--muted); font-size: 13px; }
.link-icon { width: 22px; height: 22px; margin-top: 1px; }
.link-manual .link-icon, .link-otomatis .link-icon { color: var(--ok); }
.link-hilang .link-icon { color: #d97706; }
.link-belum .link-icon { color: var(--th-muted, #64748b); }
.link-meta { margin: 0; font-size: 13px; color: var(--th-text-2, #334155); line-height: 1.5; }
.link-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.link-actions .button { display: inline-flex; align-items: center; gap: 6px; padding: 7px 12px; font-size: 13px; }
.link-actions svg { width: 15px; height: 15px; }
.link-suggestions, .link-search { display: grid; gap: 8px; }
.link-suggestions h4, .link-search h4 { margin: 0; display: flex; align-items: center; gap: 6px; font-size: 14px; }
.link-suggestions h4 svg, .link-search h4 svg { width: 16px; height: 16px; color: var(--primary); }
.link-suggestions ul, .link-search-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.link-suggestions li, .link-search-list li { display: grid; grid-template-columns: 1fr auto auto; gap: 10px; align-items: center; padding: 10px 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--th-surface, #fff); }
.link-suggestions li { border-color: var(--th-tint-info-line, #bfdbfe); background: var(--th-surface-2, #f8fbff); }
.link-suggestions li > div, .link-search-list li > div { display: grid; gap: 2px; min-width: 0; }
.link-suggestions li span.muted, .link-search-list li span.muted { font-size: 12px; }
.link-reasons { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 2px; }
.link-reasons em { font-style: normal; font-size: 11px; font-weight: 600; background: var(--th-tint-info, #e0f2fe); color: var(--th-info-text, #075985); border-radius: 999px; padding: 1px 8px; }
.link-search-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px; }
.link-filter { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; }
.link-filter input { width: auto; }
.link-hint { margin: 0; font-size: 12.5px; }
.link-search-list { max-height: 320px; overflow-y: auto; }
.link-search-list li.bebas { border-color: var(--th-tint-warn-line, #fcd34d); background: var(--th-surface-2, #fffdf5); }
.link-search-list li .button { padding: 6px 12px; font-size: 13px; }
.link-refresh, .link-save-note { margin: 0; font-size: 12.5px; }
@media (max-width: 640px) {
  .link-card-head { grid-template-columns: auto 1fr; }
  .link-card-head .status-pill { grid-column: 2; justify-self: start; }
  .link-suggestions li, .link-search-list li { grid-template-columns: 1fr auto; }
  .link-suggestions li .button, .link-search-list li .button { grid-column: 1 / -1; }
}
</style>
