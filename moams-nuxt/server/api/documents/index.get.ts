import { getQuery } from 'h3'
import { requireUser } from '../../utils/auth'
import { inferAttachmentScope } from '../../utils/attachments'
import { readData } from '../../utils/store'
import { presentDocument } from '../../utils/presenters'
import { loadDriveState } from '../../utils/drive-sync'

export default defineEventHandler(async (event) => {
  await requireUser(event)
  const query = getQuery(event)
  // Status Google Drive dimuat agar tautan dokumen mengarah ke Drive.
  await loadDriveState()
  const data = await readData()
  let items = data.documents.filter((item) => inferAttachmentScope(item) === 'GENERAL')
  if (query.q) {
    const q = String(query.q).toLowerCase()
    items = items.filter((item) => {
      const asset = data.assets.find((asset) => asset.id === item.assetId)
      return [item.title, item.description, item.category, asset?.code, asset?.name].join(' ').toLowerCase().includes(q)
    })
  }
  // `owner` memisahkan arsip umum dari dokumen milik aset tertentu:
  //   'umum'     -> dokumen yang sengaja tidak dikaitkan ke aset mana pun
  //   <id aset>  -> dokumen milik aset itu
  //   kosong     -> keduanya
  const owner = String(query.owner || '').trim()
  if (owner === 'umum') items = items.filter((item) => !item.assetId)
  else if (owner) items = items.filter((item) => item.assetId === owner)
  if (query.category) items = items.filter((item) => item.category === query.category)
  if (query.year) items = items.filter((item) => item.createdAt.slice(0, 4) === String(query.year))
  return items
    .sort((a, b) => `${b.createdAt}${b.updatedAt || ''}`.localeCompare(`${a.createdAt}${a.updatedAt || ''}`))
    .map((item) => presentDocument(item, data))
})
