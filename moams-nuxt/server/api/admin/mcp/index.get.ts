// Admin → MCP Connector: status infrastruktur, pengaturan akses, koneksi aktif.
import { requireSuperadmin } from '../../../utils/auth'
import { CHATGPT_REDIRECT, CLAUDE_REDIRECTS, mcpInfrastrukturAktif, mcpTokenSecret, publicBaseUrl } from '../../../utils/mcp/config'
import { ringkasanKoneksiMcp } from '../../../utils/mcp/log'
import { tingkatEfektif } from '../../../utils/mcp/oauth'
import { bacaPengaturanMcp, BATAS_MASSAL_MAKS } from '../../../utils/mcp/pengaturan'
import { daftarToolAdmin } from '../../../utils/mcp/registry'
import { readData } from '../../../utils/store'

export default defineEventHandler(async (event) => {
  await requireSuperadmin(event)
  const [pengaturan, data, koneksi] = await Promise.all([bacaPengaturanMcp(), readData(), ringkasanKoneksiMcp().catch(() => [])])
  const base = publicBaseUrl(event)
  const users = data.users.map(user => ({ username: user.username, name: user.name, role: user.role, active: user.active }))
  return {
    infrastruktur: {
      saklarEnv: process.env.NUXT_MCP_AKTIF === 'true',
      secretAda: Boolean(process.env.NUXT_MCP_TOKEN_SECRET && process.env.NUXT_MCP_TOKEN_SECRET.length >= 32) || (process.env.NODE_ENV !== 'production' && Boolean(mcpTokenSecret())),
      siap: mcpInfrastrukturAktif(),
      urlConnector: `${base}/mcp`,
      urlPublikDiatur: Boolean(process.env.NUXT_MCP_PUBLIC_URL)
    },
    pengaturan: {
      ...pengaturan,
      pengguna: pengaturan.pengguna.map(akses => {
        const user = users.find(item => item.username === akses.username)
        return { ...akses, nama: user?.name || '', role: user?.role || '', userAktif: Boolean(user?.active), tingkatEfektif: user ? tingkatEfektif(akses.tingkat, user.role) : 'BACA' }
      })
    },
    batasMassalMaks: BATAS_MASSAL_MAKS,
    users,
    koneksi,
    redirect: { claude: CLAUDE_REDIRECTS, chatgpt: [CHATGPT_REDIRECT, 'https://chatgpt.com/connector/oauth/{callback_id}'] },
    tools: daftarToolAdmin()
  }
})
