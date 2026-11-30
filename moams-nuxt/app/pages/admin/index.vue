<script setup lang="ts">
import { DAFTAR_PERAN, LABEL_PERAN } from '~~/shared/peran'
import { ArrowRight, BellRing, Database, FlaskConical, RefreshCw, SlidersHorizontal, Trash2, UserCog, Wrench } from 'lucide-vue-next'
import type { SystemAlertsResponse } from '~~/shared/system-alerts'
import { catalogGroupOptions } from '~~/shared/system-catalog'

definePageMeta({ layout: 'admin', middleware: 'superadmin' })

const [{ data: users }, { data: catalogData }, { data: templates }, { data: health }, { data: trajectory }] = await Promise.all([
  useFetch<any[]>('/api/users'),
  useFetch<any>('/api/catalogs?includeInactive=1'),
  useFetch<any[]>('/api/maintenance-templates?includeInactive=1'),
  useFetch<any>('/api/health'),
  useFetch<any>('/api/vaws/trajectory-status')
])

// Status sumber data dan uji alarm. Pop-up dan suaranya ditangani SystemAlertWatcher.
const { data: alertData, refresh: refreshAlerts, pending: alertPending } = await useFetch<SystemAlertsResponse>('/api/alerts')
const ujiAlarm = () => window.dispatchEvent(new CustomEvent('moams:uji-alarm'))

const userStats = computed(() => {
  const list = users.value || []
  return {
    total: list.length,
    active: list.filter(item => item.active).length,
    perPeran: DAFTAR_PERAN.map(peran => ({ peran, jumlah: list.filter(item => item.role === peran).length })).filter(item => item.jumlah)
  }
})
const catalogStats = computed(() => {
  const items = catalogGroupOptions.flatMap(group => catalogData.value?.groups?.[group.value] || [])
  return { groups: catalogGroupOptions.length, total: items.length, inactive: items.filter((item: any) => !item.active).length }
})
const templateStats = computed(() => {
  const list = templates.value || []
  return { total: list.length, active: list.filter(item => item.active).length }
})

const formatTime = (value?: string | null) => {
  if (!value) return '-'
  const date = new Date(String(value).replace(' ', 'T'))
  return Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' }).format(date)
    : String(value)
}

// Data contoh (dummy) Aloptama Portable & Suku Cadang untuk mencoba fitur.
const { confirmDialog } = useConfirmDialog()
const { data: dummy, refresh: refreshDummy } = await useFetch<any>('/api/admin/data-dummy', { method: 'POST', body: {} })
const dummyProses = ref(false)
const dummyPesan = ref('')
const dummyGalat = ref('')
async function aksiDummy(aksi: 'buat' | 'hapus') {
  const ok = await confirmDialog(aksi === 'buat'
    ? {
        title: 'Buat data contoh?',
        message: 'Menambahkan data bertanda [DUMMY] untuk mencoba fitur Aloptama Portable dan Suku Cadang.',
        details: [
          '3 alat portable dengan foto, log penggunaan (selesai dan sedang dipakai), 2 maintenance (termasuk penggantian sensor dari gudang) dan 1 kalibrasi.',
          '5 barang suku cadang dengan transaksi masuk, mutasi antargudang, keluar, dan stock opname, serta 1 gudang contoh.',
          'Data asli tidak diubah. Semua data contoh dapat dihapus dengan tombol Hapus Data Contoh.'
        ],
        tone: 'primary', confirmLabel: 'Buat'
      }
    : {
        title: 'Hapus semua data contoh?',
        message: 'Semua data bertanda [DUMMY] (alat portable, foto, penggunaan, maintenance, kalibrasi, barang, transaksi, dan gudang contoh) dihapus permanen. Cadangan data dibuat otomatis sebelumnya.',
        tone: 'warning', confirmLabel: 'Hapus'
      })
  if (!ok) return
  dummyProses.value = true
  dummyPesan.value = ''
  dummyGalat.value = ''
  try {
    const hasil: any = await $fetch('/api/admin/data-dummy', { method: 'POST', body: { aksi } })
    dummyPesan.value = aksi === 'buat'
      ? `Data contoh dibuat: ${hasil.portable} alat portable, ${hasil.barang} barang, ${hasil.penggunaan} log penggunaan, ${hasil.maintenance} maintenance, ${hasil.kalibrasi} kalibrasi.`
      : 'Data contoh dihapus.'
    await refreshDummy()
  } catch (error: any) {
    dummyGalat.value = error?.data?.statusMessage || 'Proses data contoh gagal.'
  } finally {
    dummyProses.value = false
  }
}

const shortcuts = [
  { to: '/admin/master-data', label: 'Master Data', text: 'Kategori aset, pabrikan, model, wilayah, jenis sensor, dan pilihan formulir lain.', icon: SlidersHorizontal },
  { to: '/admin/master-data?group=SENSOR_CATALOG', label: 'Katalog Sensor', text: 'Isian Detail Alat yang seragam per jenis sensor; dipilih dari dropdown saat menambah sensor.', icon: SlidersHorizontal },
  { to: '/admin/template-maintenance', label: 'Template Maintenance', text: 'Checklist aktivitas per kategori alat dan jenis maintenance.', icon: Wrench },
  { to: '/admin/pengguna', label: 'Pengguna & Akses', text: 'Tambah akun, ubah role, nonaktifkan, dan reset password.', icon: UserCog }
]
</script>

<template>
  <section class="admin-page-header">
    <div><h1>Ringkasan</h1><p>Gambaran singkat data pengelolaan dan kondisi sistem MOAMS.</p></div>
  </section>

  <section class="admin-stat-grid">
    <NuxtLink to="/admin/pengguna" class="admin-stat-card">
      <span>Pengguna</span><strong>{{ userStats.total }}</strong>
      <small>{{ userStats.active }} aktif<template v-for="item in userStats.perPeran" :key="item.peran"> · {{ item.jumlah }} {{ LABEL_PERAN[item.peran] }}</template></small>
    </NuxtLink>
    <NuxtLink to="/admin/master-data" class="admin-stat-card">
      <span>Master Data</span><strong>{{ catalogStats.total }}</strong>
      <small>{{ catalogStats.groups }} kelompok · {{ catalogStats.inactive }} nonaktif</small>
    </NuxtLink>
    <NuxtLink to="/admin/template-maintenance" class="admin-stat-card">
      <span>Template Maintenance</span><strong>{{ templateStats.total }}</strong>
      <small>{{ templateStats.active }} aktif</small>
    </NuxtLink>
    <NuxtLink to="/assets" class="admin-stat-card">
      <span>Aset Terdaftar</span><strong>{{ health?.assets ?? '-' }}</strong>
      <small>Dikelola di menu Assets aplikasi</small>
    </NuxtLink>
  </section>

  <section class="form-panel">
    <div class="panel-heading">
      <h2><BellRing />Alert Sumber Data Monitoring</h2>
      <div class="row-actions">
        <button class="button ghost" type="button" :disabled="alertPending" @click="refreshAlerts()"><RefreshCw />Periksa ulang</button>
        <button class="button primary" type="button" @click="ujiAlarm"><BellRing />Uji Alarm</button>
      </div>
    </div>
    <p class="muted">
      Setiap pengguna yang login (kecuali Public) mendapat pop-up dan suara alarm bila salah satu sumber data gagal disinkronkan,
      berhenti masuk, atau seluruh stasiunnya kosong. Gunakan Uji Alarm untuk memastikan suara terdengar di komputer ini.
    </p>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Sumber</th><th>Status</th><th>Data terakhir</th><th>Sinkron berhasil</th><th>Keterangan</th></tr></thead>
        <tbody>
          <tr v-for="source in alertData?.sources || []" :key="source.source">
            <td><strong>{{ source.label }}</strong></td>
            <td><span class="status-pill" :class="source.ok ? 'monitoring-ok' : 'monitoring-not-ok'">{{ source.ok ? 'OK' : 'Bermasalah' }}</span></td>
            <td>{{ formatTime(source.lastDataAt) }}</td>
            <td>{{ formatTime(source.lastSuccessAt) }}</td>
            <td>{{ source.note || '-' }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <ul v-if="alertData?.alerts?.length" class="admin-alert-list">
      <li v-for="alert in alertData.alerts" :key="alert.id"><strong>{{ alert.title }}</strong> — {{ alert.message }}</li>
    </ul>
  </section>

  <section class="form-panel">
    <div class="panel-heading">
      <h2><FlaskConical />Data Contoh</h2>
      <div class="row-actions">
        <button v-if="!dummy?.ada" class="button primary" type="button" :disabled="dummyProses" @click="aksiDummy('buat')"><span v-if="dummyProses" class="putar" aria-hidden="true" /><FlaskConical v-else />{{ dummyProses ? 'Membuat...' : 'Buat Data Contoh' }}</button>
        <button v-else class="button ghost" type="button" :disabled="dummyProses" @click="aksiDummy('hapus')"><span v-if="dummyProses" class="putar" aria-hidden="true" /><Trash2 v-else />{{ dummyProses ? 'Menghapus...' : 'Hapus Data Contoh' }}</button>
      </div>
    </div>
    <p class="muted">
      Data bertanda <strong>[DUMMY]</strong> untuk mencoba fitur Aloptama Portable dan Suku Cadang tanpa mengubah data asli.
      <template v-if="dummy?.ada">Saat ini ada {{ dummy.portable }} alat portable, {{ dummy.barang }} barang suku cadang, {{ dummy.penggunaan }} log penggunaan, {{ dummy.maintenance }} maintenance, dan {{ dummy.kalibrasi }} kalibrasi contoh.
        Lihat di <NuxtLink to="/portable">Aloptama Portable</NuxtLink> dan <NuxtLink to="/suku-cadang">Suku Cadang</NuxtLink>.</template>
      <template v-else>Belum ada data contoh.</template>
    </p>
    <p v-if="dummyPesan" class="success-alert">{{ dummyPesan }}</p>
    <p v-if="dummyGalat" class="alert">{{ dummyGalat }}</p>
  </section>

  <div class="admin-two-column">
    <section class="form-panel">
      <div class="panel-heading"><h2>Menu Pengelolaan</h2></div>
      <div class="admin-shortcuts">
        <NuxtLink v-for="item in shortcuts" :key="item.to" :to="item.to" class="admin-shortcut">
          <component :is="item.icon" />
          <div><strong>{{ item.label }}</strong><small>{{ item.text }}</small></div>
          <ArrowRight />
        </NuxtLink>
      </div>
    </section>

    <section class="form-panel">
      <div class="panel-heading"><h2><Database />Status Sistem</h2></div>
      <dl class="detail-list">
        <div><dt>Penyimpanan</dt><dd>{{ health?.storage === 'postgresql' ? 'PostgreSQL' : 'Berkas JSON (lokal)' }}</dd></div>
        <div><dt>Snapshot Monitoring</dt><dd>{{ formatTime(health?.monitoringSyncedAt) }}</dd></div>
        <div><dt>Trajectory VAWS</dt><dd>
          {{ trajectory?.points ?? 0 }} titik dari {{ trajectory?.vessels ?? 0 }} kapal, disimpan {{ trajectory?.retentionDays ?? '-' }} hari
        </dd></div>
        <div><dt>Sinkron Trajectory</dt><dd>
          {{ formatTime(trajectory?.sync?.lastSuccessAt) }}
          <span v-if="trajectory?.running" class="status-pill monitoring-warning">Berjalan</span>
          <span v-else-if="trajectory?.sync?.lastError" class="status-pill monitoring-not-ok" :title="trajectory.sync.lastError">Gagal terakhir</span>
        </dd></div>
        <div><dt>Waktu Server</dt><dd>{{ formatTime(health?.timestamp) }}</dd></div>
      </dl>
    </section>
  </div>
</template>
