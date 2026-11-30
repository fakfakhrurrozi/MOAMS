import type { MaintenanceTemplate } from '~~/shared/maintenance-templates'
import type { MoamsData } from './types'
import { assertCatalogValue } from './catalogs'

export interface MaintenanceTemplatePayload {
  category?: string
  maintenanceType?: string
  scope?: 'GENERAL' | 'SENSOR'
  section?: string
  activityLabel?: string
  measuredQuantity?: string
  sensorType?: string
  active?: boolean
  sortOrder?: number | string
}

export function validateMaintenanceTemplatePayload(data: MoamsData, body: MaintenanceTemplatePayload, currentId?: string) {
  const category = (body.category || '').trim()
  const maintenanceType = (body.maintenanceType || '').trim()
  const scope: MaintenanceTemplate['scope'] = body.scope === 'SENSOR' ? 'SENSOR' : 'GENERAL'
  const section = (body.section || '').trim()
  const activityLabel = (body.activityLabel || '').trim()
  const measuredQuantity = (body.measuredQuantity || '').trim()
  const sensorType = (body.sensorType || '').trim()
  const active = body.active !== false
  const sortOrder = Number(body.sortOrder || 0)

  assertCatalogValue(data.catalogs, 'ASSET_CATEGORY', category, 'Kategori alat')
  assertCatalogValue(data.catalogs, 'MAINTENANCE_TYPE', maintenanceType, 'Jenis maintenance')
  if (!section) throw createError({ statusCode: 400, statusMessage: 'Bagian checklist wajib diisi' })
  if (!activityLabel) throw createError({ statusCode: 400, statusMessage: 'Nama aktivitas wajib diisi' })
  if (scope === 'SENSOR') {
    if (!measuredQuantity && !sensorType) {
      throw createError({ statusCode: 400, statusMessage: 'Template sensor harus memiliki besaran terukur atau jenis sensor' })
    }
    if (measuredQuantity) assertCatalogValue(data.catalogs, 'MEASURED_QUANTITY', measuredQuantity, 'Besaran terukur')
    if (sensorType) assertCatalogValue(data.catalogs, 'SENSOR_TYPE', sensorType, 'Jenis sensor')
  }

  const duplicate = data.maintenanceTemplates.some((item) =>
    item.id !== currentId &&
    item.category === category &&
    item.maintenanceType === maintenanceType &&
    item.scope === scope &&
    (item.measuredQuantity || '') === measuredQuantity &&
    (item.sensorType || '') === sensorType &&
    item.section.toLowerCase() === section.toLowerCase() &&
    item.activityLabel.toLowerCase() === activityLabel.toLowerCase()
  )

  if (duplicate) {
    throw createError({ statusCode: 409, statusMessage: 'Template maintenance yang sama sudah ada' })
  }

  return {
    category,
    maintenanceType,
    scope,
    section,
    activityLabel,
    measuredQuantity,
    sensorType,
    active,
    sortOrder: Number.isFinite(sortOrder) && sortOrder > 0 ? sortOrder : undefined
  }
}

export function maintenanceTemplateUsageCount(data: MoamsData, templateId: string) {
  const generalNeedle = `GEN__${templateId}`
  const sensorNeedle = `__${templateId}`
  return data.maintenance.reduce((sum, log) => sum + log.checklist.filter((item) => item === generalNeedle || item.endsWith(sensorNeedle)).length, 0)
}

export function presentMaintenanceTemplate(template: MaintenanceTemplate, data: MoamsData) {
  return {
    ...template,
    categoryLabel: data.catalogs.find((item) => item.group === 'ASSET_CATEGORY' && item.value === template.category)?.label || template.category,
    maintenanceTypeLabel: data.catalogs.find((item) => item.group === 'MAINTENANCE_TYPE' && item.value === template.maintenanceType)?.label || template.maintenanceType,
    measuredQuantityLabel: data.catalogs.find((item) => item.group === 'MEASURED_QUANTITY' && item.value === template.measuredQuantity)?.label || template.measuredQuantity || '',
    sensorTypeLabel: data.catalogs.find((item) => item.group === 'SENSOR_TYPE' && item.value === template.sensorType)?.label || template.sensorType || '',
    usageCount: maintenanceTemplateUsageCount(data, template.id)
  }
}

export function sortTemplates(items: MaintenanceTemplate[]) {
  return [...items].sort((a, b) =>
    a.category.localeCompare(b.category, 'id') ||
    a.maintenanceType.localeCompare(b.maintenanceType, 'id') ||
    a.scope.localeCompare(b.scope, 'id') ||
    a.sortOrder - b.sortOrder ||
    a.section.localeCompare(b.section, 'id') ||
    a.activityLabel.localeCompare(b.activityLabel, 'id')
  )
}
