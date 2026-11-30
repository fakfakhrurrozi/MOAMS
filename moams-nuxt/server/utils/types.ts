import type { Peran } from '~~/shared/peran'
import type { CatalogGroup } from '~~/shared/system-catalog'
import type { MaintenanceTemplate } from '~~/shared/maintenance-templates'
import type { SensorTemplate } from '~~/shared/sensor-template'

export type AssetStatus = string
export type AssetCategory = string
/** PORTABLE: foto alat aloptama portable (relatedId = id aset), disimpan di server, tidak ke Drive. */
export type AttachmentScope = 'GENERAL' | 'MAINTENANCE' | 'CALIBRATION' | 'PORTABLE'
export type AttachmentKind = 'DOCUMENT' | 'PHOTO'

export interface AssetSensor {
  id: string
  name: string
  sensorType: string
  manufacturer?: string
  model?: string
  serialNumber?: string
  /** IMEI untuk modem komunikasi (GSM/Iridium); kosong untuk sensor biasa. */
  imei?: string
  /** Kosong untuk perangkat pendukung (DCP, modem, catu daya) yang tidak mengukur besaran. */
  measuredQuantity: string
  measurementRange?: string
  accuracy?: string
  resolution?: string
  installationPoint?: string
  operatingPrinciple?: string
  performanceCharacteristics?: string
  sitingExposure?: string
  shielding?: string
  /** Ketinggian sensor dari permukaan, dalam cm. */
  heightAboveGroundCm?: number
  /** @deprecated field lama (berlabel meter, tetapi diisi dalam cm); dipindah apa adanya ke heightAboveGroundCm saat dibaca. */
  heightAboveGroundMeters?: number
  observationProgramme?: string
  observationTimes?: string
  observer?: string
  averagingMethod?: string
  dataProcessingMethod?: string
  dataQualityFlag?: string
  measurementUncertainty?: string
  status: string
  description?: string
}

/** Kontak yang dapat dihubungi untuk sebuah aset, misalnya kru kapal VAWS. */
export interface AssetContact {
  name: string
  role?: string
  phone?: string
  email?: string
  organization?: string
}

export interface LastKnownPosition {
  latitude: number
  longitude: number
  /** Waktu posisi (ISO). */
  at: string
  source: 'monitoring' | 'trajectory'
}

export interface Asset {
  id: string
  /** Kode Aset: kode inventaris Direktorat Meteorologi Maritim (MAWS-001, AWSM-001 untuk AWS Maritim, MMS1_VAWS_26, RADAR-001). */
  code: string
  /** WIGOS Station Identifier (WMO-No. 1192 elemen 3-06), misalnya 0-22000-0-5301766. */
  wigosId?: string
  /** @deprecated Digabung ke `code` oleh migrasi kode-aset-2026-10; hanya dibaca migrasi. */
  previousCode?: string
  /** @deprecated Digabung ke `code` oleh migrasi kode-aset-2026-10; hanya dibaca migrasi. */
  bmkgId?: string
  name: string
  assetType: string
  category: AssetCategory
  vendor: string
  model: string
  serialNumber: string
  procurementYear?: number
  installationDate?: string
  status: AssetStatus
  province: string
  regency: string
  latitude: number
  longitude: number
  notes?: string
  /** Nomor dari pihak lain (ID AWS Center 3000000001, kode site radar) atau IMEI; "-" bila tidak ada. */
  inventoryNumber?: string
  description?: string
  manufacturerCountry?: string
  manufacturerWebsite?: string
  ownershipUnit?: string
  networkOperatingAuthority?: string
  networkType?: string
  networkPurpose?: string
  condition?: string
  criticality?: string
  operatingEnvironment?: string
  siteName?: string
  /** Kecamatan. */
  district?: string
  /** Kelurahan/desa. */
  village?: string
  elevationMeters?: number
  stationAdministrativeInfo?: string
  surroundingsDescription?: string
  obstaclesDescription?: string
  instrumentLayout?: string
  cablingDescription?: string
  climatologicalDescription?: string
  measuredQuantities?: string[]
  sensors?: AssetSensor[]
  samplingIntervalSeconds?: number
  transmissionIntervalMinutes?: number
  powerSource?: string
  communicationMethods?: string[]
  telemetryProvider?: string
  ipRating?: string
  firmwareVersion?: string
  calibrationIntervalMonths?: number
  technicalContactName?: string
  technicalContactEmail?: string
  technicalContactPhone?: string
  custodianName?: string
  custodianEmail?: string
  landOwnershipStatus?: string
  landAreaSqm?: number
  landOwnerName?: string
  landAddress?: string
  landCertificateNumber?: string
  landNotes?: string
  pksNumber?: string
  pksPartner?: string
  pksStartDate?: string
  pksEndDate?: string
  pksScope?: string
  pksNotes?: string
  /** Sumber dana pengadaan, misalnya Rupiah Murni, Pinjaman Luar Negeri, SBSN. */
  fundingSource?: string
  /** Kontak tambahan (kru kapal, kantor operator) di luar kontak teknis utama. */
  contacts?: AssetContact[]
  // Metadata WIGOS (WMO-No. 1192). Elemen lain diturunkan dari field yang
  // sudah ada; lihat server/utils/wigos-metadata.ts.
  /** 1-05 */ representativeness?: string
  /** 2-01 */ applicationAreas?: string[]
  /** 2-02 */ programmeAffiliation?: string
  /** 3-04 */ stationType?: string
  /** 3-10 */ stationCluster?: string
  /** 4-01 (skema 4-02 IGBP) */ surfaceCover?: string
  /** 4-03 */ topography?: string
  /** 4-04 */ eventsAtFacility?: string
  /** 4-06 */ surfaceRoughness?: string
  /** 4-07 */ climateZone?: string
  /** 5-03 spesifikasi instrumen utama, misalnya frekuensi radar */ instrumentSpecifications?: string
  /** 6-03 */ samplingStrategy?: string
  /** 6-08 */ observationSchedule?: string
  /** 7-02 */ processingCentre?: string
  /** 7-04 */ spatialReportingInterval?: string
  /** 7-06 */ dataLevel?: string
  /** 7-07 */ dataFormat?: string
  /** 7-10 */ referenceTime?: string
  /** 7-11, misalnya datum tinggi muka air */ referenceDatum?: string
  /** 7-13 dalam menit */ reportingLatencyMinutes?: number
  /** 7-14 */ internationalExchange?: string
  /** 8-04 */ qualityFlaggingSystem?: string
  /** 9-02 */ dataPolicy?: string
  monitoringSystem?: string
  monitoringStationName?: string
  issueFollowUp?: string
  issueFollowUpBy?: string
  issueFollowUpUpdatedAt?: string
  /** VAWS: posisi terakhir yang diketahui, diperbarui oleh sinkronisasi trajectory. */
  lastKnownPosition?: LastKnownPosition
  /**
   * Aloptama portable: dipinjam/dipasang sementara untuk kegiatan tertentu. Tidak ikut
   * peta Jaringan Aloptama, monitoring, maupun Aloptama Terdekat; penggunaannya
   * dicatat di MoamsData.portableUsage.
   */
  portable?: boolean
  /** Foto utama portable (id dokumen scope PORTABLE) untuk daftar; kosong = foto pertama. */
  portableCoverPhotoId?: string
  sourceSystem?: string
  sourceSheet?: string
  sourceReference?: string
  createdAt?: string
  updatedAt?: string
}

/** Identitas fisik satu sensor/perangkat yang berubah saat penggantian. */
export interface SensorIdentity {
  manufacturer: string
  model: string
  serialNumber: string
  imei: string
}

/**
 * Penggantian satu sensor pada sebuah maintenance. Satu perangkat fisik yang
 * tercatat sebagai beberapa sensor (misalnya anemometer ultrasonik untuk
 * kecepatan dan arah angin) menghasilkan satu entri per sensor dengan
 * `groupId` yang sama.
 */
export interface SensorReplacement {
  sensorId: string
  groupId: string
  previous: SensorIdentity
  replacement: SensorIdentity
  reason?: string
}

/**
 * Suku cadang yang dipakai pada satu maintenance. Bila `replacementGroupId` terisi,
 * barang ini adalah unit baru untuk penggantian sensor dengan groupId tersebut.
 */
export interface SparePartUsage {
  sparePartId: string
  /** Kode lokasi gudang (Master Data WAREHOUSE) tempat barang diambil. */
  warehouse: string
  quantity: number
  replacementGroupId?: string
  note?: string
}

export interface MaintenanceLog {
  id: string
  assetId: string
  maintenanceDate: string
  maintenanceType: string
  technician: string
  location: string
  durationHours?: number
  description: string
  checklist: string[]
  sensorIds?: string[]
  sensorReplacements?: SensorReplacement[]
  sparePartUsage?: SparePartUsage[]
  technicianNotes?: string
  createdAt?: string
  photoBefore?: string
  photoAfter?: string
  attachment?: string
}

export interface CalibrationLog {
  id: string
  assetId: string
  calibrationDate: string
  vendor: string
  certificateNumber: string
  expiryDate: string
  result: string
  calibrationType?: string
  calibrationMethod?: string
  calibratedParameters?: string[]
  sensorIds?: string[]
  calibratedSensorTypes?: string[]
  certificateFile?: string
  notes?: string
}

/**
 * Satu berkas di dalam sebuah dokumen. Dokumen umum boleh memuat banyak berkas,
 * misalnya manual book yang terdiri atas beberapa jilid. Dokumen lama yang hanya
 * punya satu berkas tetap terbaca lewat `documentAttachments()`, yang menyusun
 * entri ini dari field berkas tunggal.
 */
/** Status berkas di Google Drive. Berkas lama (sebelum fitur Drive) tidak punya status. */
export type DriveStatus = 'pending' | 'uploaded'

/** Field Google Drive yang sama untuk lampiran dan dokumen berkas tunggal. */
export interface DriveFileFields {
  driveStatus?: DriveStatus
  /** Sejak kapan berkas menunggu dikirim ke Drive (ISO). */
  drivePendingSince?: string
  driveFileId?: string
  /** Tautan untuk membuka berkas di Google Drive (webViewLink). */
  driveUrl?: string
  /** Lokasi folder di Drive, mis. "MAWS/MAWS-001 - MAWS Bajoe". */
  driveFolderPath?: string
  driveUploadedAt?: string
  driveAttempts?: number
  driveError?: string
  driveLastAttemptAt?: string
}

export interface DocumentAttachment extends DriveFileFields {
  id: string
  storedFileName: string
  originalFileName?: string
  mimeType?: string
  fileSize?: number
  storageBucket?: string
  uploadedAt?: string
}


export interface AssetDocument extends DriveFileFields {
  id: string
  assetId: string
  scope?: AttachmentScope
  relatedId?: string
  kind?: AttachmentKind
  category?: string
  title: string
  description?: string
  storedFileName?: string
  originalFileName?: string
  mimeType?: string
  fileSize?: number
  storageBucket?: string
  fileUrl?: string
  externalUrl?: string
  linkProvider?: string
  /** Berkas tambahan selain berkas utama; kosong untuk dokumen lama. */
  attachments?: DocumentAttachment[]
  createdAt: string
  updatedAt?: string
}

export interface User {
  username: string
  name: string
  role: Peran
  active: boolean
  createdAt: string
}

export interface UserCredential extends User {
  password?: string
  passwordHash?: string
}

export interface CatalogItem {
  id: string
  group: CatalogGroup
  value: string
  label: string
  parentValue?: string
  metadata?: Record<string, string>
  active: boolean
  deleted?: boolean
  createdAt: string
}

export interface MonitoringStation {
  stationName: string
  locationName?: string
  system: string
  status: string
  rawStatus?: string
  severity: number
  availabilityPercent: number
  receivedData?: number
  expectedData?: number
  missingData?: number
  lastUpdate?: string | null
  latitude?: number | null
  longitude?: number | null
  positionTimestamp?: string | null
}

export interface MonitoringSnapshot {
  generatedAtUtc: string
  reportDate: string
  syncedAt: string
  reportMode?: 'daily' | 'near_realtime'
  windowStart?: string
  windowEnd?: string
  overallAverageSlaPercent?: number
  summary: Record<string, {
    total: number
    normal: number
    warning: number
    offline: number
    noData: number
    averageAvailabilityPercent: number
  }>
  stations: MonitoringStation[]
  topIssues: MonitoringStation[]
}

export interface OperationalStatusLog {
  id: string
  assetId: string
  monitoringSystem: string
  stationName: string
  status: string
  statuses: string[]
  startedOn: string
  lastInactiveOn: string
  recoveredOn?: string
  detectedAt: string
  resolvedAt?: string
  availabilityPercent?: number
  lastUpdate?: string | null
}

/** Jenis barang suku cadang. Stoknya dihitung dari sparePartLogs (buku besar). */
export interface SparePart {
  id: string
  /** Kode barang, mis. SC-001. */
  code: string
  name: string
  /** Master Data SPARE_PART_CATEGORY. */
  category: string
  /** Jenis sensor yang cocok (Master Data SENSOR_TYPE), untuk menyaring pilihan saat penggantian sensor. */
  sensorType?: string
  manufacturer?: string
  model?: string
  partNumber?: string
  /** Master Data SPARE_PART_UNIT, mis. UNIT, PCS. */
  unit: string
  /** Stok total di bawah angka ini ditandai menipis. */
  minStock: number
  /** Kategori aset yang memakai barang ini (mis. MAWS, VAWS). */
  compatibleCategories?: string[]
  notes?: string
  active: boolean
  createdAt: string
  updatedAt?: string
}

/**
 * Satu baris buku besar suku cadang. Jumlah bertanda: positif = stok bertambah,
 * negatif = stok berkurang. Mutasi antar gudang dicatat sebagai dua baris dengan
 * transferId yang sama. Baris dari maintenance (type MAINTENANCE) dibuat ulang setiap
 * maintenance disimpan, jadi hanya diubah lewat form maintenance.
 */
export type SparePartLogType = 'IN' | 'OUT' | 'TRANSFER' | 'ADJUSTMENT' | 'MAINTENANCE'
export interface SparePartLog {
  id: string
  sparePartId: string
  type: SparePartLogType
  warehouse: string
  quantity: number
  date: string
  transferId?: string
  maintenanceId?: string
  assetId?: string
  /** Sensor yang diganti dengan barang ini (penggantian sensor). */
  sensorIds?: string[]
  serialNumber?: string
  reference?: string
  note?: string
  createdBy?: string
  createdAt: string
}

/** Satu periode penggunaan aloptama portable. Selesai bila endDate terisi. */
export interface PortableUsage {
  id: string
  assetId: string
  startDate: string
  plannedEndDate?: string
  endDate?: string
  location: string
  province?: string
  latitude?: number
  longitude?: number
  activity: string
  responsiblePerson: string
  contact?: string
  notes?: string
  returnCondition?: string
  returnNotes?: string
  createdBy?: string
  createdAt: string
  updatedAt?: string
}

export interface MoamsData {
  assets: Asset[]
  maintenance: MaintenanceLog[]
  maintenanceTemplates: MaintenanceTemplate[]
  calibration: CalibrationLog[]
  documents: AssetDocument[]
  users: UserCredential[]
  catalogs: CatalogItem[]
  operationalStatusLogs: OperationalStatusLog[]
  monitoring?: MonitoringSnapshot
  /** Nama migrasi data yang sudah diterapkan, agar tidak dijalankan ulang. */
  appliedMigrations?: string[]
  /** Katalog Sensor (Master Data): isian Detail Alat yang disalin ke sensor aset. */
  sensorTemplates?: SensorTemplate[]
  spareParts?: SparePart[]
  sparePartLogs?: SparePartLog[]
  portableUsage?: PortableUsage[]
}
