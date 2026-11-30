import type { CatalogGroup } from '~~/shared/system-catalog'

export interface SystemCatalogItem {
  id: string
  group: CatalogGroup
  value: string
  label: string
  active: boolean
  parentValue?: string
  metadata?: Record<string, string>
}

/**
 * Opsi useFetch master data bersama: dimuat sekali per sesi lalu dipakai ulang di semua
 * halaman (±140 KB). Penyegaran (refresh(), refreshNuxtData setelah admin mengubah
 * master data) tetap mengambil ulang dari server; cache hanya untuk pemuatan awal.
 */
export const OPSI_KATALOG = {
  key: 'system-catalogs',
  getCachedData: (key: string, nuxtApp: any, ctx?: { cause?: string }) =>
    ctx?.cause && ctx.cause !== 'initial' ? undefined : (nuxtApp.payload.data[key] ?? nuxtApp.static.data[key])
}

export function useSystemCatalogs() {
  const { data, refresh } = useFetch<{ groups: Record<CatalogGroup, SystemCatalogItem[]> }>('/api/catalogs', OPSI_KATALOG)
  const options = (group: CatalogGroup, parentValue?: string) =>
    (data.value?.groups?.[group] || []).filter(item => parentValue === undefined || item.parentValue === parentValue)
  const label = (group: CatalogGroup, value?: string, parentValue?: string) =>
    options(group, parentValue).find(item => item.value === value)?.label || value || '-'
  return { catalogData: data, catalogOptions: options, catalogLabel: label, refreshCatalogs: refresh }
}
