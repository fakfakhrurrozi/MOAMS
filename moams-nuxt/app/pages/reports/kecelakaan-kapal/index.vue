<script setup lang="ts">
import { Archive, FilePlus2, LifeBuoy, Search } from 'lucide-vue-next'
import { LABEL_STATUS_LAPORAN, LABEL_STATUS_RUN, formatWaktu } from '~~/shared/insiden'
import { formatDms } from '~~/shared/coordinate-parser'

useHead({ title: 'Laporan Kecelakaan Kapal - MOAMS' })

const route = useRoute()
const router = useRouter()
const { user } = useAuthSession()
const { boleh } = useIzin()
const bolehUbah = computed(() => boleh('laporan.ubah'))

const tampilArsip = ref(false)
const { data, refresh, pending } = await useFetch('/api/insiden', { query: computed(() => ({ arsip: tampilArsip.value ? '1' : '0' })) })
const { data: layanan } = await useFetch('/api/insiden/layanan')

const cari = ref('')
const daftar = computed(() => {
  const q = cari.value.trim().toLowerCase()
  const semua = (data.value as any)?.kasus || []
  if (!q) return semua
  return semua.filter((k: any) => [k.nomor, k.judul, k.jenis, k.namaKapal, k.referensi].some(v => String(v || '').toLowerCase().includes(q)))
})

// Isian awal dari halaman Aloptama Terdekat (tombol "Buat Laporan Kecelakaan").
const q = (k: string) => typeof route.query[k] === 'string' ? String(route.query[k]) : ''
const zonaDariSingkatan: Record<string, string> = { WIB: 'Asia/Jakarta', WITA: 'Asia/Makassar', WIT: 'Asia/Jayapura' }
const awal = computed(() => q('coord') ? {
  judul: q('label'),
  koordinat: q('coord'),
  tanggal: q('date'),
  jam: q('time'),
  zona: zonaDariSingkatan[q('tz')] || 'Asia/Jakarta'
} : null)
const formTerbuka = ref(Boolean(awal.value) || route.query.baru === '1')

async function tersimpan(kasus: any) {
  formTerbuka.value = false
  await router.push(`/reports/kecelakaan-kapal/${kasus.id}`)
}

function tutupForm() {
  formTerbuka.value = false
  if (Object.keys(route.query).length) router.replace({ query: {} })
}

function kelasRun(status?: string) {
  return ({ SUCCEEDED: 'ACTIVE', PARTIAL: 'MAINTENANCE', FAILED: 'INACTIVE', RUNNING: 'MAINTENANCE' } as any)[status || ''] || ''
}
</script>

<template>
  <section class="section-header">
    <div>
      <h1>Laporan Kecelakaan Kapal</h1>
      <p>Menyusun laporan kondisi meteorologi maritim di sekitar lokasi dan waktu kejadian dari data observasi aloptama.</p>
    </div>
    <button v-if="bolehUbah && !formTerbuka" class="button primary" type="button" @click="formTerbuka = true"><FilePlus2 />Kasus Baru</button>
  </section>

  <p v-if="layanan && !layanan.layanan.siap" class="insiden-banner">
    <strong>Layanan grafik dan DOCX belum berjalan.</strong>
    Kasus tetap dapat dibuat dan dianalisis; pembuatan berkas laporan menunggu layanan analisis aktif.
  </p>
  <p v-if="layanan && !layanan.elasticsearch" class="insiden-banner">
    <strong>Kredensial Elasticsearch belum diisi.</strong> Sumber MAWS dan VAWS tidak dapat diambil.
  </p>

  <InsidenForm v-if="formTerbuka" :awal="awal" class="insiden-new" @tersimpan="tersimpan" @batal="tutupForm" />

  <div class="info-card">
    <div class="panel-heading">
      <h2 class="insiden-h2"><LifeBuoy />Daftar Kasus</h2>
      <div class="insiden-tools">
        <label class="insiden-search"><Search /><input v-model="cari" placeholder="Cari nomor, judul, kapal..." /></label>
        <label class="insiden-toggle"><input v-model="tampilArsip" type="checkbox" /><Archive />Tampilkan arsip</label>
      </div>
    </div>

    <div v-if="pending && !daftar.length" class="panel" role="status" aria-label="Memuat daftar kasus"><SkeletonTabel :baris="6" :kolom="6" /></div>
    <p v-else-if="!daftar.length" class="muted">
      Belum ada kasus{{ cari ? ' yang cocok' : '' }}. {{ bolehUbah && !cari ? 'Tekan "Kasus Baru" untuk memulai.' : '' }}
    </p>
    <div v-else class="table-wrap">
      <table>
        <thead>
          <tr><th>Nomor</th><th>Kejadian</th><th>Waktu Kejadian</th><th>Lokasi</th><th>Analisis</th><th>Laporan</th></tr>
        </thead>
        <tbody>
          <tr v-for="k in daftar" :key="k.id" :class="{ 'insiden-arsip': k.arsip }">
            <td><NuxtLink :to="`/reports/kecelakaan-kapal/${k.id}`"><strong>{{ k.nomor }}</strong></NuxtLink><small v-if="k.arsip" class="cell-sub">diarsipkan</small></td>
            <td><strong>{{ k.judul }}</strong><small class="cell-sub">{{ k.jenis }}{{ k.namaKapal ? ` · ${k.namaKapal}` : '' }}</small></td>
            <td class="nowrap">{{ formatWaktu(k.waktuUtc, k.waktuInput?.zona || k.zonaTampilan) }}</td>
            <td class="nowrap">{{ formatDms(k.latitude, 'lat') }}<small class="cell-sub">{{ formatDms(k.longitude, 'lon') }}</small></td>
            <td>
              <span v-if="k.runTerakhir" class="status-pill" :class="kelasRun(k.runTerakhir.status)">Run #{{ k.runTerakhir.nomorRun }} · {{ LABEL_STATUS_RUN[k.runTerakhir.status as keyof typeof LABEL_STATUS_RUN] }}</span>
              <span v-else class="muted">Belum dianalisis</span>
            </td>
            <td>
              <span v-if="k.laporanTerakhir" class="status-pill" :class="k.laporanTerakhir.status === 'FINAL' ? 'ACTIVE' : 'MAINTENANCE'">v{{ k.laporanTerakhir.versi }} · {{ LABEL_STATUS_LAPORAN[k.laporanTerakhir.status as keyof typeof LABEL_STATUS_LAPORAN] }}</span>
              <span v-else class="muted">-</span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<style scoped>
.insiden-new { margin-bottom: 16px; }
.insiden-banner { margin: 0 0 14px; padding: 10px 12px; color: var(--th-warn-text, #92400e); background: var(--th-tint-warn, #fffbeb); border: 1px solid var(--th-tint-warn-line, #fde68a); border-left: 4px solid #f59e0b; border-radius: 8px; }
.insiden-h2 { display: inline-flex; gap: 8px; align-items: center; }
.insiden-h2 svg { width: 18px; height: 18px; color: var(--primary); }
.insiden-tools { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
.insiden-search { display: inline-flex; gap: 6px; align-items: center; padding: 0 10px; border: 1px solid var(--line); border-radius: 8px; }
.insiden-search input { min-width: 220px; padding: 8px 0; border: 0; outline: none; }
.insiden-search svg, .insiden-toggle svg { width: 15px; height: 15px; color: var(--muted); }
.insiden-toggle { display: inline-flex; gap: 6px; align-items: center; font-size: 13px; font-weight: 700; white-space: nowrap; cursor: pointer; }
.insiden-toggle input { width: 16px; height: 16px; min-height: 0; margin: 0; padding: 0; }
.cell-sub { display: block; color: var(--muted); font-size: 12px; }
.nowrap { white-space: nowrap; }
.insiden-arsip { opacity: 0.6; }
</style>
