# Pemetaan Metadata WIGOS (WMO-No. 1192) di MOAMS

Dokumen ini memetakan elemen WIGOS Metadata Standard (WMDS, WMO-No. 1192) ke
field MOAMS. Kelengkapan dihitung oleh `server/utils/wigos-metadata.ts` dan
tampil pada tab **Kelengkapan Metadata** di profil aset. Angka kelengkapan adalah
indikator pengisian, bukan sertifikasi WMO.

Status elemen mengikuti Tabel 2 WMO-No. 1192: **M** wajib, **C** bersyarat,
**O** opsional. Elemen C dihitung wajib bila syaratnya berlaku untuk aset
(misalnya 7-04 untuk kapal dan radar). Daftar kode ada di
`shared/wigos-metadata.ts`; nilainya mengikuti notasi WMDR
(codes.wmo.int/wmdr) bila tabel kodenya baku.

## 1. Variabel Teramati

| ID | Elemen | M/C/O | Sumber di MOAMS |
| --- | --- | --- | --- |
| 1-01 | Observed variable - measurand | M | Besaran setiap sensor (Detail Alat) |
| 1-02 | Measurement unit | C | Satuan besaran di Master Data |
| 1-03 | Temporal extent | M | Tanggal instalasi ("sejak ... hingga sekarang") |
| 1-04 | Spatial extent | M | Turunan: titik koordinat, lintasan kapal, atau area cakupan radar |
| 1-05 | Representativeness | O | `representativeness` (skala WMO-No. 8 Annex 1.B) |

## 2. Tujuan Observasi

| ID | Elemen | M/C/O | Sumber |
| --- | --- | --- | --- |
| 2-01 | Application area(s) | O | `applicationAreas` (area aplikasi WMO RRR) |
| 2-02 | Programme/network affiliation | M | `programmeAffiliation` |

## 3. Stasiun/Platform

| ID | Elemen | M/C/O | Sumber |
| --- | --- | --- | --- |
| 3-01 | Region of origin of data | C | Otomatis: RA V - Pasifik Barat Daya |
| 3-02 | Territory of origin of data | C | Otomatis: Indonesia |
| 3-03 | Station/platform name | M | Nama Aset |
| 3-04 | Station/platform type | M | `stationType` (WMDR FacilityType: landFixed, seaMobile, ...) |
| 3-06 | Station/platform unique identifier | M | `wigosId` (WIGOS ID); Kode Aset dan Nomor Inventaris tetap dicatat sebagai identitas lokal |
| 3-07 | Geospatial location | M | Latitude, longitude, elevasi (WGS-84); posisi kapal dari data VAWS |
| 3-08 | Data communication method | O | Metode komunikasi dan provider telemetri |
| 3-09 | Station operating status | M | Otomatis dari Status Operasional (ReportingStatus) |
| 3-10 | Station/platform cluster | O | `stationCluster` |

## 4. Lingkungan

| ID | Elemen | M/C/O | Sumber |
| --- | --- | --- | --- |
| 4-01 | Surface cover | O | `surfaceCover` (IGBP) |
| 4-02 | Surface cover classification scheme | C | Otomatis "IGBP" bila 4-01 diisi |
| 4-03 | Topography or bathymetry | O | `topography` |
| 4-04 | Events at observing facility | O | `eventsAtFacility`, ditambah Riwayat Status |
| 4-05 | Site information | O | Lingkungan sekitar, halangan, layout instrumen |
| 4-06 | Surface roughness | O | `surfaceRoughness` (klasifikasi Davenport) |
| 4-07 | Climate zone | O | `climateZone` (Köppen-Geiger) dan deskripsi klimatologis |

## 5. Instrumen dan Metode Observasi

| ID | Elemen | M/C/O | Sumber |
| --- | --- | --- | --- |
| 5-01 | Source of observation | M | Otomatis: pembacaan otomatis, atau penginderaan jauh untuk radar |
| 5-02 | Measurement/observing method | M | Prinsip kerja sensor |
| 5-03 | Instrument specifications | O | Rentang ukur/akurasi sensor; `instrumentSpecifications` (frekuensi radar) |
| 5-04 | Instrument operating status | O | Status sensor |
| 5-05 | Vertical distance of sensor | C | Ketinggian sensor dari permukaan, dalam cm (mengikuti diagram stasiun; isian lama sudah dalam cm dan dipindah apa adanya) |
| 5-06 | Configuration of instrumentation | C | Shielding/pelindung |
| 5-07 | Instrument control schedule | O | Interval kalibrasi |
| 5-08 | Instrument control result | C | Modul Kalibrasi per sensor |
| 5-09 | Instrument model and serial number | O | Pabrikan, model, serial number (dan IMEI) sensor |
| 5-10 | Instrument routine maintenance | O | Template maintenance preventive kategori |
| 5-11 | Maintenance party | O | Teknisi maintenance terakhir |
| 5-12 | Geospatial location (instrumen) | C | Titik pemasangan sensor |
| 5-13 | Maintenance activity | O | Modul Maintenance, termasuk Log Penggantian Sensor |
| 5-14 | Status of observation | O | Belum dicatat |
| 5-15 | Exposure of instruments | C | Siting dan exposure sensor |

## 6. Sampling

| ID | Elemen | M/C/O | Sumber |
| --- | --- | --- | --- |
| 6-03 | Sampling strategy | O | `samplingStrategy` |
| 6-04 | Sampling time period | O | Metode averaging sensor |
| 6-06 | Temporal sampling interval | O | Interval sampling |
| 6-08 | Schedule of observation | M | `observationSchedule` |

## 7. Pemrosesan dan Pelaporan Data

| ID | Elemen | M/C/O | Sumber |
| --- | --- | --- | --- |
| 7-01 | Data-processing methods and algorithms | O | Metode pemrosesan sensor |
| 7-02 | Processing/analysis centre | O | `processingCentre` |
| 7-03 | Temporal reporting period | M | Interval pengiriman |
| 7-04 | Spatial reporting interval | C | `spatialReportingInterval` (wajib untuk kapal dan radar) |
| 7-05 | Software/processor and version | O | Versi firmware |
| 7-06 | Level of data | O | `dataLevel` |
| 7-07 | Data format | O | `dataFormat` |
| 7-09 | Aggregation period | O | Metode averaging sensor |
| 7-10 | Reference time | O | `referenceTime` |
| 7-11 | Reference datum | C | `referenceDatum` (wajib bila ada sensor tinggi muka air) |
| 7-13 | Timeliness (of reporting) | O | `reportingLatencyMinutes` |
| 7-14 | Schedule of international exchange | M | `internationalExchange` |

## 8. Kualitas Data

| ID | Elemen | M/C/O | Sumber |
| --- | --- | --- | --- |
| 8-01 | Uncertainty of measurement | O | Ketidakpastian pengukuran sensor |
| 8-03 | Quality flag | O | Flag kualitas data sensor |
| 8-04 | Quality flagging system | C | `qualityFlaggingSystem` |
| 8-05 | Traceability | C | Laboratorium dan sertifikat di Modul Kalibrasi |

## 9. Kepemilikan dan Kebijakan Data

| ID | Elemen | M/C/O | Sumber |
| --- | --- | --- | --- |
| 9-01 | Supervising organization | M | Unit pemilik dan otoritas pengelola |
| 9-02 | Data policy/use constraints | M | `dataPolicy` (WMO Unified Data Policy: core, recommended, terbatas) |

## 10. Kontak

| ID | Elemen | M/C/O | Sumber |
| --- | --- | --- | --- |
| 10-01 | Contact (nominated focal point) | M | Kontak teknis; kontak tambahan (kru kapal, kantor operator) |

## Elemen yang belum dicakup

Elemen 6-01, 6-02, 6-05, 7-08, 7-12, dan 8-02 lebih relevan untuk observasi
kimia, sampel, atau satelit, sehingga belum disediakan. Elemen bersyarat 6-07
(diurnal base time) hanya wajib untuk statistik harian, yang belum dilaporkan MOAMS.
Elemen 5-14 tercantum di tab tetapi belum dicatat.
