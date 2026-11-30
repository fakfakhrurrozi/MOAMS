import { readBody } from 'h3'
import { catalogGroupDefinition, catalogGroupOptions, type CatalogGroup } from '~~/shared/system-catalog'
import { requireSuperadmin } from '../../utils/auth'
import { assertRegencyNaming } from '../../utils/catalog-naming'
import { catalogComparisonKey, readData, writeData } from '../../utils/store'
import type { CatalogItem } from '../../utils/types'

function catalogValue(label: string) {
  return label
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
}

export default defineEventHandler(async (event) => {
  await requireSuperadmin(event)
  const body = await readBody<{ group?: CatalogGroup; label?: string; parentValue?: string; metadata?: Record<string, string> }>(event)
  const group = body.group
  const label = body.label?.trim()
  if (!group || !catalogGroupOptions.some((item) => item.value === group)) {
    throw createError({ statusCode: 400, statusMessage: 'Kelompok master data tidak valid' })
  }
  if (!label || label.length < 2 || label.length > 200) {
    throw createError({ statusCode: 400, statusMessage: 'Nama kategori harus terdiri dari 2-200 karakter' })
  }
  assertRegencyNaming(group, label)

  const data = await readData()
  const definition = catalogGroupDefinition(group) as any
  const parentValue = body.parentValue?.trim() || undefined
  if (definition.parentGroup && (!parentValue || !data.catalogs.some(item => !item.deleted && item.group === definition.parentGroup && item.value === parentValue && item.active))) {
    throw createError({ statusCode: 400, statusMessage: 'Data induk wajib dipilih dan harus aktif' })
  }
  const value = catalogValue(label)
  // Pembandingan mengabaikan tanda baca dan spasi supaya nilai kembar seperti
  // "D.I. Yogyakarta" versus "DI Yogyakarta" tidak lolos. Duplikat semacam itu
  // memecah hasil filter karena aset tersebar pada dua nilai berbeda.
  const labelKey = catalogComparisonKey(label)
  const existing = data.catalogs.find((item) => !item.deleted && item.group === group && item.parentValue === parentValue
    && (item.value === value
      || catalogComparisonKey(item.value) === catalogComparisonKey(value)
      || catalogComparisonKey(item.label) === labelKey))
  if (existing) {
    throw createError({
      statusCode: 409,
      statusMessage: `Kategori tersebut sudah tersedia sebagai "${existing.label}"`
    })
  }

  const item: CatalogItem = {
    id: crypto.randomUUID(),
    group,
    value,
    label,
    parentValue,
    metadata: Object.fromEntries((definition.metadataFields || []).map((field: any) => [field.key, body.metadata?.[field.key]?.trim() || ''])),
    active: true,
    createdAt: new Date().toISOString()
  }
  data.catalogs.push(item)
  await writeData(data)
  return item
})
