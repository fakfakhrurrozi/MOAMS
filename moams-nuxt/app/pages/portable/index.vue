<script setup lang="ts">
import { CalendarCheck, ClipboardList, ImageOff, PackageCheck, Pencil, Plus, Trash2, Undo2 } from 'lucide-vue-next'

useHead({ title: 'Aloptama Portable - MOAMS' })

const { user, loadUser } = useAuthSession()
await loadUser()
const { boleh } = useIzin()
const canEdit = computed(() => boleh('portable.pakai'))
const bolehAset = computed(() => boleh('aset.ubah'))
const { confirmDialog } = useConfirmDialog()
const route = useRoute()

// Dimuat bersamaan (bukan berurutan) agar halaman lebih cepat terbuka.
const [{ data: portables, refresh: refreshPortables }, { data: usages, refresh: refreshUsages }] = await Promise.all([
  useFetch<any[]>('/api/portable', { default: () => [] }),
  useFetch<any[]>('/api/portable/usage', { default: () => [] })
])

const filter = reactive({ q: '', ketersediaan: '' })
const daftar = computed(() => {
  const q = filter.q.trim().toLowerCase()
  return (portables.value || []).filter((p: any) =>
    (!filter.ketersediaan || p.availability === filter.ketersediaan)
    && (!q || [p.code, p.name, p.categoryLabel, p.vendor, p.model, p.serialNumber, p.currentUsage?.location, p.currentUsage?.activity].join(' ').toLowerCase().includes(q)))
})
const ringkasan = computed(() => {
  const semua = portables.value || []
  const hitung = (k: string) => semua.filter((p: any) => p.availability === k).length
  return {
    total: semua.length,
    tersedia: hitung('TERSEDIA'),
    digunakan: hitung('DIGUNAKAN'),
    maintenance: hitung('MAINTENANCE') + hitung('NONAKTIF'),
    kalibrasi: semua.filter((p: any) => ['KEDALUWARSA', 'SEGERA', 'BELUM'].includes(p.calibration.status)).length
  }
})

// Form: tambah portable (?baru=1 dari tautan lama) atau penggunaan.
const tambah = ref(bolehAset.value && route.query.baru === '1')
const formPakai = ref<null | { mode: 'pakai' | 'kembali' | 'ubah', portable: any, usage?: any }>(null)
function bukaTambah() {
  formPakai.value = null
  tambah.value = true
  scrollKeAtas()
}
function bukaPakai(p: any, mode: 'pakai' | 'kembali') {
  tambah.value = false
  formPakai.value = { mode, portable: p, usage: mode === 'kembali' ? p.currentUsage : null }
  scrollKeAtas()
}
function bukaUbahUsage(u: any) {
  tambah.value = false
  formPakai.value = { mode: 'ubah', portable: { id: u.assetId, code: u.assetCode, name: u.assetName }, usage: u }
  scrollKeAtas()
}
function scrollKeAtas() {
  if (import.meta.client) window.scrollTo({ top: 0, behavior: 'smooth' })
}
async function setelahTambah(id: string) {
  tambah.value = false
  await navigateTo(`/portable/${id}`)
}
async function setelahPakai() {
  formPakai.value = null
  await Promise.all([refreshPortables(), refreshUsages()])
}
async function hapusUsage(u: any) {
  if (!await confirmDialog({ title: 'Hapus catatan penggunaan?', message: `${u.assetCode} · ${u.activity} (${tanggal(u.startDate)}) dihapus dari log. Gunakan bila catatan ini salah input.`, tone: 'danger', confirmLabel: 'Hapus' })) return
  await $fetch(`/api/portable/usage/${u.id}`, { method: 'DELETE' })
  await Promise.all([refreshPortables(), refreshUsages()])
}

const hariIni = () => new Date().toISOString().slice(0, 10)
const tanggal = (iso?: string | null) => iso ? new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium' }).format(new Date(`${iso}T00:00:00`)) : '-'
const kelasKetersediaan: Record<string, string> = { TERSEDIA: 'ACTIVE', DIGUNAKAN: 'pakai', MAINTENANCE: 'MAINTENANCE', NONAKTIF: 'INACTIVE' }
const kelasKalibrasi: Record<string, string> = { BERLAKU: 'valid', SEGERA: 'warning', KEDALUWARSA: 'expired', BELUM: 'belum' }
const terlambat = (u: any) => !u.endDate && u.plannedEndDate && u.plannedEndDate < hariIni()
</script>

<template>
  <section class="section-header">
    <div>
      <h1>Aloptama Portable</h1>
      <p>Daftar aloptama portable beserta foto, ketersediaan, dan log penggunaannya. Ketuk sebuah alat untuk melihat detail, foto, maintenance, dan kalibrasinya.</p>
    </div>
    <button v-if="bolehAset" class="button primary" type="button" @click="bukaTambah"><Plus />Portable</button>
  </section>

  <section class="report-kpi kpi-ringkas pt-kpi">
    <article class="info-card"><span>Total portable</span><strong>{{ ringkasan.total }}</strong></article>
    <article class="info-card"><span>Tersedia</span><strong :class="{ ok: ringkasan.tersedia }">{{ ringkasan.tersedia }}</strong></article>
    <article class="info-card"><span>Sedang digunakan</span><strong class="pt-pakai">{{ ringkasan.digunakan }}</strong></article>
    <article class="info-card"><span>Maintenance / tidak aktif</span><strong :class="{ warn: ringkasan.maintenance }">{{ ringkasan.maintenance }}</strong></article>
    <article class="info-card"><span>Kalibrasi perlu tindakan</span><strong :class="{ bad: ringkasan.kalibrasi }">{{ ringkasan.kalibrasi }}</strong><small>kedaluwarsa, ≤ 30 hari, atau belum ada</small></article>
  </section>

  <PortableForm v-if="tambah" @cancel="tambah = false" @saved="setelahTambah" />
  <PortableUsageForm v-if="formPakai" :key="`${formPakai.mode}-${formPakai.portable.id}-${formPakai.usage?.id || ''}`" v-bind="formPakai" @cancel="formPakai = null" @saved="setelahPakai" />

  <form class="table-filters" @submit.prevent>
    <input v-model="filter.q" type="search" placeholder="Cari kode, nama, lokasi, kegiatan" />
    <select v-model="filter.ketersediaan">
      <option value="">Semua ketersediaan</option>
      <option value="TERSEDIA">Tersedia</option>
      <option value="DIGUNAKAN">Sedang digunakan</option>
      <option value="MAINTENANCE">Dalam maintenance</option>
      <option value="NONAKTIF">Tidak aktif</option>
    </select>
  </form>

  <section class="pt-grid">
    <article v-for="p in daftar" :key="p.id" class="info-card pt-card" :class="`pt-${p.availability.toLowerCase()}`">
      <NuxtLink class="pt-foto" :to="`/portable/${p.id}`" :aria-label="`Detail ${p.code} ${p.name}`">
        <img v-if="p.coverUrl" :src="p.coverUrl" :alt="`Foto ${p.name}`" loading="lazy" />
        <span v-else class="pt-foto-kosong"><ImageOff /><small>Belum ada foto</small></span>
        <span class="status-pill pt-status" :class="kelasKetersediaan[p.availability]">{{ p.availabilityLabel }}</span>
        <span v-if="p.photos.length > 1" class="pt-jumlah-foto">{{ p.photos.length }} foto</span>
      </NuxtLink>
      <header>
        <NuxtLink :to="`/portable/${p.id}`"><strong>{{ p.code }} · {{ p.name }}</strong></NuxtLink>
        <small>{{ [p.categoryLabel, p.vendor, p.model].filter(Boolean).join(' · ') }}<template v-if="p.serialNumber && p.serialNumber !== '-'"> · SN {{ p.serialNumber }}</template></small>
      </header>
      <dl>
        <div v-if="p.currentUsage">
          <dt>Digunakan</dt>
          <dd>
            <b>{{ p.currentUsage.activity }}</b> di {{ p.currentUsage.location }} sejak {{ tanggal(p.currentUsage.startDate) }}
            <small>PJ {{ p.currentUsage.responsiblePerson }}<template v-if="p.currentUsage.plannedEndDate"> · rencana kembali {{ tanggal(p.currentUsage.plannedEndDate) }}</template></small>
            <small v-if="terlambat(p.currentUsage)" class="pt-terlambat">Melewati rencana kembali</small>
          </dd>
        </div>
        <div v-else><dt>Basis</dt><dd>{{ p.homeBase || '-' }}</dd></div>
        <div>
          <dt>Kalibrasi</dt>
          <dd><span class="status-pill" :class="kelasKalibrasi[p.calibration.status]">{{ p.calibration.label }}</span><small v-if="p.calibration.expiryDate">berlaku s.d. {{ tanggal(p.calibration.expiryDate) }}</small></dd>
        </div>
        <div><dt>Maintenance terakhir</dt><dd>{{ p.lastMaintenance ? tanggal(p.lastMaintenance.date) : 'Belum ada' }}</dd></div>
      </dl>
      <footer>
        <template v-if="canEdit">
          <button v-if="!p.currentUsage && p.availability !== 'NONAKTIF'" class="button primary compact" type="button" @click="bukaPakai(p, 'pakai')"><PackageCheck />Catat Penggunaan</button>
          <button v-if="p.currentUsage" class="button primary compact" type="button" @click="bukaPakai(p, 'kembali')"><Undo2 />Kembalikan</button>
        </template>
        <NuxtLink class="button ghost compact" :to="`/portable/${p.id}`">Detail</NuxtLink>
      </footer>
    </article>
    <p v-if="!daftar.length" class="info-card pt-kosong">
      <template v-if="(portables || []).length">Tidak ada portable yang cocok dengan filter.</template>
      <template v-else>Belum ada aloptama portable. Tambahkan lewat tombol <b>+ Portable</b>.</template>
    </p>
  </section>

  <section class="pt-log">
    <div class="panel-heading"><h2><ClipboardList />Log Penggunaan</h2></div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Portable</th><th>Kegiatan</th><th>Lokasi</th><th>Periode</th><th>Penanggung Jawab</th><th>Status</th><th>Aksi</th></tr></thead>
        <tbody>
          <tr v-for="u in usages" :key="u.id">
            <td><NuxtLink :to="`/portable/${u.assetId}`"><strong>{{ u.assetCode }}</strong></NuxtLink><small class="cell-sub">{{ u.assetName }}</small></td>
            <td>{{ u.activity }}<small v-if="u.notes" class="cell-sub">{{ u.notes }}</small></td>
            <td>{{ u.location }}<small v-if="u.province" class="cell-sub">{{ u.province }}</small></td>
            <td>
              {{ tanggal(u.startDate) }} – {{ u.endDate ? tanggal(u.endDate) : 'sekarang' }}
              <small class="cell-sub">{{ u.days }} hari<template v-if="!u.endDate && u.plannedEndDate"> · rencana {{ tanggal(u.plannedEndDate) }}</template></small>
            </td>
            <td>{{ u.responsiblePerson }}<small v-if="u.contact" class="cell-sub">{{ u.contact }}</small></td>
            <td>
              <span class="status-pill" :class="u.active ? (terlambat(u) ? 'expired' : 'pakai') : 'ACTIVE'">{{ u.active ? (terlambat(u) ? 'Terlambat kembali' : 'Berjalan') : 'Selesai' }}</span>
              <small v-if="u.returnNotes" class="cell-sub">{{ u.returnNotes }}</small>
            </td>
            <td>
              <div v-if="canEdit" class="table-actions">
                <button class="icon-button" type="button" title="Ubah" @click="bukaUbahUsage(u)"><Pencil /></button>
                <button v-if="boleh('hapus')" class="icon-button danger-action" type="button" title="Hapus (salah input)" @click="hapusUsage(u)"><Trash2 /></button>
              </div>
            </td>
          </tr>
          <tr v-if="!usages?.length"><td colspan="7" class="empty-cell"><CalendarCheck class="pt-ikon-kosong" />Belum ada catatan penggunaan.</td></tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<style scoped>
.pt-kpi { margin-bottom: 16px; grid-template-columns: repeat(5, minmax(0, 1fr)); }
.pt-pakai { color: var(--primary); }
.pt-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr)); gap: 14px; margin-bottom: 22px; }
.pt-card { display: grid; gap: 10px; align-content: start; padding: 0 0 14px; overflow: hidden; }
.pt-card > header, .pt-card > dl, .pt-card > footer { margin: 0 14px; }
.pt-foto { position: relative; display: block; aspect-ratio: 4 / 3; background: var(--th-surface-3, #eef2f7); border-bottom: 4px solid var(--th-line, #cbd5e1); }
.pt-card.pt-tersedia .pt-foto { border-bottom-color: var(--ok); }
.pt-card.pt-digunakan .pt-foto { border-bottom-color: var(--primary); }
.pt-card.pt-maintenance .pt-foto { border-bottom-color: var(--warning); }
.pt-card.pt-nonaktif .pt-foto { border-bottom-color: var(--danger); }
.pt-foto img { width: 100%; height: 100%; object-fit: cover; }
.pt-foto-kosong { display: grid; height: 100%; place-content: center; justify-items: center; gap: 4px; color: var(--th-muted, #94a3b8); }
.pt-foto-kosong svg { width: 34px; height: 34px; }
.pt-status { position: absolute; top: 10px; left: 10px; box-shadow: 0 2px 6px rgba(15, 23, 42, 0.18); }
.pt-jumlah-foto { position: absolute; right: 10px; bottom: 8px; padding: 2px 8px; color: #fff; font-size: 11.5px; font-weight: 700; background: rgba(15, 23, 42, 0.6); border-radius: 999px; }
.pt-card header { display: grid; gap: 3px; min-width: 0; }
.pt-card header a { color: var(--text); }
.pt-card header small { color: var(--muted); font-size: 12.5px; }
.pt-card dl { display: grid; gap: 7px; }
.pt-card dl > div { display: grid; grid-template-columns: 120px minmax(0, 1fr); gap: 8px; font-size: 13.5px; }
.pt-card dt { color: var(--muted); font-weight: 700; font-size: 12.5px; }
.pt-card dd { display: grid; gap: 2px; margin: 0; justify-items: start; }
.pt-card dd small { color: var(--muted); font-size: 12px; }
.pt-terlambat { color: var(--danger) !important; font-weight: 700; }
.pt-card footer { display: flex; flex-wrap: wrap; gap: 6px; padding-top: 10px; border-top: 1px solid var(--th-line, #eef2f7); }
.pt-kosong { grid-column: 1 / -1; color: var(--muted); }
.pt-log h2 { display: inline-flex; gap: 8px; align-items: center; margin: 0 0 10px; font-size: 18px; }
.pt-log h2 svg { width: 19px; height: 19px; color: var(--primary); }
.pt-ikon-kosong { width: 16px; height: 16px; margin-right: 6px; vertical-align: -3px; }
@media (max-width: 1100px) { .pt-kpi { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@media (max-width: 720px) {
  .pt-kpi { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .pt-card dl > div { grid-template-columns: minmax(0, 1fr); gap: 2px; }
}
</style>
