import { DOCUMENT_CATEGORY_SEEDS } from '../catalogs'
import type { MoamsData } from '../types'

/**
 * Penataan kategori dokumen (Oktober 2026):
 * - Berita Acara digabung ke BAST ("BAST dan Berita Acara");
 * - Dokumen Lahan digabung ke PKS ("Dokumen PKS");
 * - SOP dan Wiring Diagram digabung ke Manual Book ("Manual Book, SOP, dan Wiring Diagram");
 * - Sertifikat Kalibrasi menjadi "Kalibrasi";
 * - kategori baru "Maintenance"; "Lainnya" selalu paling bawah (urutan di catalogItems).
 * Dokumen pada kategori lama dipindah ke kategori gabungannya; entri kategori lama
 * ditandai terhapus (tidak dibuang) agar tidak dibuat ulang dari data bawaan.
 */
export const KATEGORI_DOKUMEN_MIGRATION = 'kategori-dokumen-2026-10'

export const KATEGORI_DOKUMEN_GABUNG: Record<string, string> = {
  BERITA_ACARA: 'BAST',
  LAND_DOCUMENT: 'PKS',
  SOP: 'MANUAL_BOOK',
  WIRING_DIAGRAM: 'MANUAL_BOOK'
}

export function applyKategoriDokumen(data: MoamsData) {
  const now = new Date().toISOString()
  const dipindah: Record<string, number> = {}
  for (const document of data.documents) {
    const tujuan = KATEGORI_DOKUMEN_GABUNG[document.category || '']
    if (!tujuan) continue
    dipindah[`${document.category} -> ${tujuan}`] = (dipindah[`${document.category} -> ${tujuan}`] || 0) + 1
    document.category = tujuan
    document.updatedAt = now
  }

  const diganti: string[] = []
  for (const seed of DOCUMENT_CATEGORY_SEEDS) {
    const item = data.catalogs.find(entry => entry.group === 'DOCUMENT_CATEGORY' && entry.value === seed.value && !entry.deleted)
    if (item) {
      if (item.label !== seed.label) diganti.push(`${item.label} -> ${seed.label}`)
      item.label = seed.label
      item.active = true
    } else {
      data.catalogs.push({ id: `catalog-dokumen-${seed.value.toLowerCase()}`, group: 'DOCUMENT_CATEGORY', value: seed.value, label: seed.label, active: true, createdAt: now })
      diganti.push(`baru: ${seed.label}`)
    }
  }
  let dihapus = 0
  for (const item of data.catalogs) {
    if (item.group === 'DOCUMENT_CATEGORY' && KATEGORI_DOKUMEN_GABUNG[item.value] && !item.deleted) {
      item.deleted = true
      item.active = false
      dihapus += 1
    }
  }
  return { dokumenDipindah: dipindah, kategori: diganti, kategoriLamaDihapus: dihapus }
}
