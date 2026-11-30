import { normalizeAttachmentLink } from '~~/shared/attachment-links'
import type { Asset, AssetDocument, MoamsData } from './types'

const URL_PATTERN = /https?:\/\/[^\s<>"']+[^\s<>"'.,;:)\]]/gi

/**
 * Tautan (Google Drive, Docs, dan lain-lain) yang diketik di Catatan PKS
 * dipindah menjadi dokumen PKS milik aset, sehingga muncul di menu Documents,
 * di lampiran Edit Aset, dan di kartu PKS halaman aset. Tautan yang sudah ada
 * sebagai dokumen PKS aset tidak digandakan. Sisa teks catatan dipertahankan.
 */
export function movePksNoteLinks(asset: Asset, data: MoamsData) {
  const notes = asset.pksNotes || ''
  const urls = [...new Set(notes.match(URL_PATTERN) || [])]
  if (!urls.length) return 0

  let created = 0
  let rest = notes
  for (const url of urls) {
    let link: ReturnType<typeof normalizeAttachmentLink>
    try {
      link = normalizeAttachmentLink(url, `PKS ${asset.name}`)
    } catch {
      continue
    }
    const exists = data.documents.some(item => item.assetId === asset.id && item.category === 'PKS'
      && (item.externalUrl === link.url || item.externalUrl === url))
    if (!exists) {
      const now = new Date().toISOString()
      data.documents.push({
        id: crypto.randomUUID(),
        assetId: asset.id,
        scope: 'GENERAL',
        relatedId: '',
        kind: 'DOCUMENT',
        category: 'PKS',
        title: asset.pksNumber ? `PKS ${asset.pksNumber}`.slice(0, 200) : `PKS ${asset.name}`,
        fileUrl: link.url,
        description: 'Tautan dipindah dari Catatan PKS.',
        externalUrl: link.url,
        linkProvider: link.provider,
        attachments: [],
        createdAt: now.slice(0, 10),
        updatedAt: now
      } as AssetDocument)
      created += 1
    }
    rest = rest.split(url).join(' ')
  }
  asset.pksNotes = rest.replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim()
  return created
}
