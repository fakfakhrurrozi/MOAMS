<script setup lang="ts">
import { ArrowLeft, ImageOff, ImagePlus, PackageCheck, Pencil, ShieldCheck, Star, Trash2, Undo2, Wrench, X } from 'lucide-vue-next'

const route = useRoute()
const { user, loadUser } = useAuthSession()
await loadUser()
const { boleh } = useIzin()
const canEdit = computed(() => boleh('portable.pakai'))
const bolehAset = computed(() => boleh('aset.ubah'))
const bolehHapus = computed(() => boleh('hapus'))
const { confirmDialog } = useConfirmDialog()
const { hapusAset, menghapus: menghapusAset, galat: galatHapusAset } = useHapusAset()
async function hapusIni() {
  if (await hapusAset(String(route.params.id))) await navigateTo('/portable')
}

const { data: p, refresh, error } = await useFetch<any>(() => `/api/portable/${route.params.id}`)
useHead({ title: computed(() => `${p.value?.code || 'Portable'} - Aloptama Portable - MOAMS`) })

const ubah = ref(false)
const formPakai = ref<null | { mode: 'pakai' | 'kembali' | 'ubah', usage?: any }>(null)
const fotoAktif = ref(0)
watch(() => p.value?.photos?.length, () => { fotoAktif.value = 0 })

async function setelahUbah() {
  ubah.value = false
  await refresh()
}
async function setelahPakai() {
  formPakai.value = null
  await refresh()
}
function bukaPakai(mode: 'pakai' | 'kembali' | 'ubah', usage?: any) {
  ubah.value = false
  formPakai.value = { mode, usage: usage || (mode === 'kembali' ? p.value?.currentUsage : null) }
  if (import.meta.client) window.scrollTo({ top: 0, behavior: 'smooth' })
}

// ---- Foto
const mengunggah = ref(false)
const pesanFoto = ref('')
async function tambahFoto(event: Event) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files || [])
  input.value = ''
  if (!files.length || !p.value) return
  mengunggah.value = true
  pesanFoto.value = ''
  try {
    await unggahFotoPortable(p.value.id, files)
    await refresh()
    fotoAktif.value = (p.value?.photos?.length || 1) - 1
  } catch (e: any) {
    pesanFoto.value = e?.data?.statusMessage || 'Foto gagal diunggah.'
  } finally {
    mengunggah.value = false
  }
}
async function jadikanUtama(foto: any) {
  await $fetch(`/api/portable/${p.value.id}/foto/${foto.id}`, { method: 'PUT' })
  await refresh()
  fotoAktif.value = 0
}
async function hapusFoto(foto: any) {
  if (!await confirmDialog({ title: 'Hapus foto ini?', message: `${foto.name} dihapus permanen dari server.`, tone: 'danger', confirmLabel: 'Hapus foto' })) return
  await $fetch(`/api/portable/${p.value.id}/foto/${foto.id}`, { method: 'DELETE' })
  await refresh()
}

async function hapusUsage(u: any) {
  if (!await confirmDialog({ title: 'Hapus catatan penggunaan?', message: `${u.activity} (${tanggal(u.startDate)}) dihapus dari log. Gunakan bila catatan ini salah input.`, tone: 'danger', confirmLabel: 'Hapus' })) return
  await $fetch(`/api/portable/usage/${u.id}`, { method: 'DELETE' })
  await refresh()
}

const hariIni = () => new Date().toISOString().slice(0, 10)
const tanggal = (iso?: string | null) => iso ? new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium' }).format(new Date(`${iso}T00:00:00`)) : '-'
const kelasKetersediaan: Record<string, string> = { TERSEDIA: 'ACTIVE', DIGUNAKAN: 'pakai', MAINTENANCE: 'MAINTENANCE', NONAKTIF: 'INACTIVE' }
const kelasKalibrasi: Record<string, string> = { BERLAKU: 'valid', SEGERA: 'warning', KEDALUWARSA: 'expired', BELUM: 'belum' }
const terlambat = (u: any) => !u.endDate && u.plannedEndDate && u.plannedEndDate < hariIni()
</script>

<template>
  <p v-if="error" class="alert">{{ (error.data as any)?.statusMessage || 'Aloptama portable tidak ditemukan.' }} <NuxtLink to="/portable">Kembali ke daftar</NuxtLink></p>
  <template v-else-if="p">
    <NuxtLink class="pd-kembali" to="/portable"><ArrowLeft />Aloptama Portable</NuxtLink>
    <section class="section-header">
      <div>
        <h1>{{ p.code }} · {{ p.name }}</h1>
        <p class="pd-meta">
          <span class="status-pill" :class="kelasKetersediaan[p.availability]">{{ p.availabilityLabel }}</span>
          <span>{{ [p.categoryLabel, p.asset.assetTypeLabel, p.vendor, p.model].filter(Boolean).join(' · ') }}</span>
        </p>
      </div>
      <div v-if="canEdit" class="row-actions">
        <button v-if="!p.currentUsage && p.availability !== 'NONAKTIF'" class="button primary" type="button" @click="bukaPakai('pakai')"><PackageCheck />Catat Penggunaan</button>
        <button v-if="p.currentUsage" class="button primary" type="button" @click="bukaPakai('kembali')"><Undo2 />Kembalikan</button>
        <button v-if="bolehAset" class="button ghost" type="button" @click="ubah = true; formPakai = null"><Pencil />Ubah Data</button>
        <button v-if="bolehHapus" class="button danger" type="button" :disabled="menghapusAset" @click="hapusIni"><span v-if="menghapusAset" class="putar" aria-hidden="true" /><Trash2 v-else />{{ menghapusAset ? 'Menghapus...' : 'Hapus' }}</button>
      </div>
      <p v-if="galatHapusAset" class="alert">{{ galatHapusAset }}</p>
    </section>

    <PortableForm v-if="ubah" :initial="p.asset" @cancel="ubah = false" @saved="setelahUbah" />
    <PortableUsageForm v-if="formPakai" :key="`${formPakai.mode}-${formPakai.usage?.id || ''}`" :mode="formPakai.mode" :portable="p" :usage="formPakai.usage" @cancel="formPakai = null" @saved="setelahPakai" />

    <section class="pd-atas">
      <div class="info-card pd-galeri">
        <div class="pd-foto-utama">
          <img v-if="p.photos[fotoAktif]" :src="p.photos[fotoAktif].url" :alt="`Foto ${p.name}`" />
          <span v-else class="pd-foto-kosong"><ImageOff /><small>Belum ada foto alat</small></span>
          <div v-if="bolehAset && p.photos[fotoAktif]" class="pd-foto-aksi">
            <button v-if="fotoAktif !== 0" class="button ghost compact" type="button" @click="jadikanUtama(p.photos[fotoAktif])"><Star />Jadikan utama</button>
            <span v-else class="pd-utama"><Star />Foto utama</span>
            <button v-if="bolehHapus" class="icon-button danger-action" type="button" title="Hapus foto" @click="hapusFoto(p.photos[fotoAktif])"><Trash2 /></button>
          </div>
        </div>
        <div class="pd-thumb">
          <button
            v-for="(foto, i) in p.photos" :key="foto.id" type="button" :class="{ aktif: i === fotoAktif }"
            :aria-label="`Foto ${Number(i) + 1}`" @click="fotoAktif = Number(i)"
          ><img :src="foto.url" alt="" loading="lazy" /></button>
          <label v-if="bolehAset && p.photos.length < 12" class="pd-thumb-tambah" :class="{ sibuk: mengunggah }">
            <ImagePlus /><span><span v-if="mengunggah" class="putar" aria-hidden="true" />{{ mengunggah ? 'Mengunggah...' : 'Tambah' }}</span>
            <input type="file" accept="image/*" multiple :disabled="mengunggah" @change="tambahFoto" />
          </label>
        </div>
        <p v-if="pesanFoto" class="alert">{{ pesanFoto }}</p>
      </div>

      <div class="info-card pd-data">
        <h2>Data Alat</h2>
        <dl>
          <div><dt>Kode</dt><dd>{{ p.code }}</dd></div>
          <div><dt>Serial Number</dt><dd>{{ p.serialNumber || '-' }}</dd></div>
          <div><dt>No. Inventaris</dt><dd>{{ p.asset.inventoryNumber || '-' }}</dd></div>
          <div><dt>Tahun Pengadaan</dt><dd>{{ p.asset.procurementYear || '-' }}</dd></div>
          <div><dt>Status / Kondisi</dt><dd>{{ p.statusLabel }} · {{ p.conditionLabel || '-' }}</dd></div>
          <div><dt>Unit Pemilik</dt><dd>{{ p.asset.ownershipUnitLabel || '-' }}</dd></div>
          <div><dt>Basis</dt><dd>{{ p.homeBase || '-' }}</dd></div>
          <div>
            <dt>Kalibrasi</dt>
            <dd><span class="status-pill" :class="kelasKalibrasi[p.calibration.status]">{{ p.calibration.label }}</span><small v-if="p.calibration.expiryDate"> s.d. {{ tanggal(p.calibration.expiryDate) }}</small></dd>
          </div>
          <div><dt>Riwayat Pakai</dt><dd>{{ p.usageCount }} kali · {{ p.usageDays }} hari</dd></div>
        </dl>
        <p v-if="p.asset.description" class="pd-deskripsi">{{ p.asset.description }}</p>
        <p v-if="p.asset.notes" class="muted">{{ p.asset.notes }}</p>
      </div>
    </section>

    <section v-if="p.currentUsage" class="info-card pd-berjalan">
      <h2>Sedang Digunakan</h2>
      <p>
        <b>{{ p.currentUsage.activity }}</b> di {{ p.currentUsage.location }} sejak {{ tanggal(p.currentUsage.startDate) }} ·
        PJ {{ p.currentUsage.responsiblePerson }}<template v-if="p.currentUsage.contact"> ({{ p.currentUsage.contact }})</template>
        <template v-if="p.currentUsage.plannedEndDate"> · rencana kembali {{ tanggal(p.currentUsage.plannedEndDate) }}</template>
      </p>
      <p v-if="terlambat(p.currentUsage)" class="alert">Melewati rencana kembali.</p>
    </section>

    <section class="info-card pd-bagian">
      <h2>Sensor <small>({{ p.asset.sensors.length }})</small></h2>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Sensor</th><th>Jenis</th><th>Besaran</th><th>Model</th><th>Serial Number</th></tr></thead>
          <tbody>
            <tr v-for="s in p.asset.sensors" :key="s.id">
              <td><strong>{{ s.name }}</strong></td><td>{{ s.sensorTypeLabel || '-' }}</td><td>{{ s.measuredQuantityLabel || '-' }}</td>
              <td>{{ [s.manufacturer, s.model].filter(Boolean).join(' ') || '-' }}</td><td>{{ s.serialNumber || '-' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="info-card pd-bagian">
      <div class="panel-heading">
        <h2>Log Penggunaan <small>({{ p.usages.length }})</small></h2>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Kegiatan</th><th>Lokasi</th><th>Periode</th><th>Penanggung Jawab</th><th>Status</th><th>Aksi</th></tr></thead>
          <tbody>
            <tr v-for="u in p.usages" :key="u.id">
              <td>{{ u.activity }}<small v-if="u.notes" class="cell-sub">{{ u.notes }}</small></td>
              <td>{{ u.location }}<small v-if="u.province" class="cell-sub">{{ u.province }}</small></td>
              <td>{{ tanggal(u.startDate) }} – {{ u.endDate ? tanggal(u.endDate) : 'sekarang' }}<small class="cell-sub">{{ u.days }} hari</small></td>
              <td>{{ u.responsiblePerson }}<small v-if="u.contact" class="cell-sub">{{ u.contact }}</small></td>
              <td>
                <span class="status-pill" :class="u.active ? (terlambat(u) ? 'expired' : 'pakai') : 'ACTIVE'">{{ u.active ? (terlambat(u) ? 'Terlambat kembali' : 'Berjalan') : 'Selesai' }}</span>
                <small v-if="u.returnNotes" class="cell-sub">{{ u.returnNotes }}</small>
              </td>
              <td>
                <div v-if="canEdit" class="table-actions">
                  <button class="icon-button" type="button" title="Ubah" @click="bukaPakai('ubah', u)"><Pencil /></button>
                  <button v-if="bolehHapus" class="icon-button danger-action" type="button" title="Hapus (salah input)" @click="hapusUsage(u)"><Trash2 /></button>
                </div>
              </td>
            </tr>
            <tr v-if="!p.usages.length"><td colspan="6" class="empty-cell">Belum ada catatan penggunaan.</td></tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="pd-dua">
      <div class="info-card pd-bagian">
        <div class="panel-heading">
          <h2><Wrench />Maintenance <small>({{ p.maintenanceLogs.length }})</small></h2>
          <NuxtLink v-if="boleh('maintenance.ubah')" class="button ghost compact" :to="`/maintenance?assetId=${p.id}`">+ Maintenance</NuxtLink>
        </div>
        <ul class="pd-riwayat">
          <li v-for="m in p.maintenanceLogs" :key="m.id">
            <NuxtLink :to="`/maintenance/${m.id}`"><b>{{ tanggal(m.date) }}</b> · {{ m.typeLabel }}</NuxtLink>
            <small>{{ m.technician }} — {{ m.description }}</small>
          </li>
          <li v-if="!p.maintenanceLogs.length" class="muted">Belum ada maintenance.</li>
        </ul>
      </div>
      <div class="info-card pd-bagian">
        <div class="panel-heading">
          <h2><ShieldCheck />Kalibrasi <small>({{ p.calibrationLogs.length }})</small></h2>
          <NuxtLink v-if="boleh('kalibrasi.ubah')" class="button ghost compact" :to="`/calibration?assetId=${p.id}`">+ Kalibrasi</NuxtLink>
        </div>
        <ul class="pd-riwayat">
          <li v-for="c in p.calibrationLogs" :key="c.id">
            <NuxtLink :to="`/calibration/${c.id}`"><b>{{ tanggal(c.date) }}</b> · {{ c.resultLabel }}</NuxtLink>
            <small>Berlaku s.d. {{ tanggal(c.expiryDate) }} · {{ c.vendor }}<template v-if="c.certificateNumber"> · {{ c.certificateNumber }}</template></small>
          </li>
          <li v-if="!p.calibrationLogs.length" class="muted">Belum ada kalibrasi.</li>
        </ul>
      </div>
    </section>
  </template>
</template>

<style scoped>
.pd-kembali { display: inline-flex; gap: 6px; align-items: center; margin-bottom: 8px; color: var(--primary); font-weight: 700; font-size: 14px; }
.pd-kembali svg { width: 16px; height: 16px; }
.pd-meta { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.pd-atas { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); gap: 14px; margin-bottom: 14px; }
.pd-galeri { display: grid; gap: 10px; align-content: start; }
.pd-foto-utama { position: relative; aspect-ratio: 4 / 3; overflow: hidden; background: var(--th-surface-3, #eef2f7); border-radius: 8px; }
.pd-foto-utama img { width: 100%; height: 100%; object-fit: contain; background: #0f172a0d; }
.pd-foto-kosong { display: grid; height: 100%; place-content: center; justify-items: center; gap: 6px; color: var(--th-muted, #94a3b8); }
.pd-foto-kosong svg { width: 44px; height: 44px; }
.pd-foto-aksi { position: absolute; right: 10px; bottom: 10px; left: 10px; display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.pd-foto-aksi .button, .pd-foto-aksi .icon-button { background: var(--th-surface-glass, rgba(255, 255, 255, 0.94)); }
.pd-utama { display: inline-flex; gap: 5px; align-items: center; padding: 4px 10px; color: var(--th-info-text, #0b4f8a); font-size: 12.5px; font-weight: 800; background: var(--th-surface-glass, rgba(255, 255, 255, 0.94)); border-radius: 999px; }
.pd-utama svg, .pd-foto-aksi .button svg { width: 14px; height: 14px; }
.pd-thumb { display: flex; flex-wrap: wrap; gap: 8px; }
.pd-thumb button, .pd-thumb-tambah { position: relative; width: 72px; height: 72px; padding: 0; overflow: hidden; background: var(--th-surface-3, #eef2f7); border: 2px solid transparent; border-radius: 8px; cursor: pointer; }
.pd-thumb button.aktif { border-color: var(--primary); }
.pd-thumb img { width: 100%; height: 100%; object-fit: cover; }
.pd-thumb-tambah { display: grid; place-content: center; justify-items: center; gap: 2px; color: var(--primary); font-size: 12px; font-weight: 700; border: 2px dashed var(--th-tint-info-line, #b6d7f5); }
.pd-thumb-tambah.sibuk { opacity: 0.6; cursor: progress; }
.pd-thumb-tambah svg { width: 20px; height: 20px; }
.pd-thumb-tambah input { position: absolute; width: 1px; height: 1px; opacity: 0; }
.pd-data h2, .pd-bagian h2, .pd-berjalan h2 { display: inline-flex; gap: 7px; align-items: center; margin: 0 0 10px; font-size: 17px; }
.pd-bagian h2 svg { width: 18px; height: 18px; color: var(--primary); }
.pd-data h2 small, .pd-bagian h2 small { color: var(--muted); font-weight: 500; }
.pd-data dl { display: grid; gap: 8px; margin: 0; }
.pd-data dl > div { display: grid; grid-template-columns: 140px minmax(0, 1fr); gap: 8px; font-size: 14px; }
.pd-data dt { color: var(--muted); font-weight: 700; font-size: 13px; }
.pd-data dd { margin: 0; }
.pd-deskripsi { margin: 12px 0 0; white-space: pre-line; }
.pd-berjalan { margin-bottom: 14px; border-left: 4px solid var(--primary); }
.pd-berjalan p { margin: 0; }
.pd-bagian { margin-bottom: 14px; }
.pd-dua { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
.pd-riwayat { display: grid; gap: 2px; margin: 0; padding: 0; list-style: none; }
.pd-riwayat li { display: grid; gap: 2px; padding: 8px 0; border-bottom: 1px solid var(--th-line, #eef2f7); font-size: 14px; }
.pd-riwayat li small { color: var(--muted); }
@media (max-width: 900px) {
  .pd-atas, .pd-dua { grid-template-columns: minmax(0, 1fr); }
  .pd-data dl > div { grid-template-columns: 120px minmax(0, 1fr); }
}
</style>
