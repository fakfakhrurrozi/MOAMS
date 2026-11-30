import { vesselVawsNumber } from '~~/shared/vaws-vessels-lookup'
import type { Asset } from './types'

/**
 * Nomor urut VAWS sebuah aset, dibaca dari Kode Aset (MMS1_VAWS_26, juga
 * bentuk lama MMS1-VAWS#26) atau nama stasiun monitoring (#26 - ...).
 * Field lama `bmkgId`/`previousCode` masih dibaca untuk data yang belum
 * melewati migrasi kode-aset-2026-10.
 */
export function vawsNumberOfAsset(asset: Asset) {
  const match = asset.code?.match(/VAWS[_#-]?0*(\d+)/i)
    || asset.bmkgId?.match(/VAWS[_#-]?0*(\d+)/i)
    || asset.previousCode?.match(/VAWS[_#-]?0*(\d+)/i)
    || asset.monitoringStationName?.match(/^#0*(\d+)\b/)
  return match ? Number(match[1]) : null
}

/** Pencari aset VAWS berdasarkan IMEI kapal dan bmkg_id dari data perangkat. */
export function vawsAssetFinder(assets: Asset[]) {
  const byNumber = new Map<number, Asset>()
  for (const asset of assets) {
    if (asset.category !== 'VAWS') continue
    const number = vawsNumberOfAsset(asset)
    if (number && !byNumber.has(number)) byNumber.set(number, asset)
  }
  return (imei: string, bmkgId?: string | null) => {
    const number = vesselVawsNumber(imei, bmkgId)
    const asset = number ? byNumber.get(number) : undefined
    // Kapal yang belum terdaftar tetap diberi label BMKG ID-nya.
    return { asset, assetCode: asset?.code || (number ? `MMS1_VAWS_${number}` : null) }
  }
}
