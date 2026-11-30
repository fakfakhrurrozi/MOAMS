<script setup lang="ts">
import { Download, Pencil, Trash2 } from 'lucide-vue-next'

const route = useRoute()
const { user, loadUser } = useAuthSession()
await loadUser()
const { boleh } = useIzin()
const canEdit = computed(() => boleh('kalibrasi.ubah'))
const { data: calibration } = await useFetch<any>(() => `/api/calibration/${route.params.id}`)
const { confirmDialog } = useConfirmDialog()

async function removeRecord() {
  if (!calibration.value) return
  if (!await confirmDialog(dampakHapusKalibrasi(calibration.value))) return
  await $fetch(`/api/calibration/${calibration.value.id}`, { method: 'DELETE' })
  await navigateTo('/calibration')
}
</script>

<template>
  <div v-if="calibration">
    <section class="section-header">
      <div>
        <h1>{{ calibration.displayId }}</h1>
        <p>{{ calibration.assetCode }} | {{ calibration.assetName }}</p>
      </div>
      <div class="action-row">
        <NuxtLink v-if="canEdit" class="button ghost" :to="{ path: '/calibration', query: { edit: calibration.id } }"><Pencil />Edit</NuxtLink>
        <button v-if="boleh('hapus')" class="button danger" type="button" @click="removeRecord"><Trash2 />Hapus</button>
        <NuxtLink class="button ghost" :to="`/assets/${calibration.assetId}`">Aset</NuxtLink>
      </div>
    </section>

    <section class="overview-grid">
      <div class="info-card map-card">
        <h2>Detail Kalibrasi</h2>
        <dl class="detail-list">
          <div><dt>Tanggal Kalibrasi</dt><dd>{{ calibration.calibrationDate }}</dd></div>
          <div><dt>Jenis</dt><dd>{{ calibration.calibrationTypeLabel }}</dd></div>
          <div><dt>Metode</dt><dd>{{ calibration.calibrationMethodLabel }}</dd></div>
          <div><dt>Vendor/Laboratorium</dt><dd>{{ calibration.vendorLabel }}</dd></div>
          <div><dt>Nomor Sertifikat</dt><dd>{{ calibration.certificateNumber }}</dd></div>
          <div><dt>Masa Berlaku</dt><dd>{{ calibration.expiryDate }}</dd></div>
          <div><dt>Hari Tersisa</dt><dd>{{ calibration.daysLeft }}</dd></div>
          <div><dt>Hasil</dt><dd>{{ calibration.resultLabel }}</dd></div>
          <div><dt>Status</dt><dd><span class="status-pill" :class="calibration.status">{{ calibration.statusLabel }}</span></dd></div>
          <div><dt>Catatan</dt><dd><LinkedText :text="calibration.notes || '-'" /></dd></div>
        </dl>
      </div>

      <div class="info-card">
        <h2>Sensor Dikalibrasi</h2>
        <div class="quantity-grid">
          <div v-for="sensor in calibration.calibratedSensors" :key="sensor.id" class="quantity-item">
            <span>{{ sensor.name }}</span>
            <strong>{{ sensor.serialNumber || sensor.measuredQuantity }}</strong>
          </div>
          <p v-if="!calibration.calibratedSensors?.length" class="muted">Tidak ada sensor tercatat.</p>
        </div>
        <template v-if="calibration.calibratedSensorTypesDetailed?.length">
          <h2>Jenis Sensor (Master Data)</h2>
          <div class="quantity-grid">
            <div v-for="type in calibration.calibratedSensorTypesDetailed" :key="type.value" class="quantity-item">
              <span>{{ type.label }}</span>
            </div>
          </div>
        </template>
        <h2>Besaran Dikalibrasi</h2>
        <div class="quantity-grid">
          <div v-for="parameter in calibration.calibratedParametersDetailed" :key="parameter.value" class="quantity-item">
            <span>{{ parameter.label }}</span>
            <strong>{{ parameter.unit }}</strong>
          </div>
        </div>
      </div>

      <div class="info-card span-2">
        <div class="panel-heading"><h2>Dokumen Kalibrasi</h2><strong>{{ calibration.documents?.length || 0 }}</strong></div>
        <div class="document-gallery">
          <article v-for="document in calibration.documents" :key="document.id" class="document-tile managed-document-tile">
            <span>{{ document.categoryLabel }}</span>
            <strong>{{ document.title }}</strong>
            <small>{{ document.originalFileName || 'Lampiran kalibrasi' }}</small>
            <DriveBadge :state="document.driveState" :error="document.driveError" />
            <div class="document-actions">
              <a class="icon-button" :href="document.fileUrl" target="_blank" title="Buka atau unduh"><Download /></a>
            </div>
          </article>
        </div>
        <p v-if="!calibration.documents?.length" class="muted">Belum ada dokumen kalibrasi.</p>
      </div>
    </section>
  </div>
</template>
