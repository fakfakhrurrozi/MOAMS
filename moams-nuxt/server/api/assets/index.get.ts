import { getQuery } from 'h3'
import { requireUser } from '../../utils/auth'
import { readData } from '../../utils/store'
import { presentAsset, presentAssetSensorOption, presentAssetSummary } from '../../utils/presenters'

export default defineEventHandler(async (event) => {
  await requireUser(event)
  const query = getQuery(event)
  const data = await readData()
  let assets = data.assets

  if (query.q) {
    // Tanda baca diabaikan, sehingga "MMS1-VAWS#17" tetap menemukan MMS1_VAWS_17.
    const rata = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, '')
    const q = String(query.q).toLowerCase()
    const qRata = rata(q)
    assets = assets.filter((asset) => {
      const teks = [asset.code, asset.inventoryNumber, asset.wigosId, asset.name, asset.vendor, asset.model, asset.serialNumber, asset.province, asset.regency].join(' ')
      return teks.toLowerCase().includes(q) || (qRata.length > 0 && rata(teks).includes(qRata))
    })
  }
  // portable=0: hanya aloptama tetap (Asset Registry); portable=1: hanya aloptama portable.
  if (query.portable === '0') assets = assets.filter((asset) => !asset.portable)
  if (query.portable === '1') assets = assets.filter((asset) => asset.portable)
  if (query.category) assets = assets.filter((asset) => asset.category === query.category)
  if (query.province) assets = assets.filter((asset) => asset.province === query.province)
  if (query.status) assets = assets.filter((asset) => asset.status === query.status)
  if (query.vendor) assets = assets.filter((asset) => asset.vendor === query.vendor)
  if (query.year) assets = assets.filter((asset) => String(asset.procurementYear) === String(query.year))

  const presenter = query.detail === 'full'
    ? presentAsset
    : query.detail === 'sensors'
      ? presentAssetSensorOption
      : presentAssetSummary
  return assets.map((asset) => presenter(asset, data))
})
