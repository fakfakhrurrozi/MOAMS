/** Nama tampilan sistem monitoring API. */
export const MONITORING_SYSTEM_LABELS: Record<string, string> = {
  'AWS CENTER': 'AWS Maritim',
  'HF RADAR ARRAY': 'HF Radar Array',
  'HF RADAR MONOPOLES': 'HF Radar Monopoles',
  'X-BAND': 'Radar Maritim X-Band',
  MAWS: 'MAWS',
  VAWS: 'VAWS'
}

export function monitoringSystemLabel(system?: string | null) {
  return system ? MONITORING_SYSTEM_LABELS[system] || system : '-'
}
