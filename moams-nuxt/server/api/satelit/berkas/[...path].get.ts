import { createError, sendStream } from 'h3'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import path from 'node:path'
import { aksesBacaSatelit, resolusiBerkas } from '../../../utils/satelit'

/**
 * API-13: berkas produk (PNG, overlay, grid, JSON, NetCDF). Di produksi Nginx
 * melayani /satelit-berkas/ langsung; endpoint ini untuk pengembangan dan cadangan.
 */
export default defineEventHandler(async (event) => {
  await aksesBacaSatelit(event)
  const { lengkap, tipe, ext } = resolusiBerkas(event, getRouterParam(event, 'path') || '')
  let info
  try {
    info = await stat(lengkap)
  } catch {
    throw createError({ statusCode: 404, statusMessage: 'Berkas tidak ditemukan' })
  }
  if (!info.isFile()) throw createError({ statusCode: 404, statusMessage: 'Berkas tidak ditemukan' })
  setHeader(event, 'Content-Type', tipe)
  setHeader(event, 'Content-Length', info.size)
  if (ext === '.gz') {
    // DF-14 (revisi): berkas precompressed dikirim dengan Content-Encoding: gzip agar
    // browser mendekompresi sendiri. Gzip mentah tanpa header ini diblokir sebagian
    // penyaring lalu lintas browser (teruji: respons 204 kosong).
    setHeader(event, 'Content-Encoding', 'gzip')
    setHeader(event, 'Vary', 'Accept-Encoding')
  }
  setHeader(event, 'X-Content-Type-Options', 'nosniff')
  // URL berkas yang bisa berubah selalu diberi ?v=<diperbarui> (DF-04).
  const berversi = Boolean(getQuery(event).v)
  setHeader(event, 'Cache-Control', berversi ? 'public, max-age=31536000, immutable' : 'public, max-age=600')
  if (ext === '.nc') setHeader(event, 'Content-Disposition', `attachment; filename="${path.basename(lengkap)}"`)
  return sendStream(event, createReadStream(lengkap))
})
