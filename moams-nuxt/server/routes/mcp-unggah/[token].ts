// Unggah berkas lewat tautan sekali pakai dari tool moams_unggah.
//   GET  → halaman sederhana: tujuan unggah + pilih berkas (HP/desktop, tanpa login)
//   POST → multipart (field bebas, mis. curl -F "berkas=@laporan.pdf"); berkas
//          diteruskan ke API MOAMS yang sama dengan halaman web, atas nama
//          pemilik tautan. Balasan JSON, atau HTML bila dikirim dari halaman ini.
import { getHeader, getRouterParam, readMultipartFormData, setResponseHeaders, setResponseStatus } from 'h3'
import type { H3Event } from 'h3'
import { sessionCookieHeader } from '../../utils/auth'
import { apiMultipart, ToolError } from '../../utils/mcp/bantu'
import { assertMcpEnabled, clientIp, publicBaseUrl } from '../../utils/mcp/config'
import { cariLogMcp, catatLogMcp } from '../../utils/mcp/log'
import { penggunaTautan } from '../../utils/mcp/tautan'
import { decodeToken, type UnggahPayload } from '../../utils/mcp/tokens'
import { payloadMaintenanceTersimpan } from '../../utils/mcp/tools'
import { payloadKalibrasiTersimpan } from '../../utils/mcp/tools-catatan'

const escape = (value: string) => value.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]!))

function halaman(event: H3Event, isi: string, status = 200) {
  setResponseStatus(event, status)
  setResponseHeaders(event, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'"
  })
  return `<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Unggah ke MOAMS</title><style>
body{font-family:system-ui,Segoe UI,Arial,sans-serif;background:#eef3f8;margin:0;display:flex;min-height:100vh;align-items:center;justify-content:center;color:#0f172a}
.card{background:#fff;border-radius:12px;box-shadow:0 4px 24px rgba(15,23,42,.12);padding:24px;max-width:440px;width:calc(100% - 32px)}
h1{font-size:20px;margin:0 0 8px}p,li{font-size:14px;line-height:1.5;color:#334155}
.tujuan{background:#f1f5f9;border-radius:8px;padding:10px 12px;font-size:14px;font-weight:600}
input[type=file]{display:block;width:100%;box-sizing:border-box;margin:16px 0;padding:14px;border:2px dashed #94a3b8;border-radius:10px;font-size:15px;background:#f8fafc}
button{width:100%;padding:12px;border:0;border-radius:8px;background:#0b5394;color:#fff;font-size:16px;font-weight:600;cursor:pointer}
.ok{background:#dcfce7;color:#166534;padding:10px;border-radius:8px;font-size:14px}.err{background:#fee2e2;color:#991b1b;padding:10px;border-radius:8px;font-size:14px}
.muted{font-size:12px;color:#64748b}a{color:#0b5394}
</style></head><body><div class="card">${isi}</div></body></html>`
}

function inginHtml(event: H3Event) {
  return (getHeader(event, 'accept') || '').includes('text/html')
}

async function jumlahTerunggah(username: string, j: string) {
  const log = await cariLogMcp({ jenis: 'UNGGAH', username, q: j, ok: true, perHalaman: 200 })
  return log.items.length
}

function urlTujuan(base: string, payload: UnggahPayload, hasil: any) {
  const t = payload.tujuan
  if (t.jenis === 'DOKUMEN') return `${base}/documents`
  if (t.jenis === 'KALIBRASI_DOKUMEN') return `${base}/calibration/${t.id}`
  if (t.jenis === 'PORTABLE_FOTO') return `${base}/portable/${t.id}`
  return `${base}/maintenance/${t.id || hasil?.id}`
}

export default defineEventHandler(async (event) => {
  await assertMcpEnabled()
  const token = getRouterParam(event, 'token')
  const payload = decodeToken<UnggahPayload>(token, 'unggah')
  const html = event.method === 'GET' || inginHtml(event)
  const gagal = (pesan: string, status: number) => {
    if (html) return halaman(event, `<h1>Tidak dapat mengunggah</h1><p class="err">${escape(pesan)}</p><p class="muted">Minta tautan unggah baru lewat Claude/ChatGPT.</p>`, status)
    setResponseStatus(event, status)
    return { ok: false, pesan }
  }
  if (!payload) return gagal('Tautan unggah tidak valid atau sudah kedaluwarsa (berlaku 60 menit).', 410)
  const pengguna = await penggunaTautan(payload, true)
  if (!pengguna) return gagal('Akses MCP pemilik tautan sudah dicabut atau tidak punya akses tulis.', 403)
  const sudah = await jumlahTerunggah(payload.u, payload.j)
  const sisa = Math.max(0, payload.maks - sudah)
  const base = publicBaseUrl(event)

  if (event.method === 'GET') {
    const accept = payload.tujuan.jenis.endsWith('FOTO') ? 'image/*' : '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.jpg,.jpeg,.png,.webp,.heic,.zip,.txt,.csv'
    return halaman(event, `<h1>Unggah ke MOAMS</h1>
<div class="tujuan">${escape(payload.tujuan.label)}</div>
${sisa ? `<form method="post" enctype="multipart/form-data">
<input type="file" name="berkas" multiple accept="${accept}" required>
<button type="submit">Unggah</button></form>
<p class="muted">Sisa kuota: ${sisa} berkas · maks 20 MB per kiriman · berlaku sampai ${new Date(payload.exp).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })} WIB. Diunggah atas nama ${escape(pengguna.user.name || pengguna.user.username)}.</p>`
    : '<p class="err">Kuota berkas untuk tautan ini sudah habis.</p>'}`)
  }
  if (event.method !== 'POST') return gagal('Metode tidak didukung.', 405)

  const parts = ((await readMultipartFormData(event).catch(() => null)) || []).filter(part => part.filename && part.data?.length)
  if (!parts.length) return gagal('Tidak ada berkas yang dikirim.', 400)
  if (parts.length > sisa) return gagal(`Melebihi kuota tautan: sisa ${sisa} berkas.`, 400)

  const ctx = { cookie: sessionCookieHeader(event, pengguna.user.username) }
  const form = new FormData()
  const lampir = (field: string) => {
    for (const part of parts) form.append(field, new Blob([new Uint8Array(part.data)], { type: part.type || 'application/octet-stream' }), part.filename!)
  }
  const nama = parts.map(part => part.filename).join(', ')
  const dasarLog = { jenis: 'UNGGAH' as const, username: pengguna.user.username, klien: payload.n || '', tool: payload.tujuan.jenis, ip: clientIp(event) }
  try {
    const t = payload.tujuan
    let hasil: any
    if (t.jenis === 'DOKUMEN') {
      form.set('title', t.judul || parts[0]!.filename!.replace(/\.[^.]+$/, ''))
      form.set('category', t.kategori || 'OTHER')
      form.set('assetId', t.aset || '')
      form.set('description', t.deskripsi || '')
      lampir('files')
      hasil = await apiMultipart(ctx, 'POST', '/api/documents', form)
    } else if (t.jenis === 'MAINTENANCE_DOKUMEN' || t.jenis === 'MAINTENANCE_FOTO') {
      const { payload: isi } = await payloadMaintenanceTersimpan(t.id!)
      form.set('payload', JSON.stringify(isi))
      lampir(t.jenis === 'MAINTENANCE_FOTO' ? 'photos' : 'documents')
      hasil = await apiMultipart(ctx, 'PUT', `/api/maintenance/${encodeURIComponent(t.id!)}`, form)
    } else if (t.jenis === 'KALIBRASI_DOKUMEN') {
      const { payload: isi } = await payloadKalibrasiTersimpan(t.id!)
      form.set('payload', JSON.stringify(isi))
      lampir('documents')
      hasil = await apiMultipart(ctx, 'PUT', `/api/calibration/${encodeURIComponent(t.id!)}`, form)
    } else {
      lampir('photos')
      hasil = await apiMultipart(ctx, 'POST', `/api/portable/${encodeURIComponent(t.id!)}/foto`, form)
    }
    // Satu baris log per berkas: dipakai menghitung kuota dan untuk moams_unggah(aksi="status").
    for (const part of parts) {
      await catatLogMcp({ ...dasarLog, argumen: payload.j, pesan: `${part.filename} (${Math.round(part.data.length / 1024)} KB) → ${t.label}` })
    }
    const url = urlTujuan(base, payload, hasil)
    if (html) {
      return halaman(event, `<h1>Berhasil diunggah</h1><p class="ok">${parts.length} berkas masuk ke: ${escape(t.label)}</p>
<ul>${parts.map(part => `<li>${escape(part.filename!)}</li>`).join('')}</ul>
<p><a href="${escape(url)}">Buka di MOAMS</a></p><p class="muted">Halaman ini boleh ditutup. Kembali ke chat untuk melanjutkan.</p>`)
    }
    return { ok: true, berkas: parts.map(part => part.filename), tujuan: t.label, url, sisa_kuota: sisa - parts.length }
  } catch (error: any) {
    const pesan = error instanceof ToolError ? error.message : (error?.message || 'Gagal menyimpan berkas')
    await catatLogMcp({ ...dasarLog, ok: false, argumen: payload.j, pesan: `${nama}: ${pesan}` })
    if (!(error instanceof ToolError)) console.error(error)
    return gagal(pesan, 400)
  }
})
