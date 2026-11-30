import { createError } from 'h3'
import { requireSuperadmin } from '../../../utils/auth'
import { panggilLayanan } from '../../../utils/satelit'

/** API-16: rincian satu run, diteruskan dari layanan-satelit. */
export default defineEventHandler(async (event) => {
  await requireSuperadmin(event)
  const runId = String(getRouterParam(event, 'runId') || '')
  if (!/^[\w-]{1,60}$/.test(runId)) throw createError({ statusCode: 400, statusMessage: 'run_id tidak valid' })
  const hasil = await panggilLayanan(event, `/run/${runId}`, { timeout: 5000 })
  if (hasil.status === 0) throw createError({ statusCode: 502, statusMessage: 'Layanan pemrosesan satelit tidak merespons' })
  if (!hasil.ok) throw createError({ statusCode: hasil.status, statusMessage: hasil.galat || 'Run tidak ditemukan' })
  setHeader(event, 'Cache-Control', 'no-store')
  return hasil.data
})
