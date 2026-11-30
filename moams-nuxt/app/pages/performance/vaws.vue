<script setup lang="ts">
useHead({ title: 'Monitoring VAWS - MOAMS' })

const route = useRoute()

/**
 * Konteks kejadian dari halaman Aloptama Terdekat dibaca dari query, sehingga
 * tautannya dapat dibuka ulang atau dibagikan tanpa kehilangan konteks.
 */
const focus = computed(() => {
  const q = route.query
  const imei = typeof q.imei === 'string' ? q.imei : ''
  if (!imei || typeof q.from !== 'string' || typeof q.to !== 'string') return null
  const angka = (nilai: unknown) => {
    const hasil = Number(nilai)
    return Number.isFinite(hasil) ? hasil : null
  }
  return {
    imei,
    vessel: typeof q.vessel === 'string' ? q.vessel : '',
    from: q.from,
    to: q.to,
    incidentTime: typeof q.t === 'string' ? q.t : '',
    incidentLabel: typeof q.label === 'string' ? q.label : '',
    incident: { lat: angka(q.ilat), lon: angka(q.ilon) },
    estimated: { lat: angka(q.elat), lon: angka(q.elon) },
    distanceKm: angka(q.km),
    zone: {
      value: typeof q.tz === 'string' ? q.tz : 'WIB',
      timeZone: typeof q.tzn === 'string' ? q.tzn : 'Asia/Jakarta'
    }
  }
})
</script>

<template>
  <section class="section-header">
    <div>
      <h1>Monitoring VAWS</h1>
      <p>Status kapal per jam, performa 24 jam, jalur kapal tersimpan, dan mutu data VAWS.</p>
    </div>
  </section>

  <PerformanceVawsPanel :focus="focus" />
</template>
