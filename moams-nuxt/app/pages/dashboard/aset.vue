<script setup lang="ts">
import { AlertTriangle, Boxes, Briefcase, CalendarClock, Database, MapPinned, ShieldAlert, Wrench } from 'lucide-vue-next'

useHead({ title: 'Visualisasi Aset - MOAMS' })

const { data, pending, error, refresh } = await useFetch<any>('/api/dashboard/aset')

// Warna status (tetap, tidak dipakai untuk seri biasa) + label & ikon di sampingnya.
const STATUS = { baik: '#0ca30c', waspada: '#fab219', serius: '#ec835a', kritis: '#d03b3b', netral: '#94a3b8', biru: '#2a78d6' }
const warnaKalibrasi: Record<string, string> = { BERLAKU: STATUS.baik, SEGERA: STATUS.waspada, KEDALUWARSA: STATUS.kritis, BELUM: STATUS.netral }
const warnaKetersediaan: Record<string, string> = { TERSEDIA: STATUS.baik, DIGUNAKAN: STATUS.biru, MAINTENANCE: STATUS.waspada, NONAKTIF: STATUS.kritis }

const NAMA_BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const labelBulan = (ym: string) => `${NAMA_BULAN[Number(ym.slice(5, 7)) - 1]} ${ym.slice(2, 4)}`
/** N teratas, sisanya digabung "Lainnya" (untuk grafik; tabel tetap lengkap). */
function teratas(rows: any[], n: number) {
  if (rows.length <= n) return rows
  const sisa = rows.slice(n - 1)
  return [...rows.slice(0, n - 1), { key: '_LAINNYA', label: `Lainnya (${sisa.length})`, value: sisa.reduce((t, b) => t + b.value, 0) }]
}
const satu = (rows: any[] = []) => ({ labels: rows.map(r => r.label), series: [{ label: 'Jumlah', values: rows.map(r => r.value) }] })
const tanggal = (iso?: string | null) => iso ? new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium' }).format(new Date(`${iso}T00:00:00`)) : 'Belum pernah'
const angka = (n: number) => new Intl.NumberFormat('id-ID').format(n)
const waktu = computed(() => data.value?.generatedAt ? new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(data.value.generatedAt)) : '')
</script>

<template>
  <section class="section-header">
    <div>
      <h1>Visualisasi Aset</h1>
      <p>Gambaran aset aloptama: komposisi, sebaran dan umur, maintenance dan kalibrasi, serta suku cadang dan aloptama portable.</p>
    </div>
    <div class="va-perbarui">
      <small v-if="waktu" class="muted">Dihitung {{ waktu }}</small>
      <button class="button ghost" type="button" :disabled="pending" @click="refresh()"><span v-if="pending" class="putar" aria-hidden="true" />{{ pending ? 'Memuat...' : 'Muat ulang' }}</button>
    </div>
  </section>

  <p v-if="error" class="alert">Data visualisasi gagal dimuat: {{ (error.data as any)?.statusMessage || error.message }}</p>

  <template v-if="data">
    <section class="va-kpi">
      <NuxtLink class="info-card va-tile" to="/assets"><Database /><span>Aloptama tetap</span><strong>{{ angka(data.ringkasan.asetJaringan) }}</strong><small>{{ data.ringkasan.kategori }} kategori · {{ data.ringkasan.provinsi }} provinsi</small></NuxtLink>
      <div class="info-card va-tile"><MapPinned /><span>Berstatus aktif</span><strong>{{ data.ringkasan.aktifPersen.toLocaleString('id-ID') }}%</strong><small>dari aloptama tetap</small></div>
      <NuxtLink class="info-card va-tile" to="/portable"><Briefcase /><span>Aloptama portable</span><strong>{{ angka(data.ringkasan.portable) }}</strong><small>{{ data.portable.ketersediaan.find((k: any) => k.key === 'DIGUNAKAN')?.value || 0 }} sedang digunakan</small></NuxtLink>
      <NuxtLink class="info-card va-tile" to="/maintenance"><Wrench /><span>Maintenance 30 hari</span><strong>{{ angka(data.ringkasan.maintenance30Hari) }}</strong><small>catatan maintenance</small></NuxtLink>
      <NuxtLink class="info-card va-tile" :class="{ waspada: data.ringkasan.kalibrasiPerluTindakan }" to="/calibration"><ShieldAlert /><span>Kalibrasi perlu tindakan</span><strong>{{ angka(data.ringkasan.kalibrasiPerluTindakan) }}</strong><small>kedaluwarsa atau habis ≤ 90 hari</small></NuxtLink>
      <NuxtLink class="info-card va-tile" :class="{ waspada: data.ringkasan.stokMenipis }" to="/suku-cadang"><Boxes /><span>Stok suku cadang menipis</span><strong>{{ angka(data.ringkasan.stokMenipis) }}</strong><small>dari {{ data.sukuCadang.jenis }} jenis barang</small></NuxtLink>
    </section>

    <h2 class="va-bagian">Komposisi aset</h2>
    <section class="va-grid">
      <AsetGrafikBatang judul="Per kategori" keterangan="Jumlah aloptama tetap per kategori." horizontal v-bind="satu(data.komposisi.perKategori)" satuan="aset" />
      <AsetGrafikBatang judul="Status operasional" keterangan="Status administratif di Asset Registry." horizontal v-bind="satu(data.komposisi.perStatus)" satuan="aset" />
      <AsetGrafikBatang judul="Kondisi fisik" horizontal v-bind="satu(data.komposisi.perKondisi)" satuan="aset" />
      <AsetGrafikBatang judul="Pabrikan" keterangan="10 teratas; sisanya digabung." horizontal v-bind="satu(data.komposisi.perPabrikan)" satuan="aset" />
    </section>

    <h2 class="va-bagian">Sebaran dan umur</h2>
    <section class="va-grid">
      <AsetGrafikBatang
        class="va-lebar" judul="Sebaran per provinsi" satuan="aset" horizontal
        :keterangan="`${data.sebaran.perProvinsi.length} provinsi/wilayah; grafik menampilkan 15 terbanyak, semua ada di tampilan tabel.`"
        v-bind="satu(teratas(data.sebaran.perProvinsi, 15))" :tabel-lengkap="data.sebaran.perProvinsi"
      />
      <AsetGrafikBatang judul="Umur aset" keterangan="Dari tahun pengadaan (atau tahun instalasi bila kosong)." v-bind="satu(data.sebaran.umur)" satuan="aset" />
      <AsetGrafikBatang judul="Tahun pengadaan" v-bind="satu(data.sebaran.tahunPengadaan)" satuan="aset" />
    </section>

    <h2 class="va-bagian">Maintenance dan kalibrasi</h2>
    <section class="va-grid">
      <AsetGrafikBatang
        class="va-lebar" judul="Maintenance per bulan" keterangan="12 bulan terakhir, menurut jenis maintenance." satuan="maintenance"
        :labels="data.perawatan.maintenancePerBulan.months.map(labelBulan)"
        :series="data.perawatan.maintenancePerBulan.series.map((s: any) => ({ label: s.label, values: s.values }))"
        kosong="Belum ada maintenance dalam 12 bulan terakhir."
      />
      <AsetGrafikBatang
        judul="Status kalibrasi aset" keterangan="Berdasarkan kalibrasi terakhir setiap aset (tetap dan portable)." horizontal satuan="aset"
        v-bind="satu(data.perawatan.kalibrasi)" :warna-batang="data.perawatan.kalibrasi.map((k: any) => warnaKalibrasi[k.key])"
      />
      <section class="info-card va-daftar">
        <h3><CalendarClock />Kalibrasi perlu tindakan</h3>
        <ul v-if="data.perawatan.kalibrasiPerluTindakan.length">
          <li v-for="a in data.perawatan.kalibrasiPerluTindakan" :key="a.id">
            <NuxtLink :to="`/assets/${a.id}`"><b>{{ a.code }}</b> {{ a.name }}</NuxtLink>
            <span class="status-pill" :class="a.expired ? 'expired' : 'warning'">{{ a.expired ? 'Kedaluwarsa' : 'Segera habis' }} · {{ tanggal(a.expiryDate) }}</span>
          </li>
        </ul>
        <p v-else class="muted">Tidak ada kalibrasi yang kedaluwarsa atau habis dalam 90 hari.</p>
      </section>
      <section class="info-card va-daftar">
        <h3><AlertTriangle />Lebih dari 1 tahun tanpa maintenance <small>({{ data.perawatan.lamaTidakDirawat.total }} aset)</small></h3>
        <ul v-if="data.perawatan.lamaTidakDirawat.items.length">
          <li v-for="a in data.perawatan.lamaTidakDirawat.items" :key="a.id">
            <NuxtLink :to="`/assets/${a.id}`"><b>{{ a.code }}</b> {{ a.name }}</NuxtLink>
            <small>Terakhir: {{ tanggal(a.last) }}</small>
          </li>
        </ul>
        <p v-else class="muted">Semua aloptama tetap dirawat dalam 12 bulan terakhir.</p>
        <NuxtLink v-if="data.perawatan.lamaTidakDirawat.total > data.perawatan.lamaTidakDirawat.items.length" to="/maintenance" class="va-semua">Lihat Maintenance →</NuxtLink>
      </section>
    </section>

    <h2 class="va-bagian">Suku cadang dan aloptama portable</h2>
    <section class="va-grid">
      <AsetGrafikBatang
        judul="Pemakaian suku cadang per bulan" keterangan="Unit keluar untuk maintenance dan keperluan lain, 12 bulan terakhir." satuan="unit"
        :labels="data.sukuCadang.pemakaianPerBulan.months.map(labelBulan)" :series="[{ label: 'Unit dipakai', values: data.sukuCadang.pemakaianPerBulan.values }]"
        kosong="Belum ada pemakaian suku cadang."
      />
      <AsetGrafikBatang judul="Stok per gudang" :keterangan="`Total ${angka(data.sukuCadang.totalUnit)} unit dari ${data.sukuCadang.jenis} jenis barang.`" horizontal v-bind="satu(data.sukuCadang.perGudang)" satuan="unit" kosong="Belum ada stok suku cadang." />
      <section class="info-card va-daftar">
        <h3><Boxes />Stok menipis</h3>
        <ul v-if="data.sukuCadang.stokMenipis.length">
          <li v-for="p in data.sukuCadang.stokMenipis" :key="p.id">
            <NuxtLink :to="`/suku-cadang?tab=riwayat&barang=${p.id}`"><b>{{ p.code }}</b> {{ p.name }}</NuxtLink>
            <span class="status-pill expired">{{ p.totalStock }} {{ p.unitLabel }} · min. {{ p.minStock }}</span>
          </li>
        </ul>
        <p v-else class="muted">Tidak ada stok di bawah batas minimum.</p>
      </section>
      <AsetGrafikBatang
        judul="Ketersediaan portable" :keterangan="`${data.portable.total} aloptama portable.`" horizontal satuan="unit"
        v-bind="satu(data.portable.ketersediaan)" :warna-batang="data.portable.ketersediaan.map((k: any) => warnaKetersediaan[k.key])"
        kosong="Belum ada aloptama portable."
      />
    </section>
  </template>
</template>

<style scoped>
.va-perbarui { display: flex; gap: 10px; align-items: center; }
.va-kpi { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 12px; margin-bottom: 8px; }
.va-tile { display: grid; gap: 3px; align-content: start; color: inherit; text-decoration: none; position: relative; }
.va-tile > svg { position: absolute; top: 14px; right: 14px; width: 18px; height: 18px; color: var(--th-muted, #94a3b8); }
.va-tile span { color: var(--muted); font-size: 12.5px; font-weight: 700; padding-right: 22px; }
.va-tile strong { font-size: 26px; line-height: 1.2; }
.va-tile small { color: var(--muted); font-size: 12px; }
a.va-tile:hover { border-color: var(--primary); }
.va-tile.waspada strong { color: var(--danger); }
.va-bagian { margin: 24px 0 10px; font-size: 18px; }
.va-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
.va-lebar { grid-column: 1 / -1; }
.va-daftar h3 { display: flex; gap: 7px; align-items: center; margin: 0 0 8px; font-size: 15px; }
.va-daftar h3 svg { width: 17px; height: 17px; color: var(--primary); }
.va-daftar h3 small { color: var(--muted); font-weight: 500; }
.va-daftar ul { display: grid; gap: 2px; margin: 0; padding: 0; list-style: none; }
.va-daftar li { display: flex; flex-wrap: wrap; gap: 4px 10px; justify-content: space-between; align-items: center; padding: 7px 0; border-bottom: 1px solid var(--th-line, #eef2f7); font-size: 13.5px; }
.va-daftar li small { color: var(--muted); }
.va-semua { display: inline-block; margin-top: 8px; color: var(--primary); font-weight: 700; font-size: 13px; }
@media (max-width: 1280px) { .va-kpi { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@media (max-width: 900px) { .va-grid { grid-template-columns: minmax(0, 1fr); } }
@media (max-width: 560px) { .va-kpi { grid-template-columns: repeat(2, minmax(0, 1fr)); } .va-tile strong { font-size: 22px; } }
</style>
