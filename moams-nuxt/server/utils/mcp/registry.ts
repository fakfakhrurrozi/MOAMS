// Daftar seluruh tool MCP MOAMS.
import { bolehAkses, type ToolContext, type ToolDefinition } from './bantu'
import { toolsInti } from './tools'
import { toolsCakupan } from './tools-cakupan'
import { toolsCatatan } from './tools-catatan'
import { toolsData } from './tools-data'
import { toolsGudang } from './tools-gudang'
import { toolsPantau } from './tools-pantau'

export const tools: ToolDefinition[] = [...toolsInti, ...toolsCatatan, ...toolsGudang, ...toolsPantau, ...toolsCakupan, ...toolsData]

export const toolByName = new Map(tools.map(tool => [tool.name, tool]))

/** Tool yang ditampilkan ke klien: hanya yang boleh dipakai user ini (hemat token, tidak membingungkan model). */
export function toolsUntuk(ctx: Pick<ToolContext, 'tingkat'>) {
  return tools.filter(tool => bolehAkses(ctx, tool.akses))
}

/** Ringkasan untuk halaman admin. */
export function daftarToolAdmin() {
  return tools.map(tool => ({ name: tool.name, title: tool.title, akses: tool.akses }))
}
