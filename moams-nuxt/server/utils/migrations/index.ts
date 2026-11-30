import { readData, saveStateBackup, writeData } from '../store'
import type { MoamsData } from '../types'
import { ALOPTAMA_BARU_MIGRATION, applyAloptamaBaru } from './aloptama-baru'
import { applyDaftarAloptama, DAFTAR_ALOPTAMA_MIGRATION } from './daftar-aloptama'
import { applyGabungMawsAwsm, GABUNG_MAWS_AWSM_MIGRATION } from './gabung-maws-awsm'
import { applyHapusVaws, HAPUS_VAWS_MIGRATION } from './hapus-vaws'
import { applyHfRadar, HF_RADAR_MIGRATION } from './hf-radar'
import { applyHfRadarAoiBaru, HF_RADAR_AOI_BARU_MIGRATION } from './hf-radar-aoi-baru'
import { applyKatalogSensor, KATALOG_SENSOR_MIGRATION } from './katalog-sensor'
import { applyKategoriDokumen, KATEGORI_DOKUMEN_MIGRATION } from './kategori-dokumen'
import { applyKodeAset, KODE_ASET_MIGRATION } from './kode-aset'
import { applyMms1Metadata, MMS1_METADATA_MIGRATION } from './mms1-metadata'
import { applyPerbaikanData, PERBAIKAN_DATA_MIGRATION } from './perbaikan-data'
import { applyPksTautan, PKS_TAUTAN_MIGRATION } from './pks-tautan'
import { applyWigosAwal, WIGOS_AWAL_MIGRATION } from './wigos-awal'

/**
 * Migrasi data yang dijalankan sekali saat server menyala, berurutan. Nama
 * migrasi yang sudah berhasil dicatat di `appliedMigrations`, jadi menyalakan
 * ulang server tidak mengulanginya dan perubahan pengguna sesudahnya tidak
 * tertimpa. Sebelum menulis, salinan data lama disimpan lewat saveStateBackup.
 */
const migrations: Array<{ name: string; apply: (data: MoamsData) => unknown }> = [
  { name: MMS1_METADATA_MIGRATION, apply: applyMms1Metadata },
  { name: KODE_ASET_MIGRATION, apply: applyKodeAset },
  { name: DAFTAR_ALOPTAMA_MIGRATION, apply: applyDaftarAloptama },
  { name: WIGOS_AWAL_MIGRATION, apply: applyWigosAwal },
  { name: ALOPTAMA_BARU_MIGRATION, apply: applyAloptamaBaru },
  { name: HF_RADAR_MIGRATION, apply: applyHfRadar },
  { name: PERBAIKAN_DATA_MIGRATION, apply: applyPerbaikanData },
  { name: HAPUS_VAWS_MIGRATION, apply: applyHapusVaws },
  { name: PKS_TAUTAN_MIGRATION, apply: applyPksTautan },
  { name: KATALOG_SENSOR_MIGRATION, apply: applyKatalogSensor },
  { name: KATEGORI_DOKUMEN_MIGRATION, apply: applyKategoriDokumen },
  { name: GABUNG_MAWS_AWSM_MIGRATION, apply: applyGabungMawsAwsm },
  { name: HF_RADAR_AOI_BARU_MIGRATION, apply: applyHfRadarAoiBaru }
]

export async function runDataMigrations() {
  const original = await readData()
  // Dikerjakan pada salinan supaya migrasi yang gagal di tengah jalan tidak
  // meninggalkan data setengah berubah di cache bersama.
  const data = structuredClone(original)
  const applied = new Set(data.appliedMigrations || [])
  const results: Array<{ name: string; report: unknown }> = []
  for (const migration of migrations) {
    if (applied.has(migration.name)) continue
    results.push({ name: migration.name, report: migration.apply(data) })
    applied.add(migration.name)
  }
  if (!results.length) return { results, backup: null }
  const backup = await saveStateBackup(original, `sebelum-${results.map(item => item.name).join('+')}`.slice(0, 120))
  data.appliedMigrations = [...applied]
  await writeData(data)
  return { results, backup }
}
