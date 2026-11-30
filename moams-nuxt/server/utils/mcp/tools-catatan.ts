// Tool MCP tahap 2: Kalibrasi dan Dokumen.
import { readData } from '../store'
import {
  api, apiMultipart, paginate, resolveAsset, tanggalValid, text, ToolError, ukuranHalaman, wajibAkses, wajibKonfirmasi,
  type ToolContext, type ToolDefinition
} from './bantu'
import { buatTautanUnduh } from './tautan'

// ---------- Kalibrasi ----------

function kalibrasiRingkas(ctx: ToolContext, item: any) {
  return {
    id: item.id,
    no: item.displayId,
    aset: item.assetCode ? `${item.assetCode} — ${item.assetName}` : item.assetId,
    tanggal: item.calibrationDate,
    berlaku_sampai: item.expiryDate,
    status: item.statusLabel || item.status,
    sisa_hari: item.daysLeft,
    hasil: item.resultLabel || item.result,
    jenis: item.calibrationTypeLabel || item.calibrationType,
    vendor: item.vendorLabel || item.vendor,
    no_sertifikat: item.certificateNumber,
    url: `${ctx.base}/calibration/${item.id}`
  }
}

async function kalibrasiById(ctx: ToolContext, ref: unknown) {
  const key = String(ref || '').trim()
  if (!key) throw new ToolError('id kalibrasi wajib diisi (UUID atau CAL-YYYY-XXXXXX).')
  if (/^CAL-/i.test(key)) {
    const list = await api<any[]>(ctx, 'GET', '/api/calibration')
    const found = list.find(item => String(item.displayId).toUpperCase() === key.toUpperCase())
    if (!found) throw new ToolError(`Kalibrasi ${key} tidak ditemukan.`)
    return api<any>(ctx, 'GET', `/api/calibration/${encodeURIComponent(found.id)}`)
  }
  return api<any>(ctx, 'GET', `/api/calibration/${encodeURIComponent(key)}`)
}

/** Payload PUT lengkap dari kalibrasi tersimpan; dipakai untuk ubah sebagian dan menambah lampiran. */
export async function payloadKalibrasiTersimpan(id: string) {
  const data = await readData()
  const log = data.calibration.find(item => item.id === id) as any
  if (!log) throw new ToolError('Kalibrasi tidak ditemukan.')
  return {
    data,
    log,
    payload: {
      assetId: log.assetId,
      calibrationDate: log.calibrationDate,
      vendor: log.vendor,
      certificateNumber: log.certificateNumber,
      expiryDate: log.expiryDate,
      result: log.result,
      calibrationType: log.calibrationType,
      calibrationMethod: log.calibrationMethod,
      calibratedParameters: log.calibratedParameters || [],
      sensorIds: log.sensorIds || [],
      calibratedSensorTypes: log.calibratedSensorTypes || [],
      notes: log.notes || ''
    }
  }
}

function sensorIdsDari(data: any, assetId: string, refs: unknown) {
  if (!Array.isArray(refs)) return undefined
  const asset = data.assets.find((item: any) => item.id === assetId)
  const sensors = asset?.sensors || []
  return refs.map((ref: any) => {
    const key = String(ref || '').trim().toLowerCase()
    const found = sensors.find((s: any) => s.id === ref) || sensors.filter((s: any) => String(s.name || '').toLowerCase() === key)[0]
      || (sensors.filter((s: any) => `${s.name} ${s.sensorType}`.toLowerCase().includes(key)).length === 1
        ? sensors.find((s: any) => `${s.name} ${s.sensorType}`.toLowerCase().includes(key)) : undefined)
    if (!found) throw new ToolError(`Sensor "${ref}" tidak ditemukan pada aset. Sensor aset: ${sensors.map((s: any) => `${s.id} = ${s.name}`).join('; ')}`)
    return found.id
  })
}

const toolKalibrasi: ToolDefinition = {
  name: 'moams_kalibrasi',
  title: 'Kalibrasi',
  description: 'Kalibrasi aloptama. aksi: cari (filter aset, status BERLAKU/SEGERA/KEDALUWARSA, dari/sampai tanggal kalibrasi, q), detail (id UUID atau CAL-YYYY-XXXXXX), simpan (tanpa id = baru; dengan id = ubah, field yang tidak dikirim tetap). Data baru wajib: aset, tanggal, berlaku_sampai, vendor (CALIBRATION_VENDOR), no_sertifikat, hasil (CALIBRATION_RESULT), jenis (CALIBRATION_TYPE), metode (CALIBRATION_METHOD), serta sensor (id/nama sensor aset) atau jenis_sensor (SENSOR_TYPE). parameter (MEASURED_QUANTITY) otomatis dari sensor bila kosong. Sertifikat PDF asli dilampirkan lewat moams_unggah (tujuan KALIBRASI_DOKUMEN). Minta persetujuan pengguna sebelum simpan.',
  inputSchema: {
    type: 'object',
    properties: {
      aksi: { type: 'string', enum: ['cari', 'detail', 'simpan'] },
      id: { type: 'string' },
      aset: { type: 'string' },
      status: { type: 'string', enum: ['BERLAKU', 'SEGERA', 'KEDALUWARSA'] },
      dari: { type: 'string' }, sampai: { type: 'string' }, q: { type: 'string' },
      halaman: { type: 'integer', minimum: 1 }, per_halaman: { type: 'integer', minimum: 1, maximum: 100 },
      tanggal: { type: 'string' }, berlaku_sampai: { type: 'string' },
      vendor: { type: 'string' }, no_sertifikat: { type: 'string' }, hasil: { type: 'string' },
      jenis: { type: 'string' }, metode: { type: 'string' },
      sensor: { type: 'array', items: { type: 'string' } },
      jenis_sensor: { type: 'array', items: { type: 'string' } },
      parameter: { type: 'array', items: { type: 'string' } },
      catatan: { type: 'string' },
      tautan_dokumen: { type: 'array', items: { type: 'string' } }
    },
    required: ['aksi']
  },
  annotations: { readOnlyHint: false, destructiveHint: false },
  akses: 'baca',
  async run(ctx, args) {
    if (args.aksi === 'detail') {
      const item = await kalibrasiById(ctx, args.id)
      return {
        ...kalibrasiRingkas(ctx, item),
        metode: item.calibrationMethodLabel || item.calibrationMethod,
        sensor: (item.calibratedSensors || []).map((s: any) => ({ id: s.id, nama: s.name, sn: s.serialNumber || undefined })),
        jenis_sensor: (item.calibratedSensorTypesDetailed || []).map((s: any) => s.label),
        parameter: (item.calibratedParametersDetailed || []).map((p: any) => `${p.label} (${p.unit})`),
        catatan: item.notes || undefined,
        dokumen: (item.documents || []).map((d: any) => ({ id: d.id, nama: d.title || d.originalFileName, url: d.externalUrl || undefined }))
      }
    }
    if (args.aksi === 'cari') {
      const query = new URLSearchParams()
      if (args.aset) query.set('assetId', (await resolveAsset(ctx, args.aset)).id)
      let list = await api<any[]>(ctx, 'GET', `/api/calibration?${query}`)
      if (args.status) list = list.filter(item => item.status === args.status)
      if (args.dari) list = list.filter(item => item.calibrationDate >= String(args.dari))
      if (args.sampai) list = list.filter(item => item.calibrationDate <= String(args.sampai))
      if (args.q) {
        const q = String(args.q).toLowerCase()
        list = list.filter(item => `${item.certificateNumber} ${item.notes || ''} ${item.assetCode} ${item.assetName} ${item.vendorLabel}`.toLowerCase().includes(q))
      }
      list.sort((a, b) => String(b.calibrationDate).localeCompare(String(a.calibrationDate)))
      const page = paginate(list, args.halaman, ukuranHalaman(args.per_halaman))
      return { total: page.total, halaman: page.halaman, jumlah_halaman: page.jumlah_halaman, kalibrasi: page.items.map(item => kalibrasiRingkas(ctx, item)) }
    }
    if (args.aksi !== 'simpan') throw new ToolError('aksi harus cari, detail, atau simpan.')
    wajibAkses(ctx, 'tulis', 'menyimpan kalibrasi')
    const links = (args.tautan_dokumen || []).map((l: string) => String(l).trim()).filter(Boolean)
    if (links.some((l: string) => !/^https?:\/\//i.test(l))) throw new ToolError('tautan_dokumen harus berupa URL http/https.')

    let dasar: any = {}
    let id: string | undefined
    if (args.id) {
      const existing = await kalibrasiById(ctx, args.id)
      id = existing.id
      dasar = (await payloadKalibrasiTersimpan(existing.id)).payload
    }
    const assetId = args.aset ? (await resolveAsset(ctx, args.aset)).id : dasar.assetId
    if (!assetId) throw new ToolError('aset wajib diisi.')
    const data = await readData()
    const payload = {
      ...dasar,
      assetId,
      calibrationDate: args.tanggal ? tanggalValid(args.tanggal, 'tanggal') : dasar.calibrationDate,
      expiryDate: args.berlaku_sampai ? tanggalValid(args.berlaku_sampai, 'berlaku_sampai') : dasar.expiryDate,
      vendor: args.vendor ?? dasar.vendor,
      certificateNumber: args.no_sertifikat ?? dasar.certificateNumber,
      result: args.hasil ?? dasar.result,
      calibrationType: args.jenis ?? dasar.calibrationType,
      calibrationMethod: args.metode ?? dasar.calibrationMethod,
      sensorIds: sensorIdsDari(data, assetId, args.sensor) ?? (assetId === dasar.assetId ? dasar.sensorIds : []),
      calibratedSensorTypes: args.jenis_sensor ?? dasar.calibratedSensorTypes ?? [],
      calibratedParameters: args.parameter ?? (args.sensor ? [] : dasar.calibratedParameters ?? []),
      notes: args.catatan ?? dasar.notes ?? '',
      documentLinks: links
    }
    if (!id) {
      for (const [field, nama] of [['calibrationDate', 'tanggal'], ['expiryDate', 'berlaku_sampai']] as const) {
        if (!payload[field]) throw new ToolError(`${nama} wajib diisi untuk kalibrasi baru.`)
      }
    }
    const saved = id
      ? await api<any>(ctx, 'PUT', `/api/calibration/${encodeURIComponent(id)}`, payload)
      : await api<any>(ctx, 'POST', '/api/calibration', payload)
    const no = `CAL-${String(saved.calibrationDate).slice(0, 4)}-${String(saved.id).slice(-6).toUpperCase()}`
    return {
      aksi: id ? 'diubah' : 'dibuat', id: saved.id, no, berlaku_sampai: saved.expiryDate,
      url: `${ctx.base}/calibration/${saved.id}`,
      lampiran: 'Sertifikat PDF asli: panggil moams_unggah(aksi="siapkan", tujuan="KALIBRASI_DOKUMEN", id).'
    }
  }
}

// ---------- Dokumen ----------

function dokumenRingkas(ctx: ToolContext, item: any) {
  return {
    id: item.id,
    judul: item.title,
    kategori: item.categoryLabel || item.category,
    aset: item.assetCode ? `${item.assetCode} — ${item.assetName}` : (item.asset ? `${item.asset.code} — ${item.asset.name}` : undefined),
    sumber: item.scope !== 'GENERAL' ? item.scope : undefined,
    berkas: item.fileCount || undefined,
    tautan: item.externalUrl || undefined,
    tanggal: item.createdAt,
    url: `${ctx.base}/documents?dokumen=${item.id}`
  }
}

const toolDokumen: ToolDefinition = {
  name: 'moams_dokumen',
  title: 'Dokumen',
  description: 'Arsip dokumen MOAMS. aksi: cari (q, kategori DOCUMENT_CATEGORY, aset, tahun, sumber GENERAL/MAINTENANCE/CALIBRATION), detail (id; berisi tautan_unduh sementara untuk tiap berkas), simpan_tautan (dokumen baru berupa tautan URL: judul, kategori, url, aset opsional, deskripsi), ubah (id; judul/kategori/aset/deskripsi), hapus (id + konfirmasi = judul dokumen; khusus Superadmin akses PENUH; hanya dokumen umum, bukan lampiran maintenance/kalibrasi). Untuk MENGUNGGAH PDF/foto sebagai dokumen baru pakai moams_unggah (tujuan DOKUMEN). Minta persetujuan pengguna sebelum menulis/menghapus.',
  inputSchema: {
    type: 'object',
    properties: {
      aksi: { type: 'string', enum: ['cari', 'detail', 'simpan_tautan', 'ubah', 'hapus'] },
      id: { type: 'string' },
      q: { type: 'string' }, kategori: { type: 'string' }, aset: { type: 'string' }, tahun: { type: 'string' },
      sumber: { type: 'string', enum: ['GENERAL', 'MAINTENANCE', 'CALIBRATION', 'PORTABLE'] },
      halaman: { type: 'integer', minimum: 1 }, per_halaman: { type: 'integer', minimum: 1, maximum: 100 },
      judul: { type: 'string' }, url: { type: 'string' }, deskripsi: { type: 'string' },
      konfirmasi: { type: 'string' }
    },
    required: ['aksi']
  },
  annotations: { readOnlyHint: false, destructiveHint: true },
  akses: 'baca',
  async run(ctx, args) {
    const semua = async () => {
      const query = new URLSearchParams()
      if (args.q) query.set('q', String(args.q))
      if (args.kategori) query.set('category', String(args.kategori))
      if (args.tahun) query.set('year', String(args.tahun))
      return api<any[]>(ctx, 'GET', `/api/documents?${query}`)
    }
    const satu = async () => {
      const id = String(args.id || '').trim()
      if (!id) throw new ToolError('id dokumen wajib diisi.')
      const list = await api<any[]>(ctx, 'GET', '/api/documents')
      const found = list.find(item => item.id === id)
      if (!found) throw new ToolError(`Dokumen ${id} tidak ditemukan.`)
      return found
    }
    switch (args.aksi) {
      case 'cari': {
        let list = await semua()
        if (args.aset) {
          const asset = await resolveAsset(ctx, args.aset)
          list = list.filter(item => item.assetId === asset.id)
        }
        if (args.sumber) list = list.filter(item => item.scope === args.sumber)
        list.sort((a, b) => String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt)))
        const page = paginate(list, args.halaman, ukuranHalaman(args.per_halaman))
        return { total: page.total, halaman: page.halaman, jumlah_halaman: page.jumlah_halaman, dokumen: page.items.map(item => dokumenRingkas(ctx, item)) }
      }
      case 'detail': {
        const item = await satu()
        const unduh = await buatTautanUnduh(ctx, 'DOKUMEN', item.id)
        return {
          ...dokumenRingkas(ctx, item),
          deskripsi: text(item.description, 2000) || undefined,
          berkas: (item.attachments || []).map((b: any) => ({
            id: b.id, nama: b.originalFileName || b.fileName, ukuran: b.size || b.fileSize || undefined,
            drive: b.driveStatus === 'uploaded' ? b.driveUrl : undefined,
            tautan_unduh: `${unduh}?file=${encodeURIComponent(b.id)}`
          })),
          catatan_tautan: 'tautan_unduh berlaku 60 menit dan bisa dibuka tanpa login.'
        }
      }
      case 'simpan_tautan': {
        wajibAkses(ctx, 'tulis', 'menambah dokumen')
        if (!args.judul || !args.kategori || !args.url) throw new ToolError('judul, kategori (DOCUMENT_CATEGORY), dan url wajib diisi.')
        if (!/^https?:\/\//i.test(String(args.url))) throw new ToolError('url harus http/https.')
        const form = new FormData()
        form.set('title', String(args.judul))
        form.set('category', String(args.kategori))
        form.set('externalUrl', String(args.url))
        form.set('description', String(args.deskripsi || ''))
        form.set('assetId', args.aset ? (await resolveAsset(ctx, args.aset)).id : '')
        const saved = await apiMultipart<any>(ctx, 'POST', '/api/documents', form)
        return { aksi: 'dibuat', ...dokumenRingkas(ctx, saved) }
      }
      case 'ubah': {
        wajibAkses(ctx, 'tulis', 'mengubah dokumen')
        const item = await satu()
        if (item.scope && item.scope !== 'GENERAL') throw new ToolError(`Dokumen ini lampiran ${item.scope}; ubah dari halaman sumbernya.`)
        const form = new FormData()
        form.set('title', String(args.judul ?? item.title))
        form.set('category', String(args.kategori ?? item.category))
        form.set('description', String(args.deskripsi ?? item.description ?? ''))
        form.set('assetId', args.aset !== undefined ? (args.aset ? (await resolveAsset(ctx, args.aset)).id : '') : (item.assetId || ''))
        if (item.externalUrl && !item.fileCount) form.set('externalUrl', String(args.url ?? item.externalUrl))
        else if (args.url) form.set('externalUrl', String(args.url))
        form.set('modeBerkas', 'tambah')
        const saved = await apiMultipart<any>(ctx, 'PUT', `/api/documents/${encodeURIComponent(item.id)}`, form)
        return { aksi: 'diubah', ...dokumenRingkas(ctx, saved) }
      }
      case 'hapus': {
        wajibAkses(ctx, 'hapus', 'menghapus dokumen')
        const item = await satu()
        if (item.scope && item.scope !== 'GENERAL') throw new ToolError(`Dokumen ini lampiran ${item.scope}; hapus dari halaman sumbernya.`)
        wajibKonfirmasi(args.konfirmasi, item.title, 'judul dokumen')
        await api(ctx, 'DELETE', `/api/documents/${encodeURIComponent(item.id)}`)
        return { aksi: 'dihapus', judul: item.title }
      }
      default:
        throw new ToolError('aksi tidak dikenal.')
    }
  }
}

export const toolsCatatan: ToolDefinition[] = [toolKalibrasi, toolDokumen]
