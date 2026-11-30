export interface ChecklistCatalogItem {
  group: string
  value: string
  label: string
}

export interface ChecklistSensorLike {
  id: string
  name: string
  sensorType?: string
  sensorTypeLabel?: string
  measuredQuantity: string
  measuredQuantityLabel?: string
}

export interface ChecklistAssetLike {
  category: string
  sensors?: ChecklistSensorLike[]
  sensorsDetailed?: ChecklistSensorLike[]
}

export interface MaintenanceChecklistOption {
  id: string
  section: string
  label: string
  detail?: string
  scope: 'GENERAL' | 'SENSOR'
  sensorId?: string
  sensorName?: string
  sensorType?: string
  sensorTypeLabel?: string
  measuredQuantity?: string
  measuredQuantityLabel?: string
}

export interface MaintenanceTemplate {
  id: string
  category: string
  maintenanceType: string
  scope: 'GENERAL' | 'SENSOR'
  section: string
  activityLabel: string
  activityKey?: string
  measuredQuantity?: string
  sensorType?: string
  active: boolean
  sortOrder: number
  createdAt: string
}

type MaintenanceTypeKey = 'PREVENTIVE' | 'CORRECTIVE' | 'EMERGENCY' | 'INSPECTION'
type ActivityLabels = Partial<Record<MaintenanceTypeKey | 'DEFAULT', string>>

interface GeneralActivityDefinition {
  key: string
  section: string
  labels: ActivityLabels
  types?: MaintenanceTypeKey[]
}

interface SensorActivityDefinition {
  key: string
  section: string
  quantities: string[]
  labels: ActivityLabels
  types?: MaintenanceTypeKey[]
}

interface MaintenanceProfileDefinition {
  general: GeneralActivityDefinition[]
  sensors: SensorActivityDefinition[]
}

const supportedTypes: MaintenanceTypeKey[] = ['PREVENTIVE', 'CORRECTIVE', 'EMERGENCY', 'INSPECTION']

const defaultGeneralActivities: GeneralActivityDefinition[] = [
  {
    key: 'site-visual',
    section: 'Pemeriksaan Umum',
    labels: {
      PREVENTIVE: 'Inspeksi visual area alat, enclosure, dan kondisi pemasangan',
      CORRECTIVE: 'Perbaikan area alat, enclosure, atau kondisi pemasangan yang bermasalah',
      EMERGENCY: 'Pemulihan cepat area alat dan enclosure agar aman dioperasikan',
      INSPECTION: 'Inspeksi visual umum area alat dan enclosure'
    }
  },
  {
    key: 'cabling-communication',
    section: 'Kabel dan Komunikasi',
    labels: {
      PREVENTIVE: 'Periksa kabel, konektor, catu daya, dan pengiriman data',
      CORRECTIVE: 'Perbaiki kabel, konektor, catu daya, atau gangguan pengiriman data',
      EMERGENCY: 'Pulihkan kabel, konektor, catu daya, dan komunikasi kritis',
      INSPECTION: 'Cek kabel, konektor, catu daya, dan status komunikasi'
    }
  }
]

const defaultSensorActivities: SensorActivityDefinition[] = [
  {
    key: 'generic-sensor',
    section: 'Aktivitas Sensor',
    quantities: ['*'],
    labels: {
      PREVENTIVE: 'Pemeriksaan, pembersihan, dan verifikasi pembacaan sensor',
      CORRECTIVE: 'Perbaikan atau penggantian sensor dan verifikasi pembacaan',
      EMERGENCY: 'Pemulihan fungsi sensor untuk mengembalikan pembacaan',
      INSPECTION: 'Pemeriksaan kondisi dan pembacaan sensor'
    }
  }
]

const meteoMarineProfile: MaintenanceProfileDefinition = {
  general: [
    {
      key: 'mast-structure',
      section: 'Kondisi Fisik',
      labels: {
        PREVENTIVE: 'Inspeksi tiang/mast, baut, mur, bracket, dan struktur utama alat',
        CORRECTIVE: 'Perbaikan atau pengencangan tiang/mast, baut, mur, bracket, dan struktur utama',
        EMERGENCY: 'Pemulihan cepat struktur utama agar alat aman digunakan',
        INSPECTION: 'Pemeriksaan kekokohan tiang/mast dan struktur utama'
      }
    },
    {
      key: 'enclosure-seal',
      section: 'Kondisi Fisik',
      labels: {
        PREVENTIVE: 'Periksa enclosure/data logger box, seal karet, dan potensi air masuk',
        CORRECTIVE: 'Perbaiki enclosure, seal, atau kebocoran pada box data logger',
        EMERGENCY: 'Amankan enclosure dan hentikan potensi kebocoran kritis',
        INSPECTION: 'Pemeriksaan enclosure, seal, dan kondisi box data logger'
      }
    },
    {
      key: 'area-housekeeping',
      section: 'Kondisi Fisik',
      labels: {
        PREVENTIVE: 'Bersihkan area sekitar alat, label kabel, dan titik rawan korosi',
        CORRECTIVE: 'Penanganan area kotor, korosi, atau gangguan fisik di sekitar alat',
        EMERGENCY: 'Pembersihan dan pengamanan cepat area alat',
        INSPECTION: 'Pemeriksaan kebersihan area alat dan keterbacaan label kabel'
      }
    },
    {
      key: 'solar-battery',
      section: 'Catu Daya',
      labels: {
        PREVENTIVE: 'Periksa panel surya, controller, baterai, terminal, dan fuse',
        CORRECTIVE: 'Perbaiki panel surya, controller, baterai, terminal, atau fuse yang bermasalah',
        EMERGENCY: 'Pulihkan suplai daya dari panel surya, baterai, dan fuse',
        INSPECTION: 'Pemeriksaan sistem catu daya dan komponen pendukung'
      }
    },
    {
      key: 'logger-comms',
      section: 'Data Logger dan Komunikasi',
      labels: {
        PREVENTIVE: 'Periksa data logger, memori, konfigurasi, modem/router, APN, dan pengiriman data',
        CORRECTIVE: 'Perbaiki data logger, konfigurasi, modem/router, atau gangguan pengiriman data',
        EMERGENCY: 'Pemulihan data logger dan komunikasi agar data kembali terkirim',
        INSPECTION: 'Pemeriksaan data logger, konfigurasi, dan komunikasi data'
      }
    },
    {
      key: 'routine-cleaning',
      section: 'Perawatan Rutin',
      labels: {
        PREVENTIVE: 'Pembersihan rutin panel, sensor, lensa, rain gauge, dan area stasiun',
        INSPECTION: 'Verifikasi kebutuhan pembersihan rutin dan kondisi komponen'
      },
      types: ['PREVENTIVE', 'INSPECTION']
    },
    {
      key: 'anti-corrosion',
      section: 'Perawatan Rutin',
      labels: {
        PREVENTIVE: 'Aplikasi pelindung anti-korosi dan perapihan kabel bila diperlukan',
        CORRECTIVE: 'Perbaikan akibat korosi serta penggantian komponen yang terdampak'
      },
      types: ['PREVENTIVE', 'CORRECTIVE']
    }
  ],
  sensors: [
    {
      key: 'wind',
      section: 'Sensor Meteorologi dan Kelautan',
      quantities: ['WIND_SPEED', 'WIND_DIRECTION'],
      labels: {
        PREVENTIVE: 'Bersihkan anemometer/wind vane, cek orientasi, dan verifikasi data angin',
        CORRECTIVE: 'Perbaiki orientasi atau komponen sensor angin, lalu verifikasi data',
        EMERGENCY: 'Pulihkan fungsi sensor angin agar pembacaan kembali tersedia',
        INSPECTION: 'Periksa kondisi fisik dan pembacaan sensor angin'
      }
    },
    {
      key: 'air-temp-humidity',
      section: 'Sensor Meteorologi dan Kelautan',
      quantities: ['AIR_TEMPERATURE', 'RELATIVE_HUMIDITY'],
      labels: {
        PREVENTIVE: 'Bersihkan shield sensor suhu/kelembapan dan cek pembacaan normal',
        CORRECTIVE: 'Perbaiki shield atau sensor suhu/kelembapan yang bermasalah',
        EMERGENCY: 'Pulihkan sensor suhu/kelembapan agar pembacaan kembali normal',
        INSPECTION: 'Periksa kondisi shield dan pembacaan suhu/kelembapan'
      }
    },
    {
      key: 'pressure',
      section: 'Sensor Meteorologi dan Kelautan',
      quantities: ['AIR_PRESSURE'],
      labels: {
        PREVENTIVE: 'Verifikasi pembacaan sensor tekanan udara dan kebersihan komponen',
        CORRECTIVE: 'Perbaiki pembacaan atau komponen sensor tekanan udara',
        EMERGENCY: 'Pulihkan pembacaan sensor tekanan udara',
        INSPECTION: 'Periksa kondisi dan pembacaan sensor tekanan udara'
      }
    },
    {
      key: 'rain',
      section: 'Sensor Meteorologi dan Kelautan',
      quantities: ['PRECIPITATION'],
      labels: {
        PREVENTIVE: 'Bersihkan rain gauge dari pasir, daun, dan kotoran',
        CORRECTIVE: 'Perbaiki mekanisme rain gauge dan cek ulang pembacaan',
        EMERGENCY: 'Pulihkan fungsi rain gauge agar data kembali terbaca',
        INSPECTION: 'Periksa kondisi dan kebersihan rain gauge'
      }
    },
    {
      key: 'sea-surface-temperature',
      section: 'Sensor Meteorologi dan Kelautan',
      quantities: ['SEA_SURFACE_TEMPERATURE'],
      labels: {
        PREVENTIVE: 'Periksa pemasangan, kabel, dan pembacaan sensor suhu air laut',
        CORRECTIVE: 'Perbaiki sensor suhu air laut, kabel, atau dudukannya',
        EMERGENCY: 'Pulihkan fungsi sensor suhu air laut agar pembacaan kembali tersedia',
        INSPECTION: 'Periksa kondisi fisik dan pembacaan sensor suhu air laut'
      }
    },
    {
      key: 'water-level',
      section: 'Sensor Meteorologi dan Kelautan',
      quantities: ['WATER_LEVEL'],
      labels: {
        PREVENTIVE: 'Periksa kestabilan pembacaan, penghalang, dan posisi sensor muka air',
        CORRECTIVE: 'Perbaiki sensor muka air, penghalang, atau pembacaan yang tidak stabil',
        EMERGENCY: 'Pulihkan sensor muka air agar kembali memberi data',
        INSPECTION: 'Periksa kondisi dan kestabilan pembacaan sensor muka air'
      }
    },
    {
      key: 'salinity',
      section: 'Sensor Meteorologi dan Kelautan',
      quantities: ['SALINITY'],
      labels: {
        PREVENTIVE: 'Bersihkan biofouling/kerak dan verifikasi data sensor kualitas air',
        CORRECTIVE: 'Perbaiki sensor kualitas air dan cek kembali kestabilan data',
        EMERGENCY: 'Pulihkan sensor kualitas air agar data kembali tersedia',
        INSPECTION: 'Periksa kondisi sensor kualitas air dan kestabilan data'
      }
    }
  ]
}

const vawsProfile: MaintenanceProfileDefinition = {
  general: [
    {
      key: 'mast-structure',
      section: 'Kondisi Fisik',
      labels: {
        PREVENTIVE: 'Inspeksi tiang/mast, bracket, enclosure, dan area VAWS',
        CORRECTIVE: 'Perbaiki struktur, enclosure, atau titik pemasangan VAWS',
        EMERGENCY: 'Amankan struktur VAWS dan enclosure agar kembali operasional',
        INSPECTION: 'Pemeriksaan struktur dan enclosure VAWS'
      }
    },
    {
      key: 'power-system',
      section: 'Catu Daya',
      labels: {
        PREVENTIVE: 'Periksa tegangan listrik, fuse, dan backup power',
        CORRECTIVE: 'Perbaiki tegangan, fuse, atau backup power yang bermasalah',
        EMERGENCY: 'Pulihkan catu daya utama dan cadangan',
        INSPECTION: 'Pemeriksaan suplai listrik dan fuse'
      }
    },
    {
      key: 'logger-comms-display',
      section: 'Data Logger dan Display',
      labels: {
        PREVENTIVE: 'Periksa data logger, komunikasi, booting, software Turbo Win, dan display data',
        CORRECTIVE: 'Perbaiki data logger, komunikasi, software, atau display data VAWS',
        EMERGENCY: 'Pulihkan logger, komunikasi, dan display agar data tampil kembali',
        INSPECTION: 'Pemeriksaan data logger, komunikasi, dan display VAWS'
      }
    },
    {
      key: 'routine-cleaning',
      section: 'Perawatan Rutin',
      labels: {
        PREVENTIVE: 'Pembersihan box panel, sensor, shield, dan area stasiun',
        INSPECTION: 'Verifikasi kebutuhan pembersihan dan pengencangan kabel'
      },
      types: ['PREVENTIVE', 'INSPECTION']
    }
  ],
  sensors: [
    {
      key: 'wind',
      section: 'Sensor Meteorologi dan Kelautan',
      quantities: ['WIND_SPEED', 'WIND_DIRECTION'],
      labels: {
        PREVENTIVE: 'Pemeriksaan dan pembersihan sensor angin pada VAWS',
        CORRECTIVE: 'Perbaikan sensor angin atau orientasi pembacaannya',
        EMERGENCY: 'Pemulihan sensor angin agar pembacaan kembali tersedia',
        INSPECTION: 'Pemeriksaan kondisi dan pembacaan sensor angin'
      }
    },
    {
      key: 'air-temp-humidity',
      section: 'Sensor Meteorologi dan Kelautan',
      quantities: ['AIR_TEMPERATURE', 'RELATIVE_HUMIDITY'],
      labels: {
        PREVENTIVE: 'Pembersihan shield dan verifikasi pembacaan suhu/kelembapan',
        CORRECTIVE: 'Perbaikan sensor suhu/kelembapan atau shield',
        EMERGENCY: 'Pemulihan sensor suhu/kelembapan',
        INSPECTION: 'Pemeriksaan kondisi shield dan data suhu/kelembapan'
      }
    },
    {
      key: 'pressure',
      section: 'Sensor Meteorologi dan Kelautan',
      quantities: ['AIR_PRESSURE'],
      labels: {
        PREVENTIVE: 'Verifikasi pembacaan sensor tekanan udara pada VAWS',
        CORRECTIVE: 'Perbaikan pembacaan atau komponen sensor tekanan udara',
        EMERGENCY: 'Pemulihan sensor tekanan udara',
        INSPECTION: 'Pemeriksaan pembacaan sensor tekanan udara'
      }
    },
    {
      key: 'sea-surface-temperature',
      section: 'Sensor Meteorologi dan Kelautan',
      quantities: ['SEA_SURFACE_TEMPERATURE'],
      labels: {
        PREVENTIVE: 'Pemeriksaan pemasangan dan pembacaan sensor suhu air laut',
        CORRECTIVE: 'Perbaikan sensor suhu air laut atau kabel pendukung',
        EMERGENCY: 'Pemulihan sensor suhu air laut',
        INSPECTION: 'Pemeriksaan kondisi dan data sensor suhu air laut'
      }
    }
  ]
}

const hfRadarProfile: MaintenanceProfileDefinition = {
  general: [
    {
      key: 'antenna-and-gps',
      section: 'Antena dan Shelter',
      labels: {
        PREVENTIVE: 'Periksa kabel antena, antena GPS, SeaSonde, dan lightning protection',
        CORRECTIVE: 'Perbaiki antena, GPS, kabel antena, atau lightning protection',
        EMERGENCY: 'Pemulihan cepat antena dan GPS agar sistem radar kembali aktif',
        INSPECTION: 'Pemeriksaan antena, GPS, dan proteksi petir'
      }
    },
    {
      key: 'module-box',
      section: 'Perangkat Radar',
      labels: {
        PREVENTIVE: 'Periksa box SeaSonde, power board, front panel, module RX/TX, filter, dan Mac mini',
        CORRECTIVE: 'Perbaiki module SeaSonde, power board, RX/TX, filter, atau Mac mini',
        EMERGENCY: 'Pulihkan module radar yang kritis agar data kembali diterima',
        INSPECTION: 'Pemeriksaan module utama SeaSonde'
      }
    },
    {
      key: 'power-and-led',
      section: 'Catu Daya',
      labels: {
        PREVENTIVE: 'Periksa LED power board, baterai, solar panel, dan kestabilan input-output',
        CORRECTIVE: 'Perbaiki power board, baterai, solar panel, atau kestabilan daya',
        EMERGENCY: 'Pulihkan catu daya dan modul kritis radar',
        INSPECTION: 'Pemeriksaan indikator daya dan kestabilan input-output'
      }
    },
    {
      key: 'server-pattern',
      section: 'Server dan Pola Antena',
      labels: {
        PREVENTIVE: 'Periksa koneksi ethernet, server, dan pola antena',
        CORRECTIVE: 'Perbaiki koneksi ethernet, server, atau pola antena yang bermasalah',
        EMERGENCY: 'Pulihkan koneksi server dan pola antena agar data kembali tersedia',
        INSPECTION: 'Pemeriksaan server, ethernet, dan pola antena'
      }
    },
    {
      key: 'routine-cleaning',
      section: 'Perawatan Rutin',
      labels: {
        PREVENTIVE: 'Pembersihan panel surya, perangkat shelter, dan area site',
        INSPECTION: 'Verifikasi kebutuhan pembersihan area site dan shelter'
      },
      types: ['PREVENTIVE', 'INSPECTION']
    }
  ],
  sensors: [
    {
      key: 'surface-current',
      section: 'Penerimaan Data',
      quantities: ['SURFACE_CURRENT_SPEED', 'SURFACE_CURRENT_DIRECTION'],
      labels: {
        PREVENTIVE: 'Verifikasi penerimaan data arus radial/total dan kestabilan hasil radar',
        CORRECTIVE: 'Perbaiki penerimaan data arus dan verifikasi hasil radar',
        EMERGENCY: 'Pulihkan penerimaan data arus radar',
        INSPECTION: 'Pemeriksaan penerimaan data arus radar'
      }
    },
    {
      key: 'wave',
      section: 'Penerimaan Data',
      quantities: ['WAVE_HEIGHT', 'WAVE_DIRECTION', 'WAVE_PERIOD'],
      labels: {
        PREVENTIVE: 'Verifikasi penerimaan data gelombang dari sistem radar',
        CORRECTIVE: 'Perbaiki penerimaan data gelombang dari sistem radar',
        EMERGENCY: 'Pulihkan penerimaan data gelombang radar',
        INSPECTION: 'Pemeriksaan data gelombang dari sistem radar'
      }
    }
  ]
}

function profileForCategory(category?: string): MaintenanceProfileDefinition {
  if (['VAWS'].includes(category || '')) return vawsProfile
  if (['HF_RADAR_MONOPOLES', 'HF_RADAR_ARRAY'].includes(category || '')) return hfRadarProfile
  if (['MAWS', 'AWS_MARITIM', 'TIDE_GAUGE', 'WAVE_BUOY', 'MET_BUOY'].includes(category || '')) return meteoMarineProfile
  return { general: [...defaultGeneralActivities], sensors: [...defaultSensorActivities] }
}

function normalizeMaintenanceType(value?: string): MaintenanceTypeKey {
  return supportedTypes.includes(value as MaintenanceTypeKey) ? (value as MaintenanceTypeKey) : 'INSPECTION'
}

function catalogLabel(items: ChecklistCatalogItem[] = [], group: string, value?: string) {
  return items.find((item) => item.group === group && item.value === value)?.label || value || '-'
}

function activityLabel(labels: ActivityLabels, maintenanceType: MaintenanceTypeKey) {
  return labels[maintenanceType] || labels.DEFAULT || ''
}

function includeForType(types: MaintenanceTypeKey[] | undefined, maintenanceType: MaintenanceTypeKey) {
  return !types?.length || types.includes(maintenanceType)
}

function assetSensors(asset?: ChecklistAssetLike | null) {
  return asset?.sensorsDetailed?.length ? asset.sensorsDetailed : asset?.sensors || []
}

function matchesQuantity(definition: SensorActivityDefinition, quantity: string) {
  return definition.quantities.includes('*') || definition.quantities.includes(quantity)
}

function categoryProfileEntries(category: string) {
  const profile = profileForCategory(category)
  return { category, ...profile }
}

function defaultProfileCatalog() {
  return [
    categoryProfileEntries('GENERIC'),
    categoryProfileEntries('MAWS'),
    categoryProfileEntries('TIDE_GAUGE'),
    categoryProfileEntries('WAVE_BUOY'),
    categoryProfileEntries('MET_BUOY'),
    categoryProfileEntries('VAWS'),
    categoryProfileEntries('HF_RADAR_MONOPOLES'),
    categoryProfileEntries('HF_RADAR_ARRAY')
  ]
}

export function seedMaintenanceTemplates() {
  const createdAt = '2026-01-01T00:00:00.000Z'
  let index = 0
  const templates: MaintenanceTemplate[] = []

  for (const profile of defaultProfileCatalog()) {
    for (const activity of profile.general) {
      for (const maintenanceType of supportedTypes) {
        const label = activityLabel(activity.labels, maintenanceType)
        if (!label || !includeForType(activity.types, maintenanceType)) continue
        index += 1
        templates.push({
          id: `mnttpl-${String(index).padStart(4, '0')}`,
          category: profile.category,
          maintenanceType,
          scope: 'GENERAL',
          section: activity.section,
          activityLabel: label,
          activityKey: activity.key,
          active: true,
          sortOrder: index,
          createdAt
        })
      }
    }

    for (const activity of profile.sensors) {
      for (const maintenanceType of supportedTypes) {
        const label = activityLabel(activity.labels, maintenanceType)
        if (!label || !includeForType(activity.types, maintenanceType)) continue
        for (const quantity of activity.quantities) {
          index += 1
          templates.push({
            id: `mnttpl-${String(index).padStart(4, '0')}`,
            category: profile.category,
            maintenanceType,
            scope: 'SENSOR',
            section: activity.section,
            activityLabel: label,
            activityKey: activity.key,
            measuredQuantity: quantity === '*' ? '' : quantity,
            active: true,
            sortOrder: index,
            createdAt
          })
        }
      }
    }
  }

  return templates
}

function templateMatchesSensor(template: MaintenanceTemplate, sensor: ChecklistSensorLike) {
  if (template.scope !== 'SENSOR') return false
  // Perangkat pendukung (DCP, modem, catu daya) tidak mengukur besaran;
  // pekerjaannya tercakup pada checklist umum, bukan aktivitas sensor.
  if (!sensor.measuredQuantity) return false
  if (template.measuredQuantity && template.measuredQuantity !== sensor.measuredQuantity) return false
  if (template.sensorType && template.sensorType !== sensor.sensorType) return false
  return true
}

export function buildMaintenanceChecklistOptions(input: {
  asset?: ChecklistAssetLike | null
  maintenanceType?: string
  catalogs?: ChecklistCatalogItem[]
  templates?: MaintenanceTemplate[]
  includeInactive?: boolean
}) {
  const maintenanceType = normalizeMaintenanceType(input.maintenanceType)
  const catalogs = input.catalogs || []
  const templateSource = input.templates?.length ? input.templates : seedMaintenanceTemplates()
  const candidateCategories = [input.asset?.category || '', 'GENERIC']
  const categoryTemplates = templateSource
    .filter((item) => (input.includeInactive || item.active) && item.maintenanceType === maintenanceType && candidateCategories.includes(item.category))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.activityLabel.localeCompare(b.activityLabel, 'id'))
  const generalOptions: MaintenanceChecklistOption[] = categoryTemplates
    .filter((item) => item.scope === 'GENERAL')
    .map((item) => ({
      id: `GEN__${item.id}`,
      section: item.section,
      label: item.activityLabel,
      scope: 'GENERAL' as const
    }))

  const sensorOptions: MaintenanceChecklistOption[] = []
  for (const sensor of assetSensors(input.asset)) {
    for (const template of categoryTemplates.filter((item) => item.scope === 'SENSOR' && templateMatchesSensor(item, sensor))) {
      sensorOptions.push({
        id: `SNS__${sensor.id}__${template.id}`,
        section: template.section,
        label: template.activityLabel,
        detail: `${sensor.name} | ${sensor.sensorTypeLabel || catalogLabel(catalogs, 'SENSOR_TYPE', sensor.sensorType)} | ${sensor.measuredQuantityLabel || catalogLabel(catalogs, 'MEASURED_QUANTITY', sensor.measuredQuantity)}`,
        scope: 'SENSOR',
        sensorId: sensor.id,
        sensorName: sensor.name,
        sensorType: sensor.sensorType,
        sensorTypeLabel: sensor.sensorTypeLabel || catalogLabel(catalogs, 'SENSOR_TYPE', sensor.sensorType),
        measuredQuantity: sensor.measuredQuantity,
        measuredQuantityLabel: sensor.measuredQuantityLabel || catalogLabel(catalogs, 'MEASURED_QUANTITY', sensor.measuredQuantity)
      })
    }
  }

  if (!sensorOptions.length && !generalOptions.length) {
    return buildMaintenanceChecklistOptions({
      ...input,
      asset: { ...(input.asset || { category: '' }), category: 'GENERIC', sensors: assetSensors(input.asset) },
      templates: templateSource
    })
  }

  return [...generalOptions, ...sensorOptions]
}

export function parseMaintenanceChecklistSelection(value?: string) {
  if (!value) return null
  if (value.startsWith('GEN__')) {
    return { scope: 'GENERAL' as const, key: value.slice(5) }
  }
  if (value.startsWith('SNS__')) {
    const [, sensorId, key] = value.split('__')
    if (sensorId && key) return { scope: 'SENSOR' as const, sensorId, key }
  }
  return null
}

export function checklistSensorIds(values: string[] = []) {
  return [...new Set(values.map((value) => parseMaintenanceChecklistSelection(value)?.scope === 'SENSOR'
    ? parseMaintenanceChecklistSelection(value)?.sensorId
    : undefined).filter(Boolean) as string[])]
}

export function maintenanceChecklistLabel(input: {
  asset?: ChecklistAssetLike | null
  maintenanceType?: string
  value?: string
  catalogs?: ChecklistCatalogItem[]
  templates?: MaintenanceTemplate[]
}) {
  const options = buildMaintenanceChecklistOptions({
    asset: input.asset,
    maintenanceType: input.maintenanceType,
    catalogs: input.catalogs,
    templates: input.templates,
    includeInactive: true
  })
  const option = options.find((item) => item.id === input.value)
  if (!option) return input.value || '-'
  return option.scope === 'SENSOR'
    ? `${option.sensorName} | ${option.label}`
    : option.label
}
