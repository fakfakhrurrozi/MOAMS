<script setup lang="ts">
import { Play, RefreshCw, Satellite } from 'lucide-vue-next'
import { formatTanggal, formatWaktuProses, KODE_PRODUK, POLA_BULAN, POLA_TANGGAL } from '~~/shared/satelit'

/** Panel admin pipeline produk satelit (PRD 07 §8, US-12..14). */
definePageMeta({ layout: 'admin', middleware: 'superadmin' })

const { data, refresh, pending, error } = await useFetch<any>('/api/satelit/status')
const { confirmDialog } = useConfirmDialog()

const pesan = ref<{ jenis: 'ok' | 'galat'; teks: string } | null>(null)
const mengirim = ref(false)
const form = reactive({ job: 'harian', produk: 'semua', tanggal: '', bulan: '', paksa: false })

const KONDISI: Record<string, { kelas: string; teks: string }> = {
  ok: { kelas: 'satelit-ok', teks: 'OK' },
  peringatan: { kelas: 'satelit-peringatan', teks: 'Sebagian gagal' },
  terlambat: { kelas: 'satelit-terlambat', teks: 'Terlambat' },
  gagal: { kelas: 'satelit-gagal', teks: 'Gagal' },
  nonaktif: { kelas: 'satelit-nonaktif', teks: 'Belum ada data' }
}
const HASIL: Record<string, string> = {
  sukses: 'satelit-ok', tanpa_perubahan: 'satelit-nonaktif', sebagian: 'satelit-peringatan', gagal: 'satelit-gagal', dilewati_lock: 'satelit-terlambat'
}

const diskBar = computed(() => Object.entries(data.value?.disk?.per_produk || {}).map(([key, total]) => ({ key: String(key).toUpperCase(), total: Number(total) })))

async function jalankan(job: string, produk?: string, opsi: { tanggal?: string; bulan?: string; paksa?: boolean } = {}) {
  if (opsi.paksa) {
    const ok = await confirmDialog({
      title: 'Proses ulang paksa?',
      message: 'Berkas yang sudah ada akan dibuat ulang, termasuk bulan yang sudah final.',
      details: [`Job: ${job}`, `Produk: ${produk || 'semua'}`, opsi.tanggal ? `Tanggal: ${opsi.tanggal}` : '', opsi.bulan ? `Bulan: ${opsi.bulan}` : ''].filter(Boolean),
      tone: 'warning', confirmLabel: 'Proses ulang'
    })
    if (!ok) return
  }
  mengirim.value = true
  pesan.value = null
  try {
    const hasil: any = await $fetch('/api/satelit/jalankan', {
      method: 'POST',
      body: { job, produk: produk ? [produk] : undefined, tanggal: opsi.tanggal || undefined, bulan: opsi.bulan || undefined, paksa: opsi.paksa }
    })
    pesan.value = { jenis: 'ok', teks: `Job ${hasil.job} dimulai (${hasil.run_id}). Status diperbarui otomatis.` }
    pantau()
  } catch (e: any) {
    pesan.value = { jenis: 'galat', teks: e?.data?.statusMessage || e?.statusMessage || 'Permintaan gagal' }
  } finally {
    mengirim.value = false
  }
}

function kirimForm() {
  if (form.job === 'harian' && form.tanggal && !POLA_TANGGAL.test(form.tanggal)) return
  if (form.job === 'bulanan' && form.bulan && !POLA_BULAN.test(form.bulan)) return
  jalankan(form.job, form.produk === 'semua' ? undefined : form.produk, {
    tanggal: form.job === 'harian' ? form.tanggal : undefined,
    bulan: form.job === 'bulanan' ? form.bulan : undefined,
    paksa: form.paksa
  })
}

// Selama job berjalan, status diperbarui tiap 5 detik.
let timer: ReturnType<typeof setInterval> | undefined
function pantau() {
  clearInterval(timer)
  let putaran = 0
  timer = setInterval(async () => {
    await refresh()
    if (!data.value?.layanan?.job_berjalan && ++putaran > 1) clearInterval(timer)
  }, 5000)
}
onBeforeUnmount(() => clearInterval(timer))
</script>

<template>
  <section class="admin-page-header">
    <div><h1>Pipeline Satelit</h1><p>Status pemrosesan otomatis produk satelit, riwayat run, dan pemakaian disk.</p></div>
    <button class="button ghost" type="button" :disabled="pending" @click="refresh()"><RefreshCw />Muat ulang</button>
  </section>

  <p v-if="error" class="alert">Status tidak dapat dimuat: {{ error.statusMessage || error.message }}</p>
  <p v-if="data?.sintetis" class="alert satelit-sintetis">Layanan berjalan dengan SATELIT_SUMBER=sintetis (data uji).</p>
  <p v-if="pesan" :class="pesan.jenis === 'ok' ? 'satelit-pesan-ok' : 'alert'" role="status">{{ pesan.teks }}</p>

  <section class="admin-stat-grid">
    <div class="admin-stat-card">
      <span>Layanan</span>
      <strong><span class="status-pill" :class="data?.layanan?.tersedia ? 'satelit-ok' : 'satelit-gagal'">{{ data?.layanan?.tersedia ? 'Tersedia' : 'Tidak merespons' }}</span></strong>
      <small>{{ data?.layanan?.versi ? `v${data.layanan.versi} · sumber ${data.layanan.sumber}` : (data?.layanan?.galat || '-') }}</small>
    </div>
    <div class="admin-stat-card">
      <span>Job berjalan</span>
      <strong>{{ data?.layanan?.job_berjalan?.job || 'Tidak ada' }}</strong>
      <small>{{ data?.layanan?.job_berjalan ? `sejak ${formatWaktuProses(data.layanan.job_berjalan.mulai)}` : `Manifest ${formatWaktuProses(data?.manifest_dibuat)}` }}</small>
    </div>
    <div class="admin-stat-card">
      <span>Disk modul</span>
      <strong>{{ data?.disk?.total_mb ?? '-' }} MB</strong>
      <small>Sisa disk {{ data?.disk?.sisa_gb ?? '-' }} GB · kerja/raw {{ data?.disk?.kerja_mb ?? '-' }} MB</small>
    </div>
    <div class="admin-stat-card">
      <span>Kredensial</span>
      <strong class="satelit-kredensial">{{ data?.layanan?.kredensial ? `CMEMS ${data.layanan.kredensial.cmems ? 'terisi' : 'kosong'} · CDS ${data.layanan.kredensial.cds ? 'terisi' : 'kosong'}` : '-' }}</strong>
      <small>Hanya ada/tidaknya, nilai tidak pernah ditampilkan</small>
    </div>
  </section>

  <section class="form-panel">
    <div class="panel-heading"><h2><Satellite />Status produk</h2></div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Produk</th><th>Status</th><th>Data terakhir</th><th>Bulan terakhir</th><th>Sukses terakhir</th><th>Pesan</th><th>Aksi</th></tr></thead>
        <tbody>
          <tr v-for="p in data?.produk || []" :key="p.kode">
            <td><NuxtLink :to="`/satelit/${p.kode}`"><strong>{{ p.kode.toUpperCase() }}</strong></NuxtLink><br /><small class="muted">{{ p.nama }}</small></td>
            <td><span class="status-pill" :class="KONDISI[p.kondisi]?.kelas">{{ KONDISI[p.kondisi]?.teks || p.kondisi }}</span></td>
            <td>{{ formatTanggal(p.data_terakhir) }}</td>
            <td>{{ p.bulan_terakhir || '–' }}</td>
            <td>{{ formatWaktuProses(p.terakhir_sukses) }}</td>
            <td>{{ p.pesan || '–' }}</td>
            <td><button class="button ghost" type="button" :disabled="mengirim" @click="jalankan('harian', p.kode)"><Play />Harian</button></td>
          </tr>
          <tr v-if="!data?.produk?.length"><td colspan="7" class="empty-cell">Belum ada produk yang diproses.</td></tr>
        </tbody>
      </table>
    </div>
  </section>

  <section class="form-panel">
    <div class="panel-heading"><h2>Jalankan job</h2></div>
    <form class="satelit-form-job" @submit.prevent="kirimForm">
      <label>Job
        <select v-model="form.job">
          <option value="harian">Harian</option>
          <option value="bulanan">Bulanan (finalisasi)</option>
          <option value="tahunan">Tahunan (tren)</option>
          <option value="retensi">Retensi</option>
          <option value="manifest">Bangun ulang manifest</option>
        </select>
      </label>
      <label>Produk
        <select v-model="form.produk">
          <option value="semua">Semua</option>
          <option v-for="k in KODE_PRODUK" :key="k" :value="k">{{ k.toUpperCase() }}</option>
        </select>
      </label>
      <label v-if="form.job === 'harian'">Tanggal (opsional)<input v-model="form.tanggal" type="date" /></label>
      <label v-if="form.job === 'bulanan'">Bulan (opsional)<input v-model="form.bulan" type="month" /></label>
      <label v-if="form.job === 'harian' || form.job === 'bulanan'" class="satelit-saklar"><input v-model="form.paksa" type="checkbox" />Paksa ulang</label>
      <button class="button primary" type="submit" :disabled="mengirim"><Play />Jalankan</button>
    </form>
  </section>

  <section class="form-panel satelit-runs">
    <div class="panel-heading"><h2>Riwayat run (30 terakhir)</h2></div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Waktu</th><th>Job</th><th>Produk</th><th>Hasil</th><th>Durasi</th><th>Diproses</th><th>Pemicu</th></tr></thead>
        <tbody>
          <tr v-for="r in data?.runs || []" :key="`${r.run_id}-${r.produk}`" :title="r.pesan || ''">
            <td>{{ formatWaktuProses(r.mulai) }}</td>
            <td>{{ r.job }}</td>
            <td>{{ r.produk }}</td>
            <td><span class="status-pill" :class="HASIL[r.hasil]">{{ r.hasil.replace('_', ' ') }}</span></td>
            <td :class="{ 'satelit-lama': r.durasi_s > 1800 }">{{ r.durasi_s }} dtk</td>
            <td>{{ r.tanggal_diproses?.length || 0 }}<small v-if="r.tanggal_gagal?.length" class="satelit-teks-gagal"> · {{ r.tanggal_gagal.length }} gagal</small></td>
            <td>{{ r.pemicu }}</td>
          </tr>
          <tr v-if="!data?.runs?.length"><td colspan="7" class="empty-cell">Belum ada run.</td></tr>
        </tbody>
      </table>
    </div>
  </section>

  <section class="form-panel satelit-runs">
    <div class="panel-heading"><h2>Pemakaian disk per produk (MB)</h2></div>
    <BarList :items="diskBar" />
    <small class="panel-footnote">Klimatologi {{ data?.disk?.klimatologi_mb ?? '-' }} MB · diperbarui tiap 10 menit</small>
  </section>
</template>
