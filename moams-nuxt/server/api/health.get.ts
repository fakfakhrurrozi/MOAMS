import { readData } from '../utils/store'

export default defineEventHandler(async (event) => {
  const storage = process.env.DATABASE_URL || process.env.NUXT_DATABASE_URL ? 'postgresql' : 'json'
  try {
    const data = await readData()
    return {
      status: 'ok',
      storage,
      assets: data.assets.length,
      monitoringSyncedAt: data.monitoring?.syncedAt || null,
      timestamp: new Date().toISOString()
    }
  } catch (error: any) {
    // 503 dengan penyebab yang jelas, supaya pemantauan dan admin langsung tahu penyimpanannya bermasalah.
    setResponseStatus(event, 503)
    return { status: 'error', storage, error: String(error?.code || error?.message || error).slice(0, 200), timestamp: new Date().toISOString() }
  }
})
