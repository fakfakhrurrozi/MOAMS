<script setup lang="ts">
useHead({ title: 'Aloptama Terdekat - MOAMS' })

const router = useRouter()

/**
 * Hasil pencarian dapat langsung membuka jalur kapal di halaman Monitoring VAWS.
 * Konteks kejadian dititipkan lewat query agar halaman tujuan dapat dibuka ulang
 * atau dibagikan sebagai tautan, bukan hanya hidup di memori.
 */
function showTrajectory(focus: Record<string, any>) {
  router.push({
    path: '/performance/vaws',
    query: {
      imei: focus.imei,
      vessel: focus.vessel,
      from: focus.from,
      to: focus.to,
      t: focus.incidentTime,
      ...(focus.incidentLabel ? { label: focus.incidentLabel } : {}),
      ilat: String(focus.incident?.lat ?? ''),
      ilon: String(focus.incident?.lon ?? ''),
      elat: String(focus.estimated?.lat ?? ''),
      elon: String(focus.estimated?.lon ?? ''),
      km: String(focus.distanceKm ?? ''),
      tz: focus.zone?.value || 'WIB',
      tzn: focus.zone?.timeZone || 'Asia/Jakarta'
    }
  })
}
</script>

<template>
  <section class="section-header">
    <div>
      <h1>Aloptama Terdekat</h1>
      <p>Mencari aloptama tetap dan kapal VAWS yang paling dekat dengan lokasi kejadian pada waktu tertentu.</p>
    </div>
  </section>

  <PerformanceNearestPanel @show-trajectory="showTrajectory" />
</template>
