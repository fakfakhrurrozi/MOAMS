import { assertMcpEnabled, setMcpCors } from '../../../utils/mcp/config'
import { protectedResourceMetadata } from '../../../utils/mcp/oauth'

export default defineEventHandler(async (event) => {
  await assertMcpEnabled()
  setMcpCors(event)
  if (event.method === 'OPTIONS') return ''
  return protectedResourceMetadata(event)
})
