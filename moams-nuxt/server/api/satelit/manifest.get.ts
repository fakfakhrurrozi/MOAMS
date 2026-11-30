import { aksesBacaSatelit, wajibManifest } from '../../utils/satelit'

/** API-10: katalog produk satelit dan rentang waktu yang tersedia. */
export default defineEventHandler(async (event) => {
  await aksesBacaSatelit(event)
  const manifest = await wajibManifest(event)
  setHeader(event, 'Cache-Control', 'public, max-age=300')
  return { ...manifest, berkas_base: useRuntimeConfig(event).public.satelitBerkasBase }
})
