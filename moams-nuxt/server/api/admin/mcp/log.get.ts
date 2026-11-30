// Log aktivitas MCP dengan filter, untuk halaman admin.
import { getQuery } from 'h3'
import { requireSuperadmin } from '../../../utils/auth'
import { cariLogMcp } from '../../../utils/mcp/log'

export default defineEventHandler(async (event) => {
  await requireSuperadmin(event)
  const q = getQuery(event)
  const teks = (key: string) => (typeof q[key] === 'string' ? (q[key] as string).trim() : '')
  return cariLogMcp({
    username: teks('username') || undefined,
    jenis: teks('jenis') || undefined,
    tool: teks('tool') || undefined,
    ok: teks('status') === 'ok' ? true : teks('status') === 'gagal' ? false : undefined,
    dari: /^\d{4}-\d{2}-\d{2}$/.test(teks('dari')) ? teks('dari') : undefined,
    sampai: /^\d{4}-\d{2}-\d{2}$/.test(teks('sampai')) ? teks('sampai') : undefined,
    q: teks('q') || undefined,
    halaman: Number(q.halaman) || 1,
    perHalaman: Number(q.perHalaman) || 50
  })
})
