// Data contoh (dummy) untuk mencoba fitur Aloptama Portable dan Suku Cadang.
// - Dibuat lewat endpoint /api yang sama dengan formulir web (validasi identik),
//   atas nama Superadmin yang menekan tombol di Panel Admin.
// - Semua yang dibuat bertanda "[DUMMY]" pada nama (aset portable, barang) dan gudang
//   contoh bernilai GUDANG_CONTOH_DUMMY, sehingga dapat dihapus bersih tanpa
//   menyentuh data asli. Penghapusan didahului cadangan data otomatis.
import { getHeader } from 'h3'
import type { H3Event } from 'h3'
import { buildMaintenanceChecklistOptions } from '~~/shared/maintenance-templates'
import { FOTO_DUMMY } from './data-dummy-foto'
import { deleteAttachmentRecords } from './document-records'
import { apiMultipart } from './mcp/bantu'
import { readData, saveStateBackup, writeData } from './store'
import type { MoamsData } from './types'

export const PENANDA = '[DUMMY]'
export const GUDANG_DUMMY = 'GUDANG_CONTOH_DUMMY'
const CATATAN = 'Data contoh untuk mencoba fitur. Dapat dihapus dari Panel Admin → Ringkasan → Data Contoh.'

const tanggal = (selisihHari: number) => new Date(Date.now() + 7 * 3600_000 + selisihHari * 86400_000).toISOString().slice(0, 10)

export function ringkasDummy(data: MoamsData) {
  const aset = data.assets.filter(a => a.name.startsWith(PENANDA))
  const idAset = new Set(aset.map(a => a.id))
  const barang = (data.spareParts || []).filter(p => p.name.startsWith(PENANDA))
  return {
    ada: aset.length > 0 || barang.length > 0,
    portable: aset.length,
    barang: barang.length,
    penggunaan: (data.portableUsage || []).filter(u => idAset.has(u.assetId)).length,
    maintenance: data.maintenance.filter(m => idAset.has(m.assetId)).length,
    kalibrasi: data.calibration.filter(c => idAset.has(c.assetId)).length
  }
}

function pilih(data: MoamsData, group: string, diutamakan: string[] = []) {
  const aktif = data.catalogs.filter(c => c.group === group && c.active && !(c as any).deleted)
  for (const v of diutamakan) if (aktif.some(c => c.value === v)) return v
  return aktif[0]?.value || ''
}

export async function buatDataDummy(event: H3Event) {
  const cookie = getHeader(event, 'cookie') || ''
  const api = <T = any>(method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown) =>
    $fetch<T>(path, { method, body: body as any, headers: { cookie } })

  const awal = await readData()
  if (ringkasDummy(awal).ada) throw createError({ statusCode: 409, statusMessage: 'Data contoh sudah ada. Hapus dulu bila ingin membuat ulang.' })

  try {
    // ---------- Gudang contoh
    const gudangUtama = pilih(awal, 'WAREHOUSE')
    if (!awal.catalogs.some(c => c.group === 'WAREHOUSE' && c.value === GUDANG_DUMMY && !(c as any).deleted)) {
      await api('POST', '/api/catalogs', { group: 'WAREHOUSE', label: 'Gudang Contoh Dummy' })
    }
    const gudangA = gudangUtama || GUDANG_DUMMY
    const gudangB = GUDANG_DUMMY

    // ---------- Aloptama portable (disalin dari aset tetap sejenis agar master datanya sah)
    const sumber = (kategori: string) => awal.assets.find(a => !a.portable && a.category === kategori && (a.sensors || []).length)
      || awal.assets.find(a => !a.portable && (a.sensors || []).length)
    const RENCANA = [
      { nama: 'AWS Portable Uji Lapangan', kategori: 'MAWS', model: 'Contoh AWS Portable' },
      { nama: 'Wave Buoy Portable', kategori: 'WAVE_BUOY', model: 'Contoh Wave Buoy' },
      { nama: 'Tide Gauge Portable', kategori: 'TIDE_GAUGE', model: 'Contoh Tide Gauge' }
    ]
    const SALIN = ['assetType', 'category', 'vendor', 'model', 'province', 'regency', 'ownershipUnit', 'condition', 'criticality',
      'operatingEnvironment', 'powerSource', 'communicationMethods', 'telemetryProvider', 'ipRating', 'measuredQuantities',
      'manufacturerCountry', 'manufacturerWebsite', 'calibrationIntervalMonths', 'latitude', 'longitude', 'samplingIntervalSeconds', 'transmissionIntervalMinutes']
    const portable: any[] = []
    for (const [i, r] of RENCANA.entries()) {
      const src: any = sumber(r.kategori)
      if (!src) throw createError({ statusCode: 400, statusMessage: 'Tidak ada aset bersensor untuk dijadikan contoh' })
      const body: any = Object.fromEntries(SALIN.filter(k => src[k] !== undefined).map(k => [k, src[k]]))
      Object.assign(body, {
        name: `${PENANDA} ${r.nama}`, portable: true, status: 'ACTIVE', procurementYear: 2024,
        serialNumber: `DUMMY-${String(i + 1).padStart(3, '0')}`, siteName: 'Gudang Contoh (Dummy)', notes: CATATAN,
        sensors: (src.sensors || []).map(({ id, serialNumber, imei, ...s }: any) => ({ ...s, serialNumber: '' }))
      })
      const saved = await api('POST', '/api/assets', body)
      portable.push(saved)
      const form = new FormData()
      form.append('photos', new Blob([Buffer.from(FOTO_DUMMY[i % FOTO_DUMMY.length]!, 'base64')], { type: 'image/jpeg' }), `contoh-${i + 1}.jpg`)
      await apiMultipart({ cookie }, 'POST', `/api/portable/${encodeURIComponent(saved.id)}/foto`, form)
    }

    // ---------- Suku cadang
    const data = await readData()
    const sensorTipe = (data.assets.find(a => a.id === portable[0].id)?.sensors || [])[0]?.sensorType || ''
    const BARANG = [
      { name: 'Sensor Suhu & Kelembapan', category: pilih(data, 'SPARE_PART_CATEGORY', ['SENSOR']), unit: pilih(data, 'SPARE_PART_UNIT', ['UNIT']), sensorType: sensorTipe, manufacturer: 'Vaisala', model: 'HMP155', partNumber: 'DUMMY-HMP155', minStock: 2, masuk: 4 },
      { name: 'Baterai VRLA 12V 100Ah', category: pilih(data, 'SPARE_PART_CATEGORY', ['CATU_DAYA']), unit: pilih(data, 'SPARE_PART_UNIT', ['UNIT']), manufacturer: 'Contoh', model: '12V-100Ah', partNumber: 'DUMMY-BAT100', minStock: 2, masuk: 6 },
      { name: 'Modem GSM 4G', category: pilih(data, 'SPARE_PART_CATEGORY', ['KOMUNIKASI']), unit: pilih(data, 'SPARE_PART_UNIT', ['UNIT']), manufacturer: 'Contoh', model: '4G-IoT', partNumber: 'DUMMY-MDM4G', minStock: 3, masuk: 1 },
      { name: 'Data Logger', category: pilih(data, 'SPARE_PART_CATEGORY', ['DATA_LOGGER']), unit: pilih(data, 'SPARE_PART_UNIT', ['UNIT']), manufacturer: 'Contoh', model: 'DL-100', partNumber: 'DUMMY-DL100', minStock: 1, masuk: 2 },
      { name: 'Kabel Sensor 10 m', category: pilih(data, 'SPARE_PART_CATEGORY', ['KABEL']), unit: pilih(data, 'SPARE_PART_UNIT', ['ROLL', 'UNIT']), manufacturer: 'Contoh', model: 'CB-10', partNumber: 'DUMMY-CB10', minStock: 2, masuk: 8 }
    ]
    const barang: any[] = []
    for (const b of BARANG) {
      const { masuk, ...isi } = b
      const saved = await api('POST', '/api/spare-parts', { ...isi, name: `${PENANDA} ${b.name}`, notes: CATATAN, sensorType: isi.sensorType || undefined })
      barang.push(saved)
      await api('POST', `/api/spare-parts/${saved.id}/transaksi`, { type: 'IN', warehouse: gudangA, quantity: masuk, date: tanggal(-40), reference: 'DUMMY/PO/2026/001', note: 'Pengadaan contoh' })
    }
    const [sensorSc, bateraiSc, modemSc, loggerSc, kabelSc] = barang
    await api('POST', `/api/spare-parts/${bateraiSc.id}/transaksi`, { type: 'TRANSFER', warehouse: gudangA, targetWarehouse: gudangB, quantity: 2, date: tanggal(-20), note: 'Mutasi contoh ke gudang kedua' })
    await api('POST', `/api/spare-parts/${kabelSc.id}/transaksi`, { type: 'OUT', warehouse: gudangA, quantity: 3, date: tanggal(-15), reference: 'DUMMY/BA/2026/002', note: 'Dipinjamkan ke UPT (contoh)' })
    await api('POST', `/api/spare-parts/${loggerSc.id}/transaksi`, { type: 'ADJUSTMENT', warehouse: gudangA, countedQuantity: 1, date: tanggal(-5), note: 'Stock opname contoh: selisih 1 unit' })
    void modemSc

    // ---------- Log penggunaan portable
    const [p1, p2, p3] = portable
    const pakai = (assetId: string, isi: Record<string, unknown>) => api('POST', '/api/portable/usage', { assetId, ...isi })
    await pakai(p1.id, { startDate: tanggal(-60), endDate: tanggal(-52), location: 'Pelabuhan Tanjung Priok, Jakarta Utara', province: data.assets.find(a => a.id === p1.id)?.province, activity: 'Survei cuaca maritim (contoh)', responsiblePerson: 'Petugas Contoh A', returnCondition: 'Baik' })
    await pakai(p1.id, { startDate: tanggal(-30), endDate: tanggal(-25), location: 'Selat Sunda, Merak', activity: 'Uji banding sensor (contoh)', responsiblePerson: 'Petugas Contoh B', returnCondition: 'Perlu perbaikan', returnNotes: 'Sensor suhu tidak stabil, diganti saat maintenance' })
    await pakai(p2.id, { startDate: tanggal(-3), plannedEndDate: tanggal(5), location: 'Perairan Kepulauan Seribu', latitude: -5.75, longitude: 106.6, activity: 'Pengukuran gelombang kegiatan SAR (contoh)', responsiblePerson: 'Petugas Contoh C', contact: '0812-0000-0000' })

    // ---------- Maintenance (dengan penggantian sensor & suku cadang) dan kalibrasi pada portable #1
    const dataMnt = await readData()
    const aset1 = dataMnt.assets.find(a => a.id === p1.id)!
    const opsiChecklist = (jenis: string) => buildMaintenanceChecklistOptions({ asset: aset1 as any, maintenanceType: jenis, catalogs: dataMnt.catalogs as any, templates: dataMnt.maintenanceTemplates as any })
    const teknisi = pilih(dataMnt, 'TECHNICIAN_TEAM')
    const prev = pilih(dataMnt, 'MAINTENANCE_TYPE', ['PREVENTIVE'])
    const korektif = pilih(dataMnt, 'MAINTENANCE_TYPE', ['CORRECTIVE'])
    const sensor1 = (aset1.sensors || [])[0]!
    await api('POST', '/api/maintenance', {
      assetId: p1.id, maintenanceDate: tanggal(-50), maintenanceType: prev, technician: teknisi, durationHours: 2,
      description: `${PENANDA} Pemeriksaan rutin setelah survei; baterai diganti.`, checklist: opsiChecklist(prev).slice(0, 2).map((o: any) => o.id),
      technicianNotes: CATATAN, sparePartUsage: [{ sparePartId: bateraiSc.id, warehouse: gudangA, quantity: 1, note: 'Baterai lama drop' }]
    })
    await api('POST', '/api/maintenance', {
      assetId: p1.id, maintenanceDate: tanggal(-24), maintenanceType: korektif, technician: teknisi, durationHours: 3,
      description: `${PENANDA} Sensor suhu tidak stabil; diganti unit baru dari gudang.`, checklist: opsiChecklist(korektif).slice(0, 1).map((o: any) => o.id),
      technicianNotes: CATATAN,
      sensorReplacements: [{ sensorIds: [sensor1.id], manufacturer: 'Vaisala', model: 'HMP155', serialNumber: 'DUMMY-SN-0001', reason: 'Pembacaan tidak stabil (contoh)' }],
      sparePartUsage: [
        { sparePartId: sensorSc.id, warehouse: gudangA, quantity: 1, replacementSensorId: sensor1.id },
        { sparePartId: kabelSc.id, warehouse: gudangA, quantity: 1, note: 'Kabel sensor ikut diganti' }
      ]
    })
    await api('POST', '/api/calibration', {
      assetId: p1.id, calibrationDate: tanggal(-345), expiryDate: tanggal(20),
      vendor: pilih(dataMnt, 'CALIBRATION_VENDOR'), certificateNumber: 'DUMMY-CAL-001',
      result: pilih(dataMnt, 'CALIBRATION_RESULT', ['PASS']), calibrationType: pilih(dataMnt, 'CALIBRATION_TYPE'),
      calibrationMethod: pilih(dataMnt, 'CALIBRATION_METHOD'), sensorIds: [sensor1.id], notes: CATATAN
    })
    // Portable #3 ditandai sedang maintenance (bila status itu ada di master data).
    if (dataMnt.catalogs.some(c => c.group === 'ASSET_STATUS' && c.value === 'MAINTENANCE' && c.active)) {
      await api('PUT', `/api/assets/${p3.id}`, { status: 'MAINTENANCE' })
    }
    return ringkasDummy(await readData())
  } catch (error) {
    // Gagal di tengah jalan: bersihkan yang sempat dibuat.
    await hapusDataDummy(event, false).catch(() => undefined)
    throw error
  }
}

export async function hapusDataDummy(event: H3Event, cadangan = true) {
  const data = await readData()
  const ringkas = ringkasDummy(data)
  if (cadangan) await saveStateBackup(data, 'sebelum-hapus-data-dummy')
  const idAset = new Set(data.assets.filter(a => a.name.startsWith(PENANDA)).map(a => a.id))
  const idBarang = new Set((data.spareParts || []).filter(p => p.name.startsWith(PENANDA)).map(p => p.id))
  const idMnt = new Set(data.maintenance.filter(m => idAset.has(m.assetId)).map(m => m.id))
  const dokumen = data.documents.filter(d => idAset.has(d.assetId))

  data.maintenance = data.maintenance.filter(m => !idMnt.has(m.id))
  data.calibration = data.calibration.filter(c => !idAset.has(c.assetId))
  data.portableUsage = (data.portableUsage || []).filter(u => !idAset.has(u.assetId))
  data.documents = data.documents.filter(d => !idAset.has(d.assetId))
  data.sparePartLogs = (data.sparePartLogs || []).filter(l => !idBarang.has(l.sparePartId) && !(l.maintenanceId && idMnt.has(l.maintenanceId)))
  data.spareParts = (data.spareParts || []).filter(p => !idBarang.has(p.id))
  // Gudang contoh dihapus bila tidak lagi dipakai data asli.
  if (!(data.sparePartLogs || []).some(l => l.warehouse === GUDANG_DUMMY)) {
    data.catalogs = data.catalogs.filter(c => !(c.group === 'WAREHOUSE' && c.value === GUDANG_DUMMY))
  }
  data.assets = data.assets.filter(a => !idAset.has(a.id))
  await writeData(data)
  await deleteAttachmentRecords(event, dokumen).catch(() => undefined)
  return ringkas
}
