<script setup lang="ts">
import { Archive, ArchiveRestore, ArrowLeftRight, Boxes, History, Pencil, Plus, Trash2, X } from 'lucide-vue-next'

useHead({ title: 'Suku Cadang - MOAMS' })

const { user, loadUser } = useAuthSession()
await loadUser()
const { boleh } = useIzin()
const canEdit = computed(() => boleh('sukucadang.ubah'))
const isSuperadmin = computed(() => user.value?.role === 'SUPERADMIN')
const { confirmDialog } = useConfirmDialog()

const route = useRoute()
const tab = ref<'stok' | 'riwayat'>(route.query.tab === 'riwayat' ? 'riwayat' : 'stok')
watch(tab, value => navigateTo({ query: { ...route.query, tab: value === 'riwayat' ? 'riwayat' : undefined } }, { replace: true }))

// Dimuat bersamaan; master data dipakai ulang dari sesi (lihat OPSI_KATALOG).
const [{ data: parts, refresh: refreshParts }, { data: catalogs }] = await Promise.all([
  useFetch<any[]>('/api/spare-parts', { default: () => [] }),
  useFetch<any>('/api/catalogs', OPSI_KATALOG)
])
const grup = (nama: string) => (catalogs.value?.groups?.[nama] || []) as Array<{ value: string, label: string }>
const gudangOptions = computed(() => grup('WAREHOUSE'))
const labelGudang = (value: string) => gudangOptions.value.find(item => item.value === value)?.label || value

// ------------------------------------------------------------ Stok
const filter = reactive({ q: '', category: '', warehouse: '', tampil: 'aktif' })
const daftar = computed(() => {
  const q = filter.q.trim().toLowerCase()
  return (parts.value || []).filter((p: any) =>
    (filter.tampil === 'arsip' ? !p.active : p.active)
    && (filter.tampil !== 'menipis' || p.lowStock)
    && (!filter.category || p.category === filter.category)
    && (!filter.warehouse || p.stock.some((s: any) => s.warehouse === filter.warehouse && s.quantity > 0))
    && (!q || [p.code, p.name, p.manufacturer, p.model, p.partNumber, p.categoryLabel].join(' ').toLowerCase().includes(q)))
})
const ringkasan = computed(() => {
  const aktif = (parts.value || []).filter((p: any) => p.active)
  return {
    jenis: aktif.length,
    unit: aktif.reduce((t: number, p: any) => t + p.totalStock, 0),
    menipis: aktif.filter((p: any) => p.lowStock).length,
    dipakai: aktif.reduce((t: number, p: any) => t + p.usedLast30Days, 0)
  }
})

// ------------------------------------------------------------ Form barang
const editor = ref<null | Record<string, any>>(null)
const editorError = ref('')
const saving = ref(false)
function bukaTambah() {
  editorError.value = ''
  transaksi.value = null
  editor.value = {
    code: '', name: '', category: grup('SPARE_PART_CATEGORY')[0]?.value || '', sensorType: '', manufacturer: '', model: '',
    partNumber: '', unit: 'UNIT', minStock: 1, compatibleCategories: [], notes: '',
    initialStock: { warehouse: gudangOptions.value[0]?.value || '', quantity: 0, date: new Date().toISOString().slice(0, 10), reference: '' }
  }
  scrollKeAtas()
}
function bukaUbah(part: any) {
  editorError.value = ''
  transaksi.value = null
  editor.value = {
    id: part.id, code: part.code, name: part.name, category: part.category, sensorType: part.sensorType || '',
    manufacturer: part.manufacturer || '', model: part.model || '', partNumber: part.partNumber || '', unit: part.unit,
    minStock: part.minStock, compatibleCategories: [...(part.compatibleCategories || [])], notes: part.notes || ''
  }
  scrollKeAtas()
}
function scrollKeAtas() {
  if (import.meta.client) window.scrollTo({ top: 0, behavior: 'smooth' })
}
const modelOptions = computed(() => grup('MODEL').filter((m: any) => !editor.value?.manufacturer || m.parentValue === editor.value.manufacturer))
async function simpanBarang() {
  if (!editor.value) return
  saving.value = true
  editorError.value = ''
  try {
    const { id, ...body } = editor.value
    if (id) delete body.initialStock
    await $fetch(id ? `/api/spare-parts/${id}` : '/api/spare-parts', { method: id ? 'PUT' : 'POST', body })
    editor.value = null
    await Promise.all([refreshParts(), refreshLogs()])
  } catch (error: any) {
    editorError.value = error?.data?.statusMessage || 'Suku cadang gagal disimpan.'
  } finally {
    saving.value = false
  }
}
async function arsipkan(part: any, active: boolean) {
  const ok = await confirmDialog(active
    ? { title: `Pulihkan ${part.code}?`, message: `${part.name} kembali tampil di daftar stok dan dapat dipilih pada maintenance.`, tone: 'primary', confirmLabel: 'Pulihkan' }
    : { title: `Arsipkan ${part.code}?`, message: `${part.name} disembunyikan dari daftar stok dan tidak dapat dipilih pada maintenance. Riwayat transaksinya tetap tersimpan.`, details: part.totalStock ? [`Stok tercatat masih ${part.totalStock} ${part.unitLabel}.`] : [], confirmLabel: 'Arsipkan' })
  if (!ok) return
  await $fetch(`/api/spare-parts/${part.id}`, { method: 'PUT', body: { active } })
  await refreshParts()
}
async function hapus(part: any) {
  if (!await confirmDialog({ title: `Hapus ${part.code}?`, message: `${part.name} belum pernah bertransaksi dan akan dihapus permanen.`, tone: 'danger', confirmLabel: 'Hapus' })) return
  try {
    await $fetch(`/api/spare-parts/${part.id}`, { method: 'DELETE' })
    await refreshParts()
  } catch (error: any) {
    await confirmDialog({ title: 'Tidak dapat dihapus', message: error?.data?.statusMessage || 'Suku cadang gagal dihapus.', confirmLabel: 'Mengerti', tone: 'primary' })
  }
}

// ------------------------------------------------------------ Transaksi
const JENIS = [
  { value: 'IN', label: 'Masuk', hint: 'Barang datang (pengadaan, pengembalian, hibah).' },
  { value: 'OUT', label: 'Keluar', hint: 'Barang keluar bukan untuk maintenance (dipinjamkan, rusak, dihapus).' },
  { value: 'TRANSFER', label: 'Mutasi antar gudang', hint: 'Barang dipindah dari satu gudang ke gudang lain.' },
  { value: 'ADJUSTMENT', label: 'Penyesuaian (stock opname)', hint: 'Isi jumlah hasil hitung fisik; selisihnya dicatat otomatis.' }
] as const
const transaksi = ref<null | Record<string, any>>(null)
const transaksiError = ref('')
function bukaTransaksi(part: any, type = 'IN') {
  editor.value = null
  transaksiError.value = ''
  const gudangAda = part.stock.find((s: any) => s.quantity > 0)?.warehouse
  transaksi.value = {
    part, type, warehouse: (type === 'IN' ? '' : gudangAda) || gudangOptions.value[0]?.value || '', targetWarehouse: '',
    quantity: 1, countedQuantity: 0, date: new Date().toISOString().slice(0, 10), serialNumber: '', reference: '', note: ''
  }
  scrollKeAtas()
}
const stokDiGudang = computed(() => {
  const t = transaksi.value
  if (!t) return 0
  return t.part.stock.find((s: any) => s.warehouse === t.warehouse)?.quantity || 0
})
async function simpanTransaksi() {
  const t = transaksi.value
  if (!t) return
  saving.value = true
  transaksiError.value = ''
  try {
    const { part, ...body } = t
    await $fetch(`/api/spare-parts/${part.id}/transaksi`, { method: 'POST', body })
    transaksi.value = null
    await Promise.all([refreshParts(), refreshLogs()])
  } catch (error: any) {
    transaksiError.value = error?.data?.statusMessage || 'Transaksi gagal disimpan.'
  } finally {
    saving.value = false
  }
}

// ------------------------------------------------------------ Riwayat
const filterLog = reactive({
  sparePartId: typeof route.query.barang === 'string' ? route.query.barang : '',
  warehouse: '', type: '', from: '', to: ''
})
// Riwayat dimuat di latar (tidak menahan halaman terbuka).
const { data: logs, refresh: refreshLogs } = useFetch<any[]>('/api/spare-parts/logs', { query: filterLog, watch: [filterLog], default: () => [], lazy: true })
function lihatRiwayat(part: any) {
  filterLog.sparePartId = part.id
  tab.value = 'riwayat'
  scrollKeAtas()
}
const partOptions = computed(() => (parts.value || []).map((p: any) => ({ value: p.id, label: `${p.code} - ${p.name}` })))
function jumlahTeks(log: any) {
  return `${log.quantity > 0 ? '+' : ''}${log.quantity} ${log.unitLabel || ''}`.trim()
}
function gudangTeks(log: any) {
  if (log.type !== 'TRANSFER') return log.warehouseLabel
  return log.quantity < 0 ? `${log.warehouseLabel} → ${log.counterpartWarehouseLabel}` : `${log.counterpartWarehouseLabel} → ${log.warehouseLabel}`
}
const tanggal = (iso?: string | null) => iso ? new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium' }).format(new Date(`${iso}T00:00:00`)) : '-'
</script>

<template>
  <section class="section-header">
    <div>
      <h1>Suku Cadang</h1>
      <p>Stok suku cadang di gudang. Stok berkurang otomatis saat dipakai pada maintenance (penggantian sensor atau barang lain), dan setiap pergerakan tercatat di riwayat.</p>
    </div>
    <div class="row-actions">
      <NuxtLink v-if="isSuperadmin" class="button ghost" to="/admin/master-data">Kelola Gudang &amp; Kategori</NuxtLink>
      <button v-if="canEdit" class="button primary" type="button" @click="bukaTambah"><Plus />Suku Cadang</button>
    </div>
  </section>

  <section class="report-kpi kpi-ringkas sc-kpi">
    <article class="info-card"><span>Jenis barang aktif</span><strong>{{ ringkasan.jenis }}</strong></article>
    <article class="info-card"><span>Total unit di gudang</span><strong>{{ ringkasan.unit }}</strong><small>{{ gudangOptions.length }} lokasi gudang</small></article>
    <article class="info-card"><span>Stok menipis</span><strong :class="{ bad: ringkasan.menipis }">{{ ringkasan.menipis }}</strong><small>stok ≤ batas minimum</small></article>
    <article class="info-card"><span>Dipakai 30 hari terakhir</span><strong>{{ ringkasan.dipakai }}</strong><small>maintenance dan barang keluar</small></article>
  </section>

  <!-- Form barang -->
  <form v-if="editor" class="form-panel sc-panel" @submit.prevent="simpanBarang">
    <div class="panel-heading">
      <h2>{{ editor.id ? `Ubah ${editor.code}` : 'Tambah Suku Cadang' }}</h2>
      <button class="icon-button" type="button" title="Tutup" @click="editor = null"><X /></button>
    </div>
    <div class="form-grid">
      <label><span>Nama Barang</span><input v-model.trim="editor.name" required maxlength="500" placeholder="Contoh: Sensor angin ultrasonik" /></label>
      <label><span>Kode</span><input v-model.trim="editor.code" maxlength="40" placeholder="Kosongkan agar dibuat otomatis (SC-001)" /></label>
      <label><span>Kategori</span>
        <select v-model="editor.category" required><option v-for="o in grup('SPARE_PART_CATEGORY')" :key="o.value" :value="o.value">{{ o.label }}</option></select>
      </label>
      <label><span>Cocok untuk Jenis Sensor</span>
        <select v-model="editor.sensorType"><option value="">Bukan sensor / tidak spesifik</option><option v-for="o in grup('SENSOR_TYPE')" :key="o.value" :value="o.value">{{ o.label }}</option></select>
        <small>Barang ini ditampilkan paling atas saat mengganti sensor berjenis sama.</small>
      </label>
      <label><span>Pabrikan</span>
        <input v-model.trim="editor.manufacturer" list="sc-pabrikan" maxlength="200" />
        <datalist id="sc-pabrikan"><option v-for="o in grup('MANUFACTURER')" :key="o.value" :value="o.value" /></datalist>
      </label>
      <label><span>Model</span>
        <input v-model.trim="editor.model" list="sc-model" maxlength="200" />
        <datalist id="sc-model"><option v-for="o in modelOptions" :key="o.value" :value="o.value" /></datalist>
      </label>
      <label><span>Part Number</span><input v-model.trim="editor.partNumber" maxlength="120" /></label>
      <label><span>Satuan</span>
        <select v-model="editor.unit" required><option v-for="o in grup('SPARE_PART_UNIT')" :key="o.value" :value="o.value">{{ o.label }}</option></select>
      </label>
      <label><span>Stok Minimum</span><input v-model.number="editor.minStock" type="number" min="0" step="1" required /><small>Total stok di bawah atau sama dengan angka ini ditandai menipis.</small></label>
      <fieldset class="span-2 sc-kategori-aset">
        <legend>Dipakai pada Kategori Aset</legend>
        <label v-for="o in grup('ASSET_CATEGORY')" :key="o.value" class="choice-item">
          <input v-model="editor.compatibleCategories" type="checkbox" :value="o.value" /><span>{{ o.label }}</span>
        </label>
      </fieldset>
      <label class="span-2"><span>Catatan</span><textarea v-model.trim="editor.notes" rows="2" maxlength="2000" /></label>
      <template v-if="!editor.id">
        <h3 class="span-2 sc-subjudul">Stok Awal (opsional)</h3>
        <label><span>Gudang</span><select v-model="editor.initialStock.warehouse"><option v-for="o in gudangOptions" :key="o.value" :value="o.value">{{ o.label }}</option></select></label>
        <label><span>Jumlah</span><input v-model.number="editor.initialStock.quantity" type="number" min="0" step="1" /></label>
        <label><span>Tanggal Masuk</span><input v-model="editor.initialStock.date" type="date" /></label>
        <label><span>Referensi</span><input v-model.trim="editor.initialStock.reference" maxlength="300" placeholder="No. BAST/PO; kosong = Stok awal" /></label>
      </template>
    </div>
    <p v-if="editorError" class="alert">{{ editorError }}</p>
    <div class="form-actions">
      <button class="button ghost" type="button" @click="editor = null">Batal</button>
      <button class="button primary" type="submit" :disabled="saving"><span v-if="saving" class="putar" aria-hidden="true" />{{ saving ? 'Menyimpan...' : 'Simpan' }}</button>
    </div>
  </form>

  <!-- Transaksi -->
  <form v-if="transaksi" class="form-panel sc-panel" @submit.prevent="simpanTransaksi">
    <div class="panel-heading">
      <h2>Transaksi {{ transaksi.part.code }} · {{ transaksi.part.name }}</h2>
      <button class="icon-button" type="button" title="Tutup" @click="transaksi = null"><X /></button>
    </div>
    <p class="muted">
      Stok saat ini:
      <template v-if="transaksi.part.stock.length">
        <span v-for="s in transaksi.part.stock" :key="s.warehouse" class="sc-stok-chip">{{ s.warehouseLabel }} <b>{{ s.quantity }}</b></span>
      </template>
      <template v-else>belum ada stok.</template>
    </p>
    <div class="sc-jenis" role="radiogroup" aria-label="Jenis transaksi">
      <label v-for="j in JENIS" :key="j.value" class="sc-jenis-pilihan" :class="{ aktif: transaksi.type === j.value }">
        <input v-model="transaksi.type" type="radio" :value="j.value" />
        <strong>{{ j.label }}</strong><small>{{ j.hint }}</small>
      </label>
    </div>
    <div class="form-grid">
      <label><span>{{ transaksi.type === 'TRANSFER' ? 'Gudang Asal' : 'Gudang' }}</span>
        <select v-model="transaksi.warehouse" required><option v-for="o in gudangOptions" :key="o.value" :value="o.value">{{ o.label }}</option></select>
        <small v-if="transaksi.type !== 'IN'">Stok di gudang ini: {{ stokDiGudang }} {{ transaksi.part.unitLabel }}</small>
      </label>
      <label v-if="transaksi.type === 'TRANSFER'"><span>Gudang Tujuan</span>
        <select v-model="transaksi.targetWarehouse" required><option value="" disabled>Pilih gudang tujuan</option><option v-for="o in gudangOptions.filter(g => g.value !== transaksi!.warehouse)" :key="o.value" :value="o.value">{{ o.label }}</option></select>
      </label>
      <label v-if="transaksi.type === 'ADJUSTMENT'"><span>Jumlah Hasil Hitung Fisik</span>
        <input v-model.number="transaksi.countedQuantity" type="number" min="0" step="1" required />
        <small>Selisih {{ transaksi.countedQuantity - stokDiGudang >= 0 ? '+' : '' }}{{ transaksi.countedQuantity - stokDiGudang }} dicatat sebagai penyesuaian.</small>
      </label>
      <label v-else><span>Jumlah</span><input v-model.number="transaksi.quantity" type="number" min="1" step="1" required /></label>
      <label><span>Tanggal</span><input v-model="transaksi.date" type="date" required /></label>
      <label><span>Nomor Seri</span><input v-model.trim="transaksi.serialNumber" maxlength="500" placeholder="Opsional; pisahkan dengan koma" /></label>
      <label><span>Referensi</span><input v-model.trim="transaksi.reference" maxlength="300" placeholder="No. BAST, PO, nota dinas" /></label>
      <label class="span-2"><span>Keterangan</span><input v-model.trim="transaksi.note" maxlength="1000" /></label>
    </div>
    <p v-if="transaksiError" class="alert">{{ transaksiError }}</p>
    <div class="form-actions">
      <button class="button ghost" type="button" @click="transaksi = null">Batal</button>
      <button class="button primary" type="submit" :disabled="saving"><span v-if="saving" class="putar" aria-hidden="true" />{{ saving ? 'Menyimpan...' : 'Simpan Transaksi' }}</button>
    </div>
  </form>

  <div class="tab-strip sc-tab" role="tablist">
    <button type="button" role="tab" :aria-selected="tab === 'stok'" :class="{ active: tab === 'stok' }" @click="tab = 'stok'"><Boxes />Stok Gudang</button>
    <button type="button" role="tab" :aria-selected="tab === 'riwayat'" :class="{ active: tab === 'riwayat' }" @click="tab = 'riwayat'"><History />Riwayat Transaksi</button>
  </div>

  <template v-if="tab === 'stok'">
    <form class="table-filters" @submit.prevent>
      <input v-model="filter.q" type="search" placeholder="Cari kode, nama, model, part number" />
      <select v-model="filter.category"><option value="">Semua kategori</option><option v-for="o in grup('SPARE_PART_CATEGORY')" :key="o.value" :value="o.value">{{ o.label }}</option></select>
      <select v-model="filter.warehouse"><option value="">Semua gudang</option><option v-for="o in gudangOptions" :key="o.value" :value="o.value">{{ o.label }}</option></select>
      <select v-model="filter.tampil">
        <option value="aktif">Barang aktif</option>
        <option value="menipis">Stok menipis saja</option>
        <option value="arsip">Diarsipkan</option>
      </select>
    </form>
    <div class="table-wrap">
      <table class="sc-table">
        <thead><tr><th>Kode</th><th>Barang</th><th>Kategori</th><th>Stok per Gudang</th><th>Total</th><th>Terakhir Bergerak</th><th>Aksi</th></tr></thead>
        <tbody>
          <tr v-for="p in daftar" :key="p.id" :class="{ 'sc-menipis': p.lowStock }">
            <td><strong>{{ p.code }}</strong></td>
            <td>
              <strong>{{ p.name }}</strong>
              <small class="cell-sub">{{ [p.manufacturer, p.model, p.partNumber ? `P/N ${p.partNumber}` : ''].filter(Boolean).join(' · ') || '-' }}</small>
              <small v-if="p.sensorTypeLabel" class="cell-sub">Sensor: {{ p.sensorTypeLabel }}</small>
            </td>
            <td>{{ p.categoryLabel }}</td>
            <td>
              <span v-for="s in p.stock" :key="s.warehouse" class="sc-stok-chip">{{ s.warehouseLabel }} <b>{{ s.quantity }}</b></span>
              <span v-if="!p.stock.length" class="muted">Kosong</span>
            </td>
            <td>
              <strong :class="{ 'sc-angka-menipis': p.lowStock }">{{ p.totalStock }} {{ p.unitLabel }}</strong>
              <small class="cell-sub">min. {{ p.minStock }}<template v-if="p.lowStock"> · <b class="sc-angka-menipis">menipis</b></template></small>
            </td>
            <td>{{ tanggal(p.lastMovement) }}</td>
            <td>
              <div class="table-actions">
                <button v-if="canEdit && p.active" class="icon-button" type="button" title="Catat transaksi (masuk, keluar, mutasi, penyesuaian)" @click="bukaTransaksi(p)"><ArrowLeftRight /></button>
                <button class="icon-button" type="button" title="Riwayat transaksi" @click="lihatRiwayat(p)"><History /></button>
                <button v-if="canEdit && p.active" class="icon-button" type="button" title="Ubah" @click="bukaUbah(p)"><Pencil /></button>
                <button v-if="canEdit && p.active" class="icon-button" type="button" title="Arsipkan" @click="arsipkan(p, false)"><Archive /></button>
                <button v-if="canEdit && !p.active" class="icon-button" type="button" title="Pulihkan" @click="arsipkan(p, true)"><ArchiveRestore /></button>
                <button v-if="boleh('hapus') && !p.logCount" class="icon-button danger-action" type="button" title="Hapus (belum pernah bertransaksi)" @click="hapus(p)"><Trash2 /></button>
              </div>
            </td>
          </tr>
          <tr v-if="!daftar.length">
            <td colspan="7" class="empty-cell">
              {{ (parts || []).length ? 'Tidak ada suku cadang yang cocok dengan filter.' : 'Belum ada suku cadang. Tambahkan barang beserta stok awalnya.' }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </template>

  <template v-else>
    <form class="table-filters" @submit.prevent>
      <FilterSelect v-model="filterLog.sparePartId" :options="partOptions" empty-label="Semua barang" />
      <select v-model="filterLog.warehouse"><option value="">Semua gudang</option><option v-for="o in gudangOptions" :key="o.value" :value="o.value">{{ o.label }}</option></select>
      <select v-model="filterLog.type">
        <option value="">Semua jenis</option>
        <option value="IN">Masuk</option><option value="OUT">Keluar</option><option value="TRANSFER">Mutasi</option>
        <option value="ADJUSTMENT">Penyesuaian</option><option value="MAINTENANCE">Pemakaian maintenance</option>
      </select>
      <label class="sc-tanggal"><span>Dari</span><input v-model="filterLog.from" type="date" /></label>
      <label class="sc-tanggal"><span>Sampai</span><input v-model="filterLog.to" type="date" /></label>
    </form>
    <div class="table-wrap">
      <table class="sc-table">
        <thead><tr><th>Tanggal</th><th>Barang</th><th>Jenis</th><th>Gudang</th><th>Jumlah</th><th>Aset / Maintenance</th><th>Keterangan</th><th>Oleh</th></tr></thead>
        <tbody>
          <tr v-for="log in logs" :key="log.id">
            <td>{{ tanggal(log.date) }}</td>
            <td><strong>{{ log.partCode }}</strong><small class="cell-sub">{{ log.partName }}</small></td>
            <td><span class="sc-jenis-pill" :class="`jenis-${log.type.toLowerCase()}`">{{ log.typeLabel }}</span></td>
            <td>{{ gudangTeks(log) }}</td>
            <td><strong :class="log.quantity < 0 ? 'sc-keluar' : 'sc-masuk'">{{ jumlahTeks(log) }}</strong></td>
            <td>
              <template v-if="log.maintenanceId">
                <NuxtLink :to="`/maintenance/${log.maintenanceId}`">{{ log.assetCode }} {{ log.assetName }}</NuxtLink>
                <small v-if="log.sensorNames.length" class="cell-sub">Pengganti: {{ log.sensorNames.join(', ') }}</small>
              </template>
              <span v-else class="muted">-</span>
            </td>
            <td>
              {{ [log.reference, log.note].filter(Boolean).join(' · ') || '-' }}
              <small v-if="log.serialNumber" class="cell-sub">SN {{ log.serialNumber }}</small>
            </td>
            <td>{{ log.createdBy || '-' }}</td>
          </tr>
          <tr v-if="!logs?.length"><td colspan="8" class="empty-cell">Belum ada transaksi yang cocok dengan filter.</td></tr>
        </tbody>
      </table>
    </div>
  </template>
</template>

<style scoped>
.sc-kpi { margin-bottom: 16px; grid-template-columns: repeat(4, minmax(0, 1fr)); }
.sc-kpi strong.bad { color: var(--danger); }
.sc-panel { width: 100%; margin-bottom: 16px; }
.sc-panel h2 { margin: 0; font-size: 18px; }
.sc-subjudul { margin: 6px 0 0; font-size: 16px; }
.sc-kategori-aset { display: flex; flex-wrap: wrap; gap: 6px 14px; padding: 10px 12px; border: 1px solid var(--line); border-radius: 8px; }
.sc-kategori-aset legend { padding: 0 4px; color: var(--muted); font-size: 13px; font-weight: 700; }
.sc-kategori-aset .choice-item { display: inline-flex; gap: 6px; align-items: center; }
.sc-kategori-aset .choice-item input { width: auto; min-height: 0; }
.sc-stok-chip { display: inline-flex; gap: 5px; margin: 0 6px 4px 0; padding: 2px 8px; font-size: 12px; background: var(--th-surface-3, #f1f5f9); border-radius: 999px; white-space: nowrap; }
.sc-angka-menipis { color: var(--danger); }
tr.sc-menipis td:first-child { box-shadow: inset 3px 0 0 var(--danger); }
.sc-tab { display: flex; gap: 6px; margin: 4px 0 14px; }
.sc-tab button { display: inline-flex; gap: 7px; align-items: center; padding: 9px 14px; color: var(--th-text-2, #475569); font-weight: 700; background: var(--th-surface-3, #f1f5f9); border: 0; border-radius: 8px; cursor: pointer; }
.sc-tab button svg { width: 16px; height: 16px; }
.sc-tab button.active { color: #fff; background: var(--primary); }
.sc-jenis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; margin: 10px 0 14px; }
.sc-jenis-pilihan { display: grid; gap: 3px; padding: 10px 12px; border: 1px solid var(--line); border-radius: 8px; cursor: pointer; }
.sc-jenis-pilihan input { position: absolute; opacity: 0; pointer-events: none; }
.sc-jenis-pilihan small { color: var(--muted); font-size: 12px; line-height: 1.35; }
.sc-jenis-pilihan.aktif { border-color: var(--primary); background: var(--th-tint-info, #eaf4ff); box-shadow: inset 0 0 0 1px var(--primary); }
.sc-jenis-pill { display: inline-block; padding: 2px 9px; font-size: 12px; font-weight: 700; border-radius: 999px; background: var(--th-surface-3, #f1f5f9); color: var(--th-text-2, #334155); white-space: nowrap; }
.sc-jenis-pill.jenis-in { background: var(--th-tint-ok, #dcfce7); color: var(--th-ok-text, #166534); }
.sc-jenis-pill.jenis-maintenance, .sc-jenis-pill.jenis-out { background: var(--th-tint-danger, #fee2e2); color: var(--th-danger-text, #991b1b); }
.sc-jenis-pill.jenis-transfer { background: var(--th-tint-info, #e0f2fe); color: var(--th-info-text, #075985); }
.sc-jenis-pill.jenis-adjustment { background: var(--th-tint-warn, #fef3c7); color: var(--th-warn-text, #92400e); }
.sc-masuk { color: var(--th-ok-text, #166534); }
.sc-keluar { color: var(--th-danger-text, #991b1b); }
.sc-tanggal { display: inline-flex; gap: 6px; align-items: center; color: var(--muted); font-size: 13px; font-weight: 700; }
.sc-tanggal input { width: auto; }
@media (max-width: 900px) {
  .sc-kpi, .sc-jenis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
</style>
