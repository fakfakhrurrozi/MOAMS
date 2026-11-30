// Tautan bertanda tangan untuk berkas lewat MCP:
//   /mcp-unggah/<token>  unggah PDF/foto ke tujuan yang sudah ditetapkan (dokumen
//                        baru, lampiran maintenance/kalibrasi, foto portable).
//                        Bisa dibuka di browser (pilih berkas) atau dipanggil
//                        langsung: curl -F "berkas=@laporan.pdf" <url>
//   /mcp-berkas/<token>  unduh berkas dokumen / DOCX Laporan Kecelakaan Kapal
//                        tanpa perlu login di browser.
// Tautan berlaku 60 menit dan otomatis batal bila akses MCP user dicabut.
import type { ToolContext } from './bantu'
import { allowedMcpUser, tingkatCukup, versiCocok } from './oauth'
import { encodeToken, randomId, type BerkasPayload, type TujuanUnggah, type UnggahPayload } from './tokens'

export const MENIT_TAUTAN = 60
export const MAKS_BERKAS_PER_TAUTAN = 10

async function versiSekarang(ctx: ToolContext) {
  const pengguna = await allowedMcpUser(ctx.user.username)
  return pengguna?.versi || '1.0'
}

export async function buatTautanUnggah(ctx: ToolContext, tujuan: TujuanUnggah, maks = MAKS_BERKAS_PER_TAUTAN) {
  const j = randomId()
  const exp = Date.now() + MENIT_TAUTAN * 60_000
  const token = encodeToken({ t: 'unggah', u: ctx.user.username, v: await versiSekarang(ctx), n: ctx.klien, tujuan, maks, exp, j } satisfies UnggahPayload)
  return { url: `${ctx.base}/mcp-unggah/${token}`, id_unggah: j, berlaku_sampai: new Date(exp).toISOString() }
}

export async function buatTautanUnduh(ctx: ToolContext, jenis: BerkasPayload['jenis'], id: string) {
  const exp = Date.now() + MENIT_TAUTAN * 60_000
  const token = encodeToken({ t: 'berkas', u: ctx.user.username, v: await versiSekarang(ctx), n: ctx.klien, jenis, id, exp, j: randomId() } satisfies BerkasPayload)
  return `${ctx.base}/mcp-berkas/${token}`
}

/** User pemilik tautan masih boleh memakai MCP (aktif, versi token sama, tingkat cukup). */
export async function penggunaTautan(payload: { u: string; v: string }, butuhTulis: boolean) {
  const pengguna = await allowedMcpUser(payload.u)
  if (!pengguna || !versiCocok(payload.v, pengguna.versi)) return null
  if (butuhTulis && !tingkatCukup(pengguna.tingkat, 'TULIS')) return null
  return pengguna
}
