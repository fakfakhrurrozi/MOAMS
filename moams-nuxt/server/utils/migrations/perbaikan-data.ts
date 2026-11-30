import type { MoamsData } from '../types'

/**
 * Serial number sensor berisi teks pengganti ("Not applicable", "N/A", "TBA",
 * "-") dikosongkan agar tidak terbaca sebagai serial number sungguhan dan tidak
 * dianggap ganda antaraset.
 */
export const PERBAIKAN_DATA_MIGRATION = 'perbaikan-data-2026-10'

const PLACEHOLDER = /^(not applicable|n\/?a|tba|-)$/i

export function applyPerbaikanData(data: MoamsData) {
  let serialCleared = 0
  for (const asset of data.assets) {
    for (const sensor of asset.sensors || []) {
      if (sensor.serialNumber && PLACEHOLDER.test(sensor.serialNumber.trim())) {
        sensor.serialNumber = ''
        serialCleared += 1
      }
    }
  }
  return { serialCleared }
}
