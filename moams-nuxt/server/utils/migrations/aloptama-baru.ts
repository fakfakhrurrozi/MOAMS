import { MOBILE_FLOAT_REGENCY, MOBILE_PROVINCE } from '~~/shared/wilayah-indonesia'
import sumber from '../daftar-aloptama.json'
import { normalizeSensors, sensorQuantities, sensorsFromLegacyQuantities } from '../sensors'
import type { Asset, MoamsData } from '../types'

/**
 * Mendaftarkan 24 Ocean Float dari "Daftar Aloptama (1).xlsx" yang belum ada di
 * MOAMS. Pelampung hanyut tidak punya koordinat tetap, jadi disimpan 0,0
 * (konvensi MOAMS: tidak tampil di peta). Kode Aset memakai ID float, Nomor
 * Inventaris memakai IMEI, dan Serial Number diisi "-" karena belum diketahui.
 * HF Radar Array diurus migrasi hf-radar; Wave Recorder tidak didaftarkan
 * karena sudah tidak dipakai.
 */
export const ALOPTAMA_BARU_MIGRATION = 'aloptama-baru-2026-10'

/** Kode area pada ID float (FI<area><yymm><nomor>), perkiraan nama perairan. */
const FLOAT_AREA: Record<string, string> = {
  MKSR: 'Selat Makassar', BNDA: 'Laut Banda', WBND: 'Laut Banda bagian barat', FLRS: 'Laut Flores',
  MLKU: 'Laut Maluku', CLBS: 'Laut Sulawesi', WSMT: 'Perairan barat Sumatra'
}

export function applyAloptamaBaru(data: MoamsData) {
  const created: string[] = []
  const now = new Date().toISOString()

  for (const row of sumber.floats) {
    if (data.assets.some(asset => asset.code === row.code)) continue
    const id = `aloptama-float-${row.code.toLowerCase()}`
    const area = row.code.slice(2, 6)
    const sensors = normalizeSensors(sensorsFromLegacyQuantities(['SEA_SURFACE_TEMPERATURE', 'SALINITY'], id), [], id)
    data.assets.push({
      id,
      code: row.code,
      inventoryNumber: row.imei || '-',
      serialNumber: '-',
      name: `Ocean Float ${row.code}`,
      category: 'OCEAN_FLOAT',
      assetType: 'Ocean Float',
      vendor: row.manufacturer === 'NKE' ? 'NKE' : 'Belum Teridentifikasi',
      model: 'Belum Teridentifikasi',
      status: 'ACTIVE',
      condition: 'GOOD',
      province: MOBILE_PROVINCE,
      regency: MOBILE_FLOAT_REGENCY,
      latitude: 0,
      longitude: 0,
      siteName: FLOAT_AREA[area] ? `${FLOAT_AREA[area]} (${area})` : area,
      procurementYear: row.deploymentYear ?? undefined,
      description: `Pelampung hanyut, deployment ${row.deploymentYear ?? '-'}. Nama perairan diperkirakan dari kode area ${area} pada ID float.`,
      sensors,
      measuredQuantities: sensorQuantities(sensors),
      operatingEnvironment: 'OFFSHORE',
      powerSource: 'BATTERY',
      communicationMethods: ['SATELLITE'],
      telemetryProvider: 'IRIDIUM',
      stationType: 'seaMobile',
      stationCluster: 'Ocean Float BMKG',
      programmeAffiliation: 'Jaringan Observasi Meteorologi Maritim BMKG',
      samplingStrategy: 'continuous',
      referenceTime: 'UTC',
      contacts: [],
      applicationAreas: [],
      sourceSystem: 'Daftar Aloptama (1).xlsx',
      createdAt: now,
      updatedAt: now
    } as Asset)
    created.push(row.code)
  }
  return { created: created.length, floats: created }
}
