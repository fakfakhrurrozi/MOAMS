<script setup lang="ts">
import { ArrowRight, Download, Pencil, Trash2 } from 'lucide-vue-next'

const route = useRoute()
const { user, loadUser } = useAuthSession()
await loadUser()
const { boleh } = useIzin()
const canEdit = computed(() => boleh('maintenance.ubah'))
const { data: maintenance, refresh } = await useFetch<any>(() => `/api/maintenance/${route.params.id}`)
const { confirmDialog } = useConfirmDialog()
// Suku cadang yang dipakai maintenance ini (dari buku besar Suku Cadang).
const { data: sukuCadang } = await useFetch<any[]>('/api/spare-parts/logs', { query: { maintenanceId: route.params.id }, default: () => [] })

async function removeRecord() {
  if (!maintenance.value) return
  if (!await confirmDialog(dampakHapusMaintenance(maintenance.value))) return
  await $fetch(`/api/maintenance/${maintenance.value.id}`, { method: 'DELETE' })
  await navigateTo('/maintenance')
}

function identityText(identity: Record<string, string> | undefined) {
  if (!identity) return '-'
  return [
    [identity.manufacturer, identity.model].filter(Boolean).join(' '),
    identity.serialNumber ? `SN ${identity.serialNumber}` : 'SN belum tercatat',
    identity.imei ? `IMEI ${identity.imei}` : ''
  ].filter(Boolean).join(' · ')
}

function openImage(url: string) {
  window.open(url, '_blank', 'noopener,noreferrer')
}
</script>

<template>
  <div v-if="maintenance">
    <section class="section-header">
      <div>
        <h1>{{ maintenance.displayId }}</h1>
        <p>{{ maintenance.assetCode }} | {{ maintenance.assetName }}</p>
      </div>
      <div class="action-row">
        <NuxtLink v-if="canEdit" class="button ghost" :to="{ path: '/maintenance', query: { edit: maintenance.id } }"><Pencil />Edit</NuxtLink>
        <button v-if="boleh('hapus')" class="button danger" type="button" @click="removeRecord"><Trash2 />Hapus</button>
      </div>
    </section>

    <section class="overview-grid">
      <div class="info-card map-card">
        <h2>Detail Maintenance</h2>
        <dl class="detail-list">
          <div><dt>Tanggal</dt><dd>{{ maintenance.maintenanceDate }}</dd></div>
          <div><dt>Tim/Teknisi</dt><dd>{{ maintenance.technicianLabel }}</dd></div>
          <div><dt>Jenis</dt><dd>{{ maintenance.maintenanceTypeLabel }}</dd></div>
          <div><dt>Durasi</dt><dd>{{ maintenance.durationHours || '-' }} jam</dd></div>
          <div><dt>Lokasi</dt><dd>{{ maintenance.location || '-' }}</dd></div>
          <div><dt>Deskripsi</dt><dd><LinkedText :text="maintenance.description" /></dd></div>
          <div><dt>Catatan Teknisi</dt><dd>{{ maintenance.technicianNotes || '-' }}</dd></div>
        </dl>
      </div>

      <div class="info-card">
        <h2>Sensor yang Dimaintenance</h2>
        <ul class="checklist">
          <li v-for="sensor in maintenance.maintainedSensors" :key="sensor.id">{{ sensor.name }} | {{ sensor.sensorTypeLabel || sensor.sensorType }} | {{ sensor.measuredQuantityLabel || sensor.measuredQuantity }}</li>
        </ul>
        <p v-if="!maintenance.maintainedSensors?.length" class="muted">Tidak ada sensor tercatat.</p>
      </div>

      <div v-if="maintenance.sensorReplacementLog?.length" class="info-card span-2">
        <h2>Penggantian Sensor</h2>
        <div class="replacement-log">
          <article v-for="item in maintenance.sensorReplacementLog" :key="item.id" class="replacement-log-item">
            <time>{{ item.maintenanceDate }}</time>
            <div>
              <h3>{{ item.sensorNames.join(', ') }}</h3>
              <p class="replacement-identity-line">
                <span>{{ identityText(item.previous) }}</span>
                <ArrowRight />
                <strong>{{ identityText(item.replacement) }}</strong>
              </p>
              <p v-if="item.reason" class="muted">{{ item.reason }}</p>
            </div>
            <NuxtLink class="button ghost" :to="`/assets/${maintenance.assetId}`">Detail Alat</NuxtLink>
          </article>
        </div>
      </div>

      <div v-if="sukuCadang?.length" class="info-card span-2">
        <h2>Suku Cadang Dipakai</h2>
        <ul class="mnt-suku-cadang">
          <li v-for="log in sukuCadang" :key="log.id">
            <NuxtLink :to="`/suku-cadang?tab=riwayat&barang=${log.sparePartId}`"><b>{{ log.partCode }}</b> {{ log.partName }}</NuxtLink>
            <span>{{ -log.quantity }} {{ log.unitLabel }} dari {{ log.warehouseLabel }}<template v-if="log.sensorNames.length"> · pengganti {{ log.sensorNames.join(', ') }}</template><template v-if="log.note"> · {{ log.note }}</template></span>
          </li>
        </ul>
      </div>

      <div class="info-card">
        <h2>Checklist Pekerjaan</h2>
        <ul class="checklist"><li v-for="item in maintenance.checklistLabels" :key="item">{{ item }}</li></ul>
      </div>

      <div class="info-card span-2">
        <div class="panel-heading"><h2>Foto Maintenance</h2><strong>{{ maintenance.photos?.length || 0 }}</strong></div>
        <div class="photo-gallery">
          <article v-for="photo in maintenance.photos" :key="photo.id" class="photo-tile">
            <button class="photo-open-button" type="button" @click="openImage(photo.fileUrl)">
              <img :src="photo.fileUrl" :alt="photo.title" />
            </button>
            <div class="document-actions">
              <a class="icon-button" :href="photo.fileUrl" target="_blank" title="Buka foto"><Download /></a>
            </div>
          </article>
        </div>
        <p v-if="!maintenance.photos?.length" class="muted">Belum ada foto maintenance.</p>
      </div>

      <div class="info-card span-2">
        <div class="panel-heading"><h2>Dokumen Maintenance</h2><strong>{{ maintenance.documents?.length || 0 }}</strong></div>
        <div class="document-gallery">
          <article v-for="document in maintenance.documents" :key="document.id" class="document-tile managed-document-tile">
            <span>{{ document.categoryLabel }}</span>
            <strong>{{ document.title }}</strong>
            <small>{{ document.originalFileName || 'Lampiran maintenance' }}</small>
            <DriveBadge :state="document.driveState" :error="document.driveError" />
            <div class="document-actions">
              <a class="icon-button" :href="document.fileUrl" target="_blank" title="Buka atau unduh"><Download /></a>
            </div>
          </article>
        </div>
        <p v-if="!maintenance.documents?.length" class="muted">Belum ada dokumen maintenance.</p>
      </div>
    </section>
  </div>
</template>
