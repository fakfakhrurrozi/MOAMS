// Hapus aset beserta seluruh catatan yang menempel padanya. Hanya untuk aset yang salah input;
// aset yang sudah tidak beroperasi cukup diubah statusnya agar riwayatnya tetap ada.
import type { H3Event } from 'h3'
import { deleteAttachmentRecords } from './document-records'
import { kickDriveSync } from './drive-sync'
import { syncSensorReplacements } from './sensor-replacements'
import { syncSparePartUsage } from './spare-parts'
import { readData, saveStateBackup, writeData } from './store'
import type { MoamsData } from './types'

/** Jumlah catatan yang ikut terhapus bila aset ini dihapus (untuk ditampilkan sebelum konfirmasi). */
export function dampakHapusAset(data: MoamsData, assetId: string) {
  const idMnt = new Set(data.maintenance.filter(m => m.assetId === assetId).map(m => m.id))
  const idKal = new Set(data.calibration.filter(c => c.assetId === assetId).map(c => c.id))
  const dokumen = data.documents.filter(d => d.assetId === assetId || (d.relatedId && (d.relatedId === assetId || idMnt.has(d.relatedId) || idKal.has(d.relatedId))))
  return {
    maintenance: idMnt.size,
    kalibrasi: idKal.size,
    dokumen: dokumen.length,
    penggunaanPortable: (data.portableUsage || []).filter(u => u.assetId === assetId).length,
    riwayatStatus: (data.operationalStatusLogs || []).filter(l => l.assetId === assetId).length,
    pemakaianSukuCadang: (data.sparePartLogs || []).filter(l => l.maintenanceId && idMnt.has(l.maintenanceId)).length,
    idMnt,
    idKal,
    dokumenTerkait: dokumen
  }
}

export async function hapusAset(event: H3Event, assetId: string, oleh: string) {
  const data = await readData()
  const aset = data.assets.find(a => a.id === assetId)
  if (!aset) throw createError({ statusCode: 404, statusMessage: 'Aset tidak ditemukan' })
  const dampak = dampakHapusAset(data, assetId)
  const cadangan = await saveStateBackup(data, `sebelum-hapus-aset-${aset.code.replace(/[^A-Za-z0-9_-]/g, '_')}`)

  // Pemakaian suku cadang lewat maintenance dikembalikan ke stok, seperti saat maintenance dihapus.
  for (const m of data.maintenance.filter(item => dampak.idMnt.has(item.id))) {
    syncSensorReplacements(data, m, null)
    syncSparePartUsage(data, m, null)
  }
  const idDok = new Set(dampak.dokumenTerkait.map(d => d.id))
  data.maintenance = data.maintenance.filter(m => !dampak.idMnt.has(m.id))
  data.calibration = data.calibration.filter(c => !dampak.idKal.has(c.id))
  data.documents = data.documents.filter(d => !idDok.has(d.id))
  data.portableUsage = (data.portableUsage || []).filter(u => u.assetId !== assetId)
  data.operationalStatusLogs = (data.operationalStatusLogs || []).filter(l => l.assetId !== assetId)
  // Barang keluar langsung ke aset ini tetap tercatat (stok memang sudah keluar); tautan asetnya dilepas.
  data.sparePartLogs = (data.sparePartLogs || []).map(l => l.assetId === assetId
    ? { ...l, assetId: undefined, note: [l.note, `aset ${aset.code} telah dihapus`].filter(Boolean).join(' · ') }
    : l)
  data.assets = data.assets.filter(a => a.id !== assetId)
  await writeData(data)
  await deleteAttachmentRecords(event, dampak.dokumenTerkait).catch(() => undefined)
  if (dampak.dokumenTerkait.some(d => d.kind !== 'PHOTO')) kickDriveSync()
  console.info(`[hapus-aset] ${aset.code} dihapus oleh ${oleh}; cadangan ${cadangan}`)
  const { idMnt, idKal, dokumenTerkait, ...ringkas } = dampak
  return { ok: true, id: assetId, code: aset.code, terhapus: ringkas }
}
