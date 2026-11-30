/**
 * MAWS dan AWS Maritim berada dalam satu kategori aset (MAWS) sejak November 2026.
 * Keduanya dibedakan dari kode aset: AWS Maritim berkode AWSM-### (dulu AWS-###),
 * MAWS tetap MAWS-###. Sumber datanya tetap berbeda (MAWS dari Elasticsearch,
 * AWS Maritim dari API monitoring AWS Center), jadi pencocokan ke API memakai
 * pembeda ini, bukan kategori.
 */
export const AWSM_KODE_PREFIX = 'AWSM-'

export function apakahAwsMaritim(asset?: { category?: string; code?: string } | null) {
  if (!asset) return false
  if (asset.category === 'AWS_MARITIM') return true
  return asset.category === 'MAWS' && String(asset.code || '').toUpperCase().startsWith(AWSM_KODE_PREFIX)
}

/** Kelompok aset untuk pencocokan ke API monitoring: AWS Maritim terpisah dari MAWS. */
export function grupMonitoringAset(asset?: { category?: string; code?: string } | null) {
  return apakahAwsMaritim(asset) ? 'AWS_MARITIM' : String(asset?.category || '')
}
