import type { MoamsData } from '../types'

/**
 * Menghapus VAWS yang kapalnya sudah tidak ada: KM Kirana I (terbakar 11 Agustus
 * 2024) dan KM Satya Kencana III (tenggelam 19 Oktober 2022). Catatan yang
 * menempel (maintenance, kalibrasi, dokumen, riwayat status) ikut dihapus;
 * salinan lengkapnya tersimpan di cadangan sebelum migrasi.
 */
export const HAPUS_VAWS_MIGRATION = 'hapus-vaws-2026-10'

const TARGET = [6, 23]

export function applyHapusVaws(data: MoamsData) {
  const ids = new Set(data.assets
    .filter(asset => asset.category === 'VAWS' && TARGET.includes(Number(asset.code.match(/VAWS[_#-]?0*(\d+)/i)?.[1])))
    .map(asset => asset.id))
  const removed = data.assets.filter(asset => ids.has(asset.id)).map(asset => `${asset.code} ${asset.name}`)
  const before = {
    maintenance: data.maintenance.length, calibration: data.calibration.length,
    documents: data.documents.length, statusLogs: (data.operationalStatusLogs || []).length
  }
  data.assets = data.assets.filter(asset => !ids.has(asset.id))
  data.maintenance = data.maintenance.filter(item => !ids.has(item.assetId))
  data.calibration = data.calibration.filter(item => !ids.has(item.assetId))
  data.documents = data.documents.filter(item => !ids.has(item.assetId))
  data.operationalStatusLogs = (data.operationalStatusLogs || []).filter(item => !ids.has(item.assetId))
  return {
    removed,
    relatedRemoved: {
      maintenance: before.maintenance - data.maintenance.length,
      calibration: before.calibration - data.calibration.length,
      documents: before.documents - data.documents.length,
      statusLogs: before.statusLogs - data.operationalStatusLogs.length
    }
  }
}
