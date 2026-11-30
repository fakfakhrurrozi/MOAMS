/**
 * Parameter monitoring AWS Maritim (non MMS) dari API monitoring (AWS Center).
 *
 * Tiap parameter punya flag QC (1 baik, 2 kemungkinan baik, 3 kemungkinan
 * buruk, 4 buruk, 0/9 tidak ada data), skor QC 0-100, dan kondisi sensor.
 */

export const AWS_MARITIM_SYSTEM = 'AWS CENTER'

export const AWS_QC_PARAMETERS = ['angin', 'suhu', 'rh', 'tekanan', 'hujan', 'radiasi', 'wt', 'wl'] as const
export type AwsQcParameter = typeof AWS_QC_PARAMETERS[number]

export const AWS_PARAM_LABELS: Record<AwsQcParameter, string> = {
  angin: 'Angin',
  suhu: 'Suhu Udara',
  rh: 'Kelembapan',
  tekanan: 'Tekanan',
  hujan: 'Curah Hujan',
  radiasi: 'Radiasi Matahari',
  wt: 'Suhu Air',
  wl: 'Tinggi Muka Air'
}

/** Nama kolom di API untuk tiap parameter. */
export const AWS_API_FIELDS: Record<AwsQcParameter, { qc: string; detail: string; kondisi: string }> = {
  angin: { qc: 'QC Angin', detail: 'Angin', kondisi: 'Kondisi Sensor Angin' },
  suhu: { qc: 'QC Suhu', detail: 'Suhu', kondisi: 'Kondisi Sensor Suhu' },
  rh: { qc: 'QC RH', detail: 'RH', kondisi: 'Kondisi Sensor RH' },
  tekanan: { qc: 'QC Tekanan', detail: 'Tekanan', kondisi: 'Kondisi Sensor Tekanan' },
  hujan: { qc: 'QC Hujan', detail: 'Hujan', kondisi: 'Kondisi Sensor Hujan' },
  radiasi: { qc: 'QC Radiasi', detail: 'Radiasi', kondisi: 'Kondisi Sensor Radiasi' },
  wt: { qc: 'QC WT', detail: 'Water Temp', kondisi: 'Kondisi Sensor WT' },
  wl: { qc: 'QC WL', detail: 'Water Level', kondisi: 'Kondisi Sensor WL' }
}

/** "AWS Tanjung Priok" menjadi "Tanjung Priok" untuk tampilan ringkas. */
export function awsStationLabel(name: string) {
  return name.replace(/^AWS\s+/i, '').trim() || name
}
