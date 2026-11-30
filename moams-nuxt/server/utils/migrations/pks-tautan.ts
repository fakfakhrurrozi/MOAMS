import { movePksNoteLinks } from '../pks-links'
import type { MoamsData } from '../types'

/**
 * Tautan dokumen yang selama ini ditulis di Catatan PKS (misalnya folder
 * Google Drive MAWS Bajoe) dipindah menjadi dokumen PKS aset, supaya tampil di
 * menu Documents, lampiran Edit Aset, dan kartu PKS halaman aset.
 */
export const PKS_TAUTAN_MIGRATION = 'pks-tautan-2026-10'

export function applyPksTautan(data: MoamsData) {
  const moved: string[] = []
  for (const asset of data.assets) {
    const created = movePksNoteLinks(asset, data)
    if (created) moved.push(`${asset.code} ${asset.name}: ${created} tautan`)
  }
  return { moved }
}
