import type { CatalogGroup } from '~~/shared/system-catalog'
import { UNIDENTIFIED_REGENCY } from '~~/shared/wilayah-indonesia'

/**
 * Kabupaten/kota wajib ditulis dengan awalan "Kota " atau "Kabupaten ".
 *
 * Tanpa aturan ini, nama telanjang seperti "Bau Bau" dapat berdampingan dengan
 * "Kota Baubau", atau "Bandung" menjadi rancu antara kota dan kabupaten.
 * Keduanya membuat aset tersebar pada dua nilai sehingga hasil filter tidak
 * pernah lengkap. Nilai "Belum Teridentifikasi" tetap diizinkan sebagai
 * penanda data yang memang belum diketahui.
 */
export function assertRegencyNaming(group: CatalogGroup | undefined, label: string) {
  if (group !== 'REGENCY') return
  const trimmed = label.trim()
  if (trimmed === UNIDENTIFIED_REGENCY) return
  if (/^(Kota|Kabupaten)\s+\S/i.test(trimmed)) return
  throw createError({
    statusCode: 400,
    statusMessage: 'Nama kabupaten/kota harus diawali "Kota" atau "Kabupaten", '
      + `misalnya "Kota ${trimmed}" atau "Kabupaten ${trimmed}"`
  })
}
