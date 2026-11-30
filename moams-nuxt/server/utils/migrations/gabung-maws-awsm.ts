import { AWSM_KODE_PREFIX } from '~~/shared/maws-awsm'
import type { MoamsData } from '../types'

/**
 * Penggabungan kategori AWS Maritim ke MAWS (November 2026):
 * - aset AWS_MARITIM menjadi kategori MAWS dan kodenya AWS-### menjadi AWSM-###
 *   (kode lain yang belum berawalan AWSM- diberi nomor AWSM-### berikutnya), karena
 *   kode itulah pembeda AWS Maritim dari MAWS;
 * - kategori AWS_MARITIM di master data ditandai terhapus; jenis alat "AWS Maritim"
 *   dipindah ke MAWS, sedangkan duplikatnya (jenis yang sudah ada di MAWS) dihapus;
 * - template maintenance AWS_MARITIM yang isinya sama dengan template MAWS dibuang,
 *   sisanya (hasil ubahan pengguna) dipindah ke MAWS.
 * Id aset tidak berubah, jadi maintenance, kalibrasi, dokumen, dan tautan monitoring
 * manual tetap terhubung.
 */
export const GABUNG_MAWS_AWSM_MIGRATION = 'gabung-maws-awsm-2026-11'

export function applyGabungMawsAwsm(data: MoamsData) {
  const now = new Date().toISOString()
  const dipakai = new Set(data.assets.map(asset => String(asset.code || '').toUpperCase()))
  const nomorBerikut = () => {
    for (let n = 1; ; n += 1) {
      const kode = `${AWSM_KODE_PREFIX}${String(n).padStart(3, '0')}`
      if (!dipakai.has(kode)) return kode
    }
  }

  const kodeDiganti: string[] = []
  let asetDipindah = 0
  for (const asset of data.assets) {
    if (asset.category !== 'AWS_MARITIM') continue
    asset.category = 'MAWS'
    const lama = String(asset.code || '')
    if (!lama.toUpperCase().startsWith(AWSM_KODE_PREFIX)) {
      const pola = /^AWS-(\d+)$/i.exec(lama)
      let baru = pola ? `${AWSM_KODE_PREFIX}${pola[1]}` : nomorBerikut()
      if (dipakai.has(baru.toUpperCase())) baru = nomorBerikut()
      dipakai.delete(lama.toUpperCase())
      dipakai.add(baru.toUpperCase())
      asset.code = baru
      kodeDiganti.push(`${lama} -> ${baru}`)
    }
    asset.updatedAt = now
    asetDipindah += 1
  }

  // Master data: kategori dan jenis alat
  let katalogDiubah = 0
  for (const item of data.catalogs) {
    if (item.deleted) continue
    if (item.group === 'ASSET_CATEGORY' && item.value === 'AWS_MARITIM') {
      item.deleted = true
      item.active = false
      katalogDiubah += 1
    }
    if (item.group === 'ASSET_TYPE' && item.parentValue === 'AWS_MARITIM') {
      const sudahAda = data.catalogs.some(other => other !== item && !other.deleted && other.group === 'ASSET_TYPE' && other.parentValue === 'MAWS' && other.value === item.value)
      if (sudahAda) {
        item.deleted = true
        item.active = false
      } else {
        item.parentValue = 'MAWS'
      }
      katalogDiubah += 1
    }
  }

  // Template maintenance
  const isi = (t: any) => [t.maintenanceType, t.scope, t.section, t.activityLabel, t.activityKey].join('|')
  const isiMaws = new Set(data.maintenanceTemplates.filter(t => t.category === 'MAWS').map(isi))
  const sebelum = data.maintenanceTemplates.length
  let templateDipindah = 0
  data.maintenanceTemplates = data.maintenanceTemplates.filter((t) => {
    if (t.category !== 'AWS_MARITIM') return true
    if (isiMaws.has(isi(t))) return false
    t.category = 'MAWS'
    isiMaws.add(isi(t))
    templateDipindah += 1
    return true
  })

  return {
    asetDipindah,
    kodeDiganti: kodeDiganti.length,
    contohKode: kodeDiganti.slice(0, 3),
    katalogDiubah,
    templateDibuang: sebelum - data.maintenanceTemplates.length,
    templateDipindah
  }
}
