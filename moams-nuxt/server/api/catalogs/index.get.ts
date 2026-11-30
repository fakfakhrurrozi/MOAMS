import { getQuery } from 'h3'
import { catalogGroupOptions, type CatalogGroup } from '~~/shared/system-catalog'
import { requireUser } from '../../utils/auth'
import { catalogItems } from '../../utils/catalogs'
import { catalogUsage } from '../../utils/catalog-usage'
import { readData } from '../../utils/store'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const query = getQuery(event)
  const includeInactive = user.role === 'SUPERADMIN' && query.includeInactive === '1'
  const data = await readData()
  const groups = Object.fromEntries(
    catalogGroupOptions.map((group) => [
      group.value,
      catalogItems(data.catalogs, group.value as CatalogGroup, includeInactive).map(item => includeInactive
        ? { ...item, usageCount: catalogUsage(data, item).count }
        : item)
    ])
  )
  return { groups, canManage: user.role === 'SUPERADMIN' }
})
