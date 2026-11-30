import { WIGOS_ID_PATTERN } from '~~/shared/wigos-metadata'
import type { Asset, MoamsData } from '../types'
import { vawsNumberOfAsset } from '../vaws-assets'

/**
 * Menata identitas aset menjadi empat field dengan arti yang jelas:
 *
 * - Kode Aset: kode inventaris Direktorat Meteorologi Maritim (kode internal).
 *   VAWS MMS1_VAWS_<nomor>, MAWS MAWS-001, AWS Maritim AWS-001, radar RADAR-001.
 *   Kode Aset Lama dan BMKG ID tidak lagi disimpan terpisah.
 * - Nomor Inventaris: nomor dari pihak lain, misalnya ID AWS Center 3000000001
 *   atau kode site radar; bila tidak ada, IMEI modem; bila tidak ada juga, "-".
 * - Serial Number: serial number alat utama (Neptune pada VAWS, DCP pada MAWS);
 *   "-" bila belum diketahui. Nilai yang sekadar menyalin kode atau nomor lain
 *   dikosongkan menjadi "-".
 * - WIGOS ID: dipindah dari Kode Aset ke field `wigosId`.
 */
export const KODE_ASET_MIGRATION = 'kode-aset-2026-10'

export interface KodeAsetReport {
  codes: Array<{ name: string; from: string; to: string }>
  wigosMoved: number
  inventoryChanged: number
  serialChanged: number
  conflicts: string[]
}

const IMEI = /^\d{15}$/

function sensorValue(asset: Asset, pattern: RegExp, field: 'serialNumber' | 'imei') {
  const value = asset.sensors?.find(sensor => pattern.test(sensor.name) && sensor[field])?.[field]
  return value && !/^(not applicable|n\/?a|tba|-)$/i.test(value) ? value : ''
}

function internalCode(asset: Asset) {
  const base = WIGOS_ID_PATTERN.test(asset.code)
    ? (asset.previousCode || asset.inventoryNumber || asset.code)
    : asset.code
  if (asset.category === 'VAWS') {
    const number = vawsNumberOfAsset(asset)
    return number ? `MMS1_VAWS_${number}` : base
  }
  return base
}

function inventoryNumber(asset: Asset, code: string) {
  const current = (asset.inventoryNumber || '').trim()
  if (asset.category === 'AWS_MARITIM' && /^\d{10}$/.test(current)) return current
  if ((asset.category === 'HF_RADAR_MONOPOLES' || asset.category === 'RADAR_MARITIM') && /^[A-Z][A-Z0-9-]{2,}$/.test(current) && current !== code) return current
  if (asset.category === 'VAWS') {
    return sensorValue(asset, /iridium/i, 'imei') || (IMEI.test(asset.serialNumber || '') ? asset.serialNumber : '') || '-'
  }
  if (asset.category === 'MAWS') return sensorValue(asset, /iridium/i, 'imei') || '-'
  if (current && current !== code && current !== asset.previousCode && !WIGOS_ID_PATTERN.test(current)) return current
  return '-'
}

function serialNumber(asset: Asset, code: string, inventory: string) {
  if (asset.category === 'VAWS') return sensorValue(asset, /^Neptune/i, 'serialNumber') || '-'
  if (asset.category === 'MAWS') return sensorValue(asset, /DCP/i, 'serialNumber') || '-'
  const current = (asset.serialNumber || '').trim()
  const copied = !current || current === code || current === inventory || current === asset.inventoryNumber
    || current === asset.previousCode || IMEI.test(current)
  return copied ? '-' : current
}

export function applyKodeAset(data: MoamsData): KodeAsetReport {
  const report: KodeAsetReport = { codes: [], wigosMoved: 0, inventoryChanged: 0, serialChanged: 0, conflicts: [] }

  const proposals = new Map(data.assets.map(asset => [asset.id, internalCode(asset)]))
  // Kode AWS Maritim yang tidak berpola AWS-### (sisa data awal, mis. AST-0002)
  // diberi nomor AWS-### pertama yang masih kosong.
  const taken = new Set([...proposals.values()].map(code => code.toUpperCase()))
  for (const asset of data.assets) {
    if (asset.category !== 'AWS_MARITIM' || /^AWS-\d{3}$/.test(proposals.get(asset.id)!)) continue
    for (let n = 1; ; n += 1) {
      const code = `AWS-${String(n).padStart(3, '0')}`
      if (!taken.has(code)) { taken.add(code); proposals.set(asset.id, code); break }
    }
  }
  const count = new Map<string, number>()
  for (const code of proposals.values()) count.set(code.toUpperCase(), (count.get(code.toUpperCase()) || 0) + 1)

  for (const asset of data.assets) {
    const wigos = [asset.wigosId, asset.code].find(value => WIGOS_ID_PATTERN.test(value || ''))
    if (wigos && asset.wigosId !== wigos) {
      asset.wigosId = wigos
      report.wigosMoved += 1
    }

    let code = proposals.get(asset.id)!
    if ((count.get(code.toUpperCase()) || 0) > 1) {
      report.conflicts.push(`${asset.name}: kode ${code} dipakai lebih dari satu aset, kode ${asset.code} dipertahankan`)
      code = asset.code
    }
    const inventory = inventoryNumber(asset, code)
    const serial = serialNumber(asset, code, inventory)
    if (code !== asset.code) report.codes.push({ name: asset.name, from: asset.code, to: code })
    if (inventory !== asset.inventoryNumber) report.inventoryChanged += 1
    if (serial !== asset.serialNumber) report.serialChanged += 1
    asset.code = code
    asset.inventoryNumber = inventory
    asset.serialNumber = serial
    delete asset.previousCode
    delete asset.bmkgId
  }
  return report
}
