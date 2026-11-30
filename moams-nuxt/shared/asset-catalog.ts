import { wilayahIndonesia } from './wilayah-indonesia'

export interface CatalogOption {
  value: string
  label: string
}

export const categoryOptions: CatalogOption[] = [
  // AWS Maritim masuk kategori MAWS dan dibedakan dari kode aset AWSM-### (lihat shared/maws-awsm.ts).
  { value: 'MAWS', label: 'MAWS' },
  { value: 'VAWS', label: 'VAWS' },
  { value: 'HF_RADAR_ARRAY', label: 'HF Radar Array' },
  { value: 'HF_RADAR_MONOPOLES', label: 'HF Radar Monopoles' },
  { value: 'TIDE_GAUGE', label: 'Tide Gauge' },
  { value: 'RADAR_MARITIM', label: 'Radar Maritim' },
  { value: 'WAVE_BUOY', label: 'Wave Buoy' },
  { value: 'MET_BUOY', label: 'Met Buoy' }
]

export const statusOptions: CatalogOption[] = [
  { value: 'ACTIVE', label: 'Aktif' },
  { value: 'MAINTENANCE', label: 'Maintenance' },
  { value: 'INACTIVE', label: 'Tidak Aktif' },
  { value: 'DECOMMISSIONED', label: 'Decommissioned' }
]

export const assetTypesByCategory: Record<string, CatalogOption[]> = {
  MAWS: [
    { value: 'Automatic Weather Station', label: 'Automatic Weather Station' },
    { value: 'MAWS', label: 'Marine Automatic Weather Station' },
    { value: 'AWS Maritim', label: 'Automatic Weather Station Maritim' }
  ],
  VAWS: [
    { value: 'VAWS', label: 'Vessel Automatic Weather Station' }
  ],
  HF_RADAR_ARRAY: [
    { value: 'HF Radar Array', label: 'HF Radar Array' }
  ],
  HF_RADAR_MONOPOLES: [
    { value: 'HF Radar Monopoles', label: 'HF Radar Monopoles' }
  ],
  TIDE_GAUGE: [
    { value: 'Stasiun Pasut', label: 'Stasiun Pasang Surut' },
    { value: 'Radar Water Level Sensor', label: 'Radar Water Level Sensor' }
  ],
  RADAR_MARITIM: [
    { value: 'Radar Maritim', label: 'Radar Maritim' },
    { value: 'Coastal Surveillance Radar', label: 'Coastal Surveillance Radar' }
  ],
  WAVE_BUOY: [
    { value: 'Wave Buoy', label: 'Wave Buoy' },
    { value: 'Directional Wave Buoy', label: 'Directional Wave Buoy' }
  ],
  MET_BUOY: [
    { value: 'Meteorological Buoy', label: 'Meteorological Buoy' },
    { value: 'Ocean Data Buoy', label: 'Ocean Data Buoy' }
  ]
}

export const manufacturers = [
  { name: 'Vaisala', country: 'Finlandia', website: 'https://www.vaisala.com', models: ['AWS310', 'WXT536', 'WXT530'] },
  { name: 'Lufft', country: 'Jerman', website: 'https://www.lufft.com', models: ['WS600', 'WS700', 'WS800'] },
  { name: 'CODAR', country: 'Amerika Serikat', website: 'https://www.codar.com', models: ['SeaSonde', 'SeaSonde Compact'] },
  { name: 'OTT HydroMet', country: 'Jerman', website: 'https://www.otthydromet.com', models: ['Radar Level Sensor', 'RLS', 'CBS'] },
  { name: 'Datawell', country: 'Belanda', website: 'https://www.datawell.nl', models: ['Waverider', 'DWR4', 'DWR-G4'] },
  { name: 'Furuno', country: 'Jepang', website: 'https://www.furuno.com', models: ['FAR-2xx8', 'FAR-3000', 'DRS Series'] },
  { name: 'Campbell Scientific', country: 'Amerika Serikat', website: 'https://www.campbellsci.com', models: ['CR310', 'CR1000X', 'ClimaVUE50'] },
  { name: 'Aanderaa', country: 'Norwegia', website: 'https://www.aanderaa.com', models: ['MOTUS', 'SeaGuardII', 'SmartGuard'] },
  { name: 'Sutron', country: 'Amerika Serikat', website: 'https://www.sutron.com', models: ['XLink 500', 'SatLink3', 'Accubar'] }
]

// Daftar 38 provinsi dan 514 kabupaten/kota Indonesia beserta pseudo-wilayah
// untuk aloptama bergerak. Lihat shared/wilayah-indonesia.ts.
export const provinceRegencies = wilayahIndonesia

export const ownershipUnitOptions: CatalogOption[] = [
  { value: 'PUSMETMAR', label: 'Pusat Meteorologi Maritim' },
  { value: 'BBMKG_I', label: 'BBMKG Wilayah I' },
  { value: 'BBMKG_II', label: 'BBMKG Wilayah II' },
  { value: 'BBMKG_III', label: 'BBMKG Wilayah III' },
  { value: 'BBMKG_IV', label: 'BBMKG Wilayah IV' },
  { value: 'BBMKG_V', label: 'BBMKG Wilayah V' },
  { value: 'UPT_BMKG', label: 'UPT BMKG' }
]

export const conditionOptions: CatalogOption[] = [
  { value: 'GOOD', label: 'Baik' },
  { value: 'NEEDS_ATTENTION', label: 'Perlu Perhatian' },
  { value: 'DAMAGED', label: 'Rusak' }
]

export const criticalityOptions: CatalogOption[] = [
  { value: 'CRITICAL', label: 'Kritis' },
  { value: 'IMPORTANT', label: 'Penting' },
  { value: 'SUPPORTING', label: 'Pendukung' }
]

export const environmentOptions: CatalogOption[] = [
  { value: 'PORT', label: 'Pelabuhan' },
  { value: 'COASTAL', label: 'Pesisir' },
  { value: 'OFFSHORE', label: 'Lepas Pantai' },
  { value: 'SMALL_ISLAND', label: 'Pulau Kecil/Terluar' },
  { value: 'VESSEL', label: 'Kapal' },
  { value: 'LABORATORY', label: 'Laboratorium' }
]

export const powerSourceOptions: CatalogOption[] = [
  { value: 'GRID', label: 'Jaringan PLN' },
  { value: 'SOLAR', label: 'Panel Surya' },
  { value: 'BATTERY', label: 'Baterai' },
  { value: 'GRID_SOLAR', label: 'PLN dan Panel Surya' },
  { value: 'SOLAR_BATTERY', label: 'Panel Surya dan Baterai' }
]

export const communicationOptions: CatalogOption[] = [
  { value: 'GSM', label: 'GSM/4G/5G' },
  { value: 'SATELLITE', label: 'Satelit' },
  { value: 'RADIO', label: 'Radio' },
  { value: 'VSAT', label: 'VSAT' },
  { value: 'ETHERNET', label: 'Ethernet' },
  { value: 'WIFI', label: 'Wi-Fi' },
  { value: 'LORA', label: 'LoRa/LoRaWAN' }
]

export const telemetryProviderOptions: CatalogOption[] = [
  { value: 'TELKOMSEL', label: 'Telkomsel' },
  { value: 'INDOSAT', label: 'Indosat' },
  { value: 'XL', label: 'XL Axiata' },
  { value: 'STARLINK', label: 'Starlink' },
  { value: 'INMARSAT', label: 'Inmarsat' },
  { value: 'IRIDIUM', label: 'Iridium' },
  { value: 'BMKG_NETWORK', label: 'Jaringan Internal BMKG' },
  { value: 'NOT_APPLICABLE', label: 'Tidak Menggunakan Provider' }
]

export const ipRatingOptions: CatalogOption[] = ['IP54', 'IP55', 'IP65', 'IP66', 'IP67', 'IP68'].map((value) => ({ value, label: value }))

export const measuredQuantityOptions = [
  { value: 'AIR_TEMPERATURE', label: 'Suhu Udara', unit: 'degC' },
  { value: 'RELATIVE_HUMIDITY', label: 'Kelembapan Relatif', unit: '%' },
  { value: 'AIR_PRESSURE', label: 'Tekanan Udara', unit: 'hPa' },
  { value: 'WIND_SPEED', label: 'Kecepatan Angin', unit: 'm/s' },
  { value: 'WIND_DIRECTION', label: 'Arah Angin', unit: 'deg' },
  { value: 'PRECIPITATION', label: 'Curah Hujan', unit: 'mm' },
  { value: 'SEA_SURFACE_TEMPERATURE', label: 'Suhu Permukaan Laut', unit: 'degC' },
  { value: 'WATER_LEVEL', label: 'Tinggi Muka Air', unit: 'm' },
  { value: 'WAVE_HEIGHT', label: 'Tinggi Gelombang', unit: 'm' },
  { value: 'WAVE_PERIOD', label: 'Periode Gelombang', unit: 's' },
  { value: 'WAVE_DIRECTION', label: 'Arah Gelombang', unit: 'deg' },
  { value: 'SURFACE_CURRENT_SPEED', label: 'Kecepatan Arus Permukaan', unit: 'm/s' },
  { value: 'SURFACE_CURRENT_DIRECTION', label: 'Arah Arus Permukaan', unit: 'deg' },
  { value: 'SALINITY', label: 'Salinitas', unit: 'PSU' },
  { value: 'VESSEL_TARGET', label: 'Target Kapal', unit: 'target' }
]

export const defaultMeasurementsByCategory: Record<string, string[]> = {
  MAWS: ['AIR_TEMPERATURE', 'RELATIVE_HUMIDITY', 'AIR_PRESSURE', 'WIND_SPEED', 'WIND_DIRECTION', 'PRECIPITATION'],
  VAWS: ['AIR_TEMPERATURE', 'RELATIVE_HUMIDITY', 'AIR_PRESSURE', 'WIND_SPEED', 'WIND_DIRECTION', 'SEA_SURFACE_TEMPERATURE'],
  HF_RADAR_ARRAY: ['SURFACE_CURRENT_SPEED', 'SURFACE_CURRENT_DIRECTION', 'WAVE_HEIGHT'],
  HF_RADAR_MONOPOLES: ['SURFACE_CURRENT_SPEED', 'SURFACE_CURRENT_DIRECTION', 'WAVE_HEIGHT'],
  TIDE_GAUGE: ['WATER_LEVEL', 'SEA_SURFACE_TEMPERATURE'],
  RADAR_MARITIM: ['VESSEL_TARGET'],
  WAVE_BUOY: ['WAVE_HEIGHT', 'WAVE_PERIOD', 'WAVE_DIRECTION', 'SEA_SURFACE_TEMPERATURE'],
  MET_BUOY: ['AIR_TEMPERATURE', 'RELATIVE_HUMIDITY', 'AIR_PRESSURE', 'WIND_SPEED', 'WIND_DIRECTION', 'WAVE_HEIGHT', 'SEA_SURFACE_TEMPERATURE'],
  OCEAN_FLOAT: ['SEA_SURFACE_TEMPERATURE', 'SALINITY']
}

export function optionLabel(options: CatalogOption[], value?: string) {
  return options.find((option) => option.value === value)?.label || value || '-'
}

export function manufacturerByName(name?: string) {
  return manufacturers.find((manufacturer) => manufacturer.name === name)
}
