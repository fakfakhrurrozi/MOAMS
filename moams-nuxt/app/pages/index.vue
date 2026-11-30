<script setup lang="ts">
import { AlertTriangle, Download, Filter, LogIn, Pencil, Radio, RotateCcw, X } from 'lucide-vue-next'

const filters = reactive({ q: '', category: '', province: '', status: '', vendor: '', system: '' })
const { user, loadUser } = useAuthSession()
await loadUser()
const dashboardEndpoint = computed(() => user.value ? '/api/dashboard' : '/api/public/dashboard')
const { data: dashboard } = await useFetch<any>(dashboardEndpoint)
const reportModeLabel = computed(() => dashboard.value?.monitoringReportMode === 'near_realtime' ? 'Near realtime H-1' : 'Daily Report H-1')
const mapAssets = computed<any[]>(() => dashboard.value?.mapAssets || dashboard.value?.assets || [])
const systemSummaries = computed<any[]>(() => dashboard.value?.monitoringSystemSummaries || [])

function uniqueOptions(valueKey: string, labelKey = valueKey) {
  const options = new Map<string, string>()
  for (const asset of mapAssets.value) {
    const value = String(asset[valueKey] || '').trim()
    if (value) options.set(value, String(asset[labelKey] || value))
  }
  return [...options].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label, 'id'))
}

const categories = computed(() => uniqueOptions('category', 'categoryLabel'))
const provinces = computed(() => uniqueOptions('province', 'provinceLabel'))
const manufacturers = computed(() => uniqueOptions('vendor', 'vendorLabel'))

// Filter status pada dashboard mengikuti status dari monitoring API harian,
// bukan status administratif pada registry. Dengan begitu hasil filter selalu
// sama dengan angka pada panel Status di sebelah kiri.
// Aloptama yang belum dipetakan ke stasiun monitoring ikut ke NOT OK, karena
// memang tidak ada datanya. Dengan begitu OK + WARNING + NOT OK selalu sama
// dengan jumlah aloptama, tanpa perlu menampilkan kelompok tersendiri.
const monitoringGroups = ['OK', 'WARNING', 'NOT OK'] as const
function monitoringGroup(asset: any) {
  const status = String(asset.monitoringStatus || '').toUpperCase()
  if (status === 'NORMAL') return 'OK'
  if (status === 'WARNING') return 'WARNING'
  return 'NOT OK'
}
// Kartu Ringkasan Aloptama menghitung WARNING ke dalam NOT OK, jadi klik
// "NOT OK" di kartu itu memakai filter gabungan ini agar jumlahnya sama.
const ISSUE_FILTER = 'WARNING + NOT OK'
function matchesStatus(asset: any, status: string) {
  return status === ISSUE_FILTER ? monitoringGroup(asset) !== 'OK' : monitoringGroup(asset) === status
}
const statuses = computed(() => {
  const counts: Record<string, number> = { OK: 0, WARNING: 0, 'NOT OK': 0 }
  for (const asset of mapAssets.value) { const g = monitoringGroup(asset); counts[g] = (counts[g] ?? 0) + 1 }
  const options = monitoringGroups
    .filter(value => (counts[value] ?? 0) > 0)
    .map((value): { value: string, label: string } => ({ value, label: `${value} (${counts[value]})` }))
  if (counts.WARNING && counts['NOT OK']) options.push({ value: ISSUE_FILTER, label: `${ISSUE_FILTER} (${(counts.WARNING ?? 0) + (counts['NOT OK'] ?? 0)})` })
  return options
})

/** Klik panel Status: tampilkan aloptama berstatus itu; klik lagi untuk melepas. */
function toggleStatus(status: string) {
  filters.status = filters.status === status && !filters.system ? '' : status
  filters.system = ''
}

/** Klik kartu Ringkasan Aloptama: tampilkan sistem itu, opsional dengan statusnya. */
function toggleSystem(system: string, status = '') {
  if (filters.system === system && filters.status === status) {
    filters.system = ''
    filters.status = ''
    return
  }
  filters.system = system
  filters.status = status
}
const notOkHint = computed(() => {
  const unlinked = dashboard.value?.monitoringUnlinkedTotal || 0
  return unlinked
    ? `Termasuk ${unlinked} aloptama yang belum dipetakan ke stasiun monitoring.`
    : 'Aloptama yang tidak mengirim data sesuai harapan.'
})
const filteredMapAssets = computed(() => {
  const query = filters.q.trim().toLowerCase()
  return mapAssets.value.filter((asset) => {
    if (query && ![asset.code, asset.name, asset.categoryLabel, asset.vendorLabel, asset.provinceLabel, asset.regencyLabel, asset.monitoringSystem]
      .join(' ').toLowerCase().includes(query)) return false
    if (filters.category && asset.category !== filters.category) return false
    if (filters.province && asset.province !== filters.province) return false
    if (filters.status && !matchesStatus(asset, filters.status)) return false
    if (filters.system && asset.monitoringSystem !== filters.system) return false
    if (filters.vendor && asset.vendor !== filters.vendor) return false
    return true
  })
})
const visibleMarkerTotal = computed(() => filteredMapAssets.value.filter((asset) => {
  const latitude = Number(asset.latitude)
  const longitude = Number(asset.longitude)
  return Number.isFinite(latitude) && Number.isFinite(longitude) && (latitude !== 0 || longitude !== 0)
}).length)
const hasFilters = computed(() => Object.values(filters).some(Boolean))
// Aset yang lolos filter tetapi tidak punya koordinat tidak dapat digambar di
// peta. Selisihnya ditampilkan supaya hasil filter tidak terlihat "kurang".
const unmappableTotal = computed(() => filteredMapAssets.value.length - visibleMarkerTotal.value)
const markerCountLabel = computed(() => unmappableTotal.value
  ? `${visibleMarkerTotal.value} dari ${filteredMapAssets.value.length} marker`
  : `${visibleMarkerTotal.value} marker`)
const markerCountTitle = computed(() => unmappableTotal.value
  ? `${unmappableTotal.value} aset cocok dengan filter tetapi belum memiliki koordinat, sehingga tidak dapat digambar di peta.`
  : 'Jumlah aset yang tampil di peta sesuai filter.')

// Ponsel: pilihan filter dilipat ke panel yang dibuka tombol Filter.
const filterPonsel = ref(false)
const jumlahFilterPilihan = computed(() => [filters.category, filters.province, filters.status, filters.vendor].filter(Boolean).length)

function resetFilters() {
  Object.assign(filters, { q: '', category: '', province: '', status: '', vendor: '', system: '' })
}

function exportFilteredCsv() {
  const header = ['Kode', 'Nama', 'Kategori', 'Sistem Monitoring', 'Status', 'Performance (%)', 'Status Operasional', 'Provinsi', 'Vendor', 'Latitude', 'Longitude']
  const rows = filteredMapAssets.value.map(asset => [
    asset.code, asset.name, asset.categoryLabel, asset.monitoringSystem || '-', asset.apiStatus || '-', asset.availabilityPercent ?? '-',
    asset.statusLabel || asset.status || '-',
    asset.provinceLabel || asset.province, asset.vendorLabel || asset.vendor, asset.latitude, asset.longitude
  ])
  const csv = [header, ...rows].map(row => row.map(value => `"${String(value ?? '').replaceAll('"', '""')}"`).join(',')).join('\n')
  const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `moams-dashboard-${new Date().toISOString().slice(0, 10)}.csv`
  link.click()
  URL.revokeObjectURL(url)
}

function followUpAudit(issue: any) {
  if (!issue.issueFollowUpUpdatedAt) return ''
  const date = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(issue.issueFollowUpUpdatedAt))
  return `${issue.issueFollowUpBy || 'Pengguna'} - ${date}`
}

function monitoringStatusClass(status: string) {
  return `monitoring-${String(status).toLowerCase().replace(/\s+/g, '-')}`
}

function systemLabel(system: string) {
  return ({
    'AWS CENTER': 'AWS Maritim',
    'HF RADAR ARRAY': 'HF Radar Array',
    'HF RADAR MONOPOLES': 'HF Radar Monopoles',
    'X-BAND': 'Radar Maritim X-Band'
  } as Record<string, string>)[system] || system
}

function safePercent(value?: number) {
  return Math.max(0, Math.min(100, Number(value || 0)))
}
</script>

<template>
  <section class="dashboard-map-shell">
    <AssetMap
      :assets="filteredMapAssets"
      height="100%"
      :show-detail-links="!!user"
      :show-popups="true"
    />

    <div class="dashboard-commandbar">
      <div class="dashboard-command-title">
        <strong>Jaringan Aloptama</strong>
        <span>{{ reportModeLabel }} &middot; {{ dashboard?.monitoringReportDate || '-' }} &middot; Sync {{ dashboard?.monitoringSyncedAt ? new Date(dashboard.monitoringSyncedAt).toLocaleString('id-ID') : '-' }}</span>
      </div>
      <form class="dashboard-filters" :class="{ 'filter-terbuka': filterPonsel }" @submit.prevent>
        <input v-model="filters.q" type="search" placeholder="Cari kode atau nama aset" aria-label="Cari aset" />
        <select v-model="filters.category" aria-label="Kategori aset">
          <option value="">Semua kategori</option>
          <option v-for="item in categories" :key="item.value" :value="item.value">{{ item.label }}</option>
        </select>
        <select v-model="filters.province" aria-label="Provinsi">
          <option value="">Semua provinsi</option>
          <option v-for="item in provinces" :key="item.value" :value="item.value">{{ item.label }}</option>
        </select>
        <select v-model="filters.status" aria-label="Status monitoring" title="Status dari monitoring harian, sama dengan panel Status">
          <option value="">Semua status</option>
          <option v-for="item in statuses" :key="item.value" :value="item.value">{{ item.label }}</option>
        </select>
        <select v-model="filters.vendor" aria-label="Vendor">
          <option value="">Semua vendor</option>
          <option v-for="item in manufacturers" :key="item.value" :value="item.value">{{ item.label }}</option>
        </select>
      </form>
      <div class="dashboard-filter-actions">
        <button
          class="icon-button filter-ponsel-tombol" type="button" :aria-expanded="filterPonsel"
          title="Filter kategori, provinsi, status, vendor" @click="filterPonsel = !filterPonsel"
        >
          <Filter /><b v-if="jumlahFilterPilihan">{{ jumlahFilterPilihan }}</b>
        </button>
        <button v-if="filters.system" class="filter-chip" type="button" title="Lepas filter sistem" @click="filters.system = ''">
          {{ systemLabel(filters.system) }}<X />
        </button>
        <span :class="{ 'marker-count-partial': unmappableTotal > 0 }" :title="markerCountTitle">{{ markerCountLabel }}</span>
        <button class="icon-button" type="button" title="Reset filter" :disabled="!hasFilters" @click="resetFilters"><RotateCcw /></button>
        <button v-if="user" class="icon-button" type="button" title="Export hasil filter" @click="exportFilteredCsv"><Download /></button>
      </div>
    </div>

    <aside class="map-dashboard-overlays" :class="{ 'public-view': !user }">
      <div class="map-dashboard-left-stack">
        <section class="map-floating-panel status-panel">
          <div class="panel-heading"><h2>Status</h2><strong>{{ dashboard?.monitoringTotal || 0 }}</strong></div>
          <div class="status-overview api-status-overview">
            <button type="button" :class="{ active: filters.status === 'OK' && !filters.system }" title="Tampilkan aloptama OK" @click="toggleStatus('OK')">
              <span class="status-pill monitoring-ok">OK</span><strong>{{ dashboard?.monitoringOkTotal || 0 }}</strong>
            </button>
            <button type="button" :class="{ active: filters.status === 'WARNING' && !filters.system }" title="Tampilkan aloptama WARNING" @click="toggleStatus('WARNING')">
              <span class="status-pill monitoring-warning">WARNING</span><strong>{{ dashboard?.monitoringWarningTotal || 0 }}</strong>
            </button>
            <button type="button" :class="{ active: filters.status === 'NOT OK' && !filters.system }" :title="`${notOkHint} Klik untuk menampilkannya.`" @click="toggleStatus('NOT OK')">
              <span class="status-pill monitoring-not-ok">NOT OK</span><strong>{{ dashboard?.monitoringNotOkTotal || 0 }}</strong>
            </button>
          </div>
        </section>

        <section class="map-floating-panel all-equipment-panel">
          <div class="panel-heading">
            <h2><Radio />Ringkasan Aloptama</h2>
            <strong>{{ dashboard?.monitoringOverallAverageSla || 0 }}%</strong>
          </div>
          <div class="equipment-summary-list">
            <article
              v-for="summary in systemSummaries" :key="summary.system" class="equipment-summary-item"
              :class="{ active: filters.system === summary.system }"
            >
              <button type="button" class="summary-system-button" :title="`Tampilkan semua ${systemLabel(summary.system)}`" @click="toggleSystem(summary.system)">
                <strong>{{ systemLabel(summary.system) }}</strong><span>{{ summary.total }}</span>
              </button>
              <div>
                <button
                  type="button" class="summary-status-button" :class="{ active: filters.system === summary.system && filters.status === 'OK' }"
                  :title="`Tampilkan ${systemLabel(summary.system)} yang OK`" @click="toggleSystem(summary.system, 'OK')"
                >OK {{ summary.ok }}</button>
                <button
                  type="button" class="summary-status-button not-ok" :class="{ active: filters.system === summary.system && filters.status === ISSUE_FILTER }"
                  :title="`Tampilkan ${systemLabel(summary.system)} yang NOT OK (termasuk WARNING)`" @click="toggleSystem(summary.system, ISSUE_FILTER)"
                >NOT OK {{ summary.notOk }}</button>
                <b>{{ summary.averageAvailabilityPercent }}%</b>
              </div>
              <span class="sla-track"><i :style="{ width: safePercent(summary.averageAvailabilityPercent) + '%' }" /></span>
            </article>
          </div>
          <NuxtLink v-if="!user" class="button primary public-access-cta" to="/login"><LogIn />Masuk untuk Detail</NuxtLink>
        </section>
      </div>

      <section v-if="user" class="map-floating-panel top-issues-panel dashboard-right-panel">
        <div class="panel-heading">
          <h2><AlertTriangle />Top Issues</h2>
          <strong>{{ dashboard?.topIssues?.length || 0 }}</strong>
        </div>
        <div class="issue-list">
          <article v-for="issue in dashboard?.topIssues" :key="issue.id" class="issue-item">
            <header>
              <div><span class="issue-system">{{ issue.system }}</span><strong>{{ issue.stationName }}</strong></div>
              <span class="status-pill" :class="monitoringStatusClass(issue.status)">{{ issue.status }}</span>
            </header>
            <p v-if="issue.inApi" class="issue-summary">Performance {{ issue.availabilityPercent }}%</p>
            <p v-else class="issue-summary issue-no-api">
              Tidak ditemukan di API monitoring. Periksa apakah stasiunnya masih terdaftar, atau tautkan ke stasiun yang benar.
              <NuxtLink v-if="issue.assetId" :to="`/assets/${issue.assetId}?edit=1&section=monitoring`" class="issue-link-action">Tautkan ke API</NuxtLink>
            </p>
            <div class="issue-follow-up">
              <span>Tindak Lanjut</span>
              <p>{{ issue.issueFollowUp || 'Belum ada tindak lanjut.' }}</p>
              <small v-if="followUpAudit(issue)">{{ followUpAudit(issue) }}</small>
            </div>
            <footer>
              <small>{{ issue.assetCode ? `${issue.assetCode} - ${issue.assetName}` : 'Belum terhubung ke registry aset' }}</small>
              <NuxtLink v-if="issue.assetId" class="icon-button" :to="`/assets/${issue.assetId}?edit=1`" title="Edit tindak lanjut"><Pencil /></NuxtLink>
            </footer>
          </article>
          <template v-if="dashboard?.unregisteredIssues?.length">
            <p class="issue-group-title">Stasiun API bermasalah yang belum terdaftar sebagai aset ({{ dashboard.unregisteredIssues.length }})</p>
            <article v-for="issue in dashboard.unregisteredIssues" :key="issue.id" class="issue-item issue-unregistered">
              <header>
                <div><span class="issue-system">{{ issue.system }}</span><strong>{{ issue.stationName }}</strong></div>
                <span class="status-pill" :class="monitoringStatusClass(issue.status)">{{ issue.status }}</span>
              </header>
              <p class="issue-summary">Performance {{ issue.availabilityPercent }}%</p>
            </article>
          </template>
          <div v-if="!dashboard?.topIssues?.length" class="issues-empty">
            <strong>Tidak ada isu aktif</strong>
            <span>Seluruh aloptama berstatus OK.</span>
          </div>
        </div>
      </section>
    </aside>

    <section class="map-category-legend" aria-label="Legenda kategori aset">
      <span v-for="item in categories" :key="item.value"><i :class="`category-${item.value}`" />{{ item.label }}</span>
    </section>
  </section>
</template>
