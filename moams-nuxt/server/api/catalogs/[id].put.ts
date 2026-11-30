import { readBody } from 'h3'
import { catalogGroupDefinition } from '~~/shared/system-catalog'
import { requireSuperadmin } from '../../utils/auth'
import { assertRegencyNaming } from '../../utils/catalog-naming'
import { catalogComparisonKey, readData, writeData } from '../../utils/store'

export default defineEventHandler(async (event) => {
  await requireSuperadmin(event)
  const id = getRouterParam(event, 'id') || ''
  const body = await readBody<{ label?: string; active?: boolean; parentValue?: string; metadata?: Record<string, string> }>(event)
  const data = await readData()
  const index = data.catalogs.findIndex((item) => item.id === id)
  if (index === -1) throw createError({ statusCode: 404, statusMessage: 'Master data tidak ditemukan' })

  const label = body.label?.trim()
  if (label && (label.length < 2 || label.length > 200)) {
    throw createError({ statusCode: 400, statusMessage: 'Nama kategori harus terdiri dari 2-200 karakter' })
  }
  const current = data.catalogs[index]!
  if (current.deleted) throw createError({ statusCode: 404, statusMessage: 'Master data tidak ditemukan' })
  if (label) assertRegencyNaming(current.group, label)
  const definition = catalogGroupDefinition(current.group) as any
  const parentValue = body.parentValue?.trim() || current.parentValue
  if (definition.parentGroup && (!parentValue || !data.catalogs.some(item => !item.deleted && item.group === definition.parentGroup && item.value === parentValue && item.active))) {
    throw createError({ statusCode: 400, statusMessage: 'Data induk wajib dipilih dan harus aktif' })
  }
  // Pembandingan mengabaikan tanda baca dan spasi agar penggantian nama tidak
  // menghasilkan nilai kembar yang memecah hasil filter.
  const clash = label && data.catalogs.find(item => item.id !== current.id && !item.deleted
    && item.group === current.group && item.parentValue === parentValue
    && catalogComparisonKey(item.label) === catalogComparisonKey(label))
  if (clash) {
    throw createError({
      statusCode: 409,
      statusMessage: `Nama tersebut sudah tersedia dalam kelompok yang sama sebagai "${clash.label}"`
    })
  }
  data.catalogs[index] = {
    ...current,
    label: label || current.label,
    parentValue,
    metadata: body.metadata ? Object.fromEntries((definition.metadataFields || []).map((field: any) => [field.key, body.metadata?.[field.key]?.trim() || ''])) : current.metadata,
    active: typeof body.active === 'boolean' ? body.active : current.active
  }
  await writeData(data)
  return data.catalogs[index]
})
