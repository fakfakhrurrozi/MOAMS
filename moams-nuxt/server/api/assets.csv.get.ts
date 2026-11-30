import { requireUser } from '../utils/auth'
import { readData } from '../utils/store'
import { catalogLabel } from '../utils/catalogs'

export default defineEventHandler(async (event) => {
  await requireUser(event)
  const data = await readData()
  const header = ['Kode Aset', 'Nomor Inventaris', 'WIGOS ID', 'Nama Aset', 'Kategori', 'Vendor', 'Model', 'Serial Number', 'Tahun Pengadaan', 'Status', 'Provinsi', 'Kabupaten/Kota', 'Latitude', 'Longitude']
  const rows = data.assets.map((asset) => [
    asset.code,
    asset.inventoryNumber || '',
    asset.wigosId || '',
    asset.name,
    catalogLabel(data.catalogs, 'ASSET_CATEGORY', asset.category),
    asset.vendor,
    asset.model,
    asset.serialNumber,
    asset.procurementYear || '',
    catalogLabel(data.catalogs, 'ASSET_STATUS', asset.status),
    asset.province,
    asset.regency,
    asset.latitude,
    asset.longitude
  ])
  setHeader(event, 'content-type', 'text/csv; charset=utf-8')
  setHeader(event, 'content-disposition', 'attachment; filename=\"moams-assets.csv\"')
  return [header, ...rows].map((row) => row.map((value) => `\"${String(value).replaceAll('\"', '\"\"')}\"`).join(',')).join('\n')
})
