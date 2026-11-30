export const catalogGroupOptions = [
  { value: 'ASSET_CATEGORY', label: 'Kategori Aset', section: 'Aset' },
  { value: 'ASSET_TYPE', label: 'Jenis Alat', section: 'Aset', parentGroup: 'ASSET_CATEGORY' },
  { value: 'ASSET_STATUS', label: 'Status Operasional', section: 'Aset' },
  { value: 'MANUFACTURER', label: 'Pabrikan', section: 'Aset', metadataFields: [{ key: 'country', label: 'Negara Asal' }, { key: 'website', label: 'Website' }] },
  { value: 'MODEL', label: 'Model Alat', section: 'Aset', parentGroup: 'MANUFACTURER' },
  { value: 'SENSOR_TYPE', label: 'Jenis Sensor', section: 'Aset' },
  { value: 'SENSOR_STATUS', label: 'Status Sensor', section: 'Aset' },
  { value: 'NETWORK_TYPE', label: 'Jenis Jaringan Observasi', section: 'Organisasi & Lokasi' },
  { value: 'DATA_QUALITY_FLAG', label: 'Flag Kualitas Data', section: 'Teknis & Telemetri' },
  { value: 'ASSET_CONDITION', label: 'Kondisi Fisik', section: 'Aset' },
  { value: 'ASSET_CRITICALITY', label: 'Tingkat Kekritisan', section: 'Aset' },
  { value: 'OWNERSHIP_UNIT', label: 'Unit Pemilik', section: 'Organisasi & Lokasi' },
  { value: 'PROVINCE', label: 'Provinsi', section: 'Organisasi & Lokasi' },
  { value: 'REGENCY', label: 'Kabupaten/Kota', section: 'Organisasi & Lokasi', parentGroup: 'PROVINCE' },
  { value: 'OPERATING_ENVIRONMENT', label: 'Lingkungan Operasi', section: 'Organisasi & Lokasi' },
  { value: 'MEASURED_QUANTITY', label: 'Besaran Terukur', section: 'Teknis & Telemetri', metadataFields: [{ key: 'unit', label: 'Satuan' }] },
  { value: 'POWER_SOURCE', label: 'Sumber Daya', section: 'Teknis & Telemetri' },
  { value: 'COMMUNICATION_METHOD', label: 'Metode Komunikasi', section: 'Teknis & Telemetri' },
  { value: 'TELEMETRY_PROVIDER', label: 'Provider Telemetri', section: 'Teknis & Telemetri' },
  { value: 'IP_RATING', label: 'IP Rating', section: 'Teknis & Telemetri' },
  { value: 'MAINTENANCE_TYPE', label: 'Jenis Maintenance', section: 'Maintenance' },
  { value: 'TECHNICIAN_TEAM', label: 'Tim/Teknisi', section: 'Maintenance' },
  { value: 'MAINTENANCE_CHECKLIST', label: 'Checklist Maintenance', section: 'Maintenance' },
  { value: 'CALIBRATION_TYPE', label: 'Jenis Kalibrasi', section: 'Kalibrasi' },
  { value: 'CALIBRATION_VENDOR', label: 'Vendor/Laboratorium Kalibrasi', section: 'Kalibrasi' },
  { value: 'CALIBRATION_METHOD', label: 'Metode Kalibrasi', section: 'Kalibrasi' },
  { value: 'CALIBRATION_RESULT', label: 'Hasil Kalibrasi', section: 'Kalibrasi' },
  { value: 'DOCUMENT_CATEGORY', label: 'Kategori Dokumen', section: 'Dokumen' },
  { value: 'WAREHOUSE', label: 'Lokasi Gudang', section: 'Suku Cadang', metadataFields: [{ key: 'address', label: 'Alamat/Keterangan' }] },
  { value: 'SPARE_PART_CATEGORY', label: 'Kategori Suku Cadang', section: 'Suku Cadang' },
  { value: 'SPARE_PART_UNIT', label: 'Satuan Suku Cadang', section: 'Suku Cadang' }
] as const

export type CatalogGroup = typeof catalogGroupOptions[number]['value']

export const catalogGroupLabels = Object.fromEntries(
  catalogGroupOptions.map((option) => [option.value, option.label])
) as Record<CatalogGroup, string>

export function catalogGroupDefinition(group: CatalogGroup) {
  return catalogGroupOptions.find((option) => option.value === group)
}
