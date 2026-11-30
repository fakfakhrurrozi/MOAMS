// Tool MCP tahap 2: Suku Cadang dan Aloptama Portable.
import { readData } from '../store'
import {
  api, paginate, resolveAsset, tanggalValid, text, ToolError, ukuranHalaman, wajibAkses, wajibKonfirmasi,
  type ToolContext, type ToolDefinition
} from './bantu'
import { resolveGudang, resolveSparePart } from './tools'

// ---------- Suku cadang ----------

function barangRingkas(item: any) {
  return {
    id: item.id,
    kode: item.code,
    nama: item.name,
    kategori: item.categoryLabel || item.category,
    jenis_sensor: item.sensorTypeLabel || undefined,
    pabrikan: item.manufacturer || undefined,
    model: item.model || undefined,
    part_number: item.partNumber || undefined,
    satuan: item.unitLabel || item.unit,
    stok_total: item.totalStock,
    stok_minimum: item.minStock,
    menipis: item.lowStock || undefined,
    stok_per_gudang: (item.stock || []).map((s: any) => ({ gudang: s.warehouseLabel, kode_gudang: s.warehouse, jumlah: s.quantity })),
    terpakai_30_hari: item.usedLast30Days || undefined,
    arsip: item.active === false ? true : undefined
  }
}

const toolSukuCadang: ToolDefinition = {
  name: 'moams_suku_cadang',
  title: 'Suku cadang',
  description: 'Stok suku cadang per gudang. aksi: stok (daftar barang + stok; filter q, kategori, gudang, menipis=true, arsip=true), riwayat (buku besar transaksi; filter suku_cadang, gudang, jenis IN/OUT/TRANSFER/ADJUSTMENT/MAINTENANCE, aset, dari, sampai), simpan_barang (tanpa suku_cadang = barang baru; dengan = ubah. data: name, category SPARE_PART_CATEGORY, unit SPARE_PART_UNIT, sensorType, manufacturer, model, partNumber, minStock, notes), transaksi (suku_cadang + jenis IN/OUT/TRANSFER/ADJUSTMENT, gudang, gudang_tujuan untuk TRANSFER, jumlah, jumlah_hitung untuk ADJUSTMENT/stock opname, tanggal, sn, referensi, catatan), arsipkan / pulihkan (suku_cadang), hapus (khusus Superadmin akses PENUH; hanya barang tanpa transaksi; konfirmasi = kode barang). Pemakaian untuk maintenance dicatat lewat moams_simpan_maintenance, bukan di sini. Minta persetujuan pengguna sebelum menulis.',
  inputSchema: {
    type: 'object',
    properties: {
      aksi: { type: 'string', enum: ['stok', 'riwayat', 'simpan_barang', 'transaksi', 'arsipkan', 'pulihkan', 'hapus'] },
      suku_cadang: { type: 'string', description: 'Kode SC-xxx atau id' },
      q: { type: 'string' }, kategori: { type: 'string' }, gudang: { type: 'string' }, menipis: { type: 'boolean' }, arsip: { type: 'boolean' },
      jenis: { type: 'string', enum: ['IN', 'OUT', 'TRANSFER', 'ADJUSTMENT', 'MAINTENANCE'] },
      aset: { type: 'string' }, dari: { type: 'string' }, sampai: { type: 'string' },
      halaman: { type: 'integer', minimum: 1 }, per_halaman: { type: 'integer', minimum: 1, maximum: 200 },
      data: { type: 'object', additionalProperties: true },
      gudang_tujuan: { type: 'string' }, jumlah: { type: 'integer' }, jumlah_hitung: { type: 'integer', minimum: 0 },
      tanggal: { type: 'string' }, sn: { type: 'string' }, referensi: { type: 'string' }, catatan: { type: 'string' },
      konfirmasi: { type: 'string' }
    },
    required: ['aksi']
  },
  annotations: { readOnlyHint: false, destructiveHint: true },
  akses: 'baca',
  async run(ctx, args) {
    const data = await readData()
    switch (args.aksi) {
      case 'stok': {
        let list = await api<any[]>(ctx, 'GET', '/api/spare-parts')
        list = list.filter(item => args.arsip ? item.active === false : item.active !== false)
        if (args.q) {
          const q = String(args.q).toLowerCase()
          list = list.filter(item => `${item.code} ${item.name} ${item.partNumber || ''} ${item.manufacturer || ''} ${item.model || ''} ${item.sensorTypeLabel || ''}`.toLowerCase().includes(q))
        }
        if (args.kategori) list = list.filter(item => item.category === args.kategori || item.categoryLabel === args.kategori)
        if (args.gudang) {
          const kode = resolveGudang(data, args.gudang)
          list = list.filter(item => (item.stock || []).some((s: any) => s.warehouse === kode))
        }
        if (args.menipis) list = list.filter(item => item.lowStock)
        const page = paginate(list, args.halaman, ukuranHalaman(args.per_halaman, 50, 200))
        return {
          total: page.total, halaman: page.halaman, jumlah_halaman: page.jumlah_halaman,
          barang: page.items.map(barangRingkas), url: `${ctx.base}/suku-cadang`
        }
      }
      case 'riwayat': {
        const query = new URLSearchParams()
        if (args.suku_cadang) query.set('sparePartId', resolveSparePart(data, args.suku_cadang).id)
        if (args.gudang) query.set('warehouse', resolveGudang(data, args.gudang))
        if (args.jenis) query.set('type', String(args.jenis))
        if (args.aset) query.set('assetId', (await resolveAsset(ctx, args.aset)).id)
        if (args.dari) query.set('from', String(args.dari))
        if (args.sampai) query.set('to', String(args.sampai))
        const list = await api<any[]>(ctx, 'GET', `/api/spare-parts/logs?${query}`)
        const page = paginate(list, args.halaman, ukuranHalaman(args.per_halaman, 50, 200))
        return {
          total: page.total, halaman: page.halaman, jumlah_halaman: page.jumlah_halaman,
          transaksi: page.items.map((log: any) => ({
            tanggal: log.date, jenis: log.typeLabel || log.type, barang: `${log.partCode} ${log.partName}`,
            gudang: log.warehouseLabel, jumlah: log.quantity, satuan: log.unitLabel || undefined,
            gudang_lawan: log.counterpartWarehouseLabel || undefined,
            aset: log.assetCode ? `${log.assetCode} — ${log.assetName}` : undefined,
            sensor: log.sensorNames?.length ? log.sensorNames : undefined,
            maintenance: log.maintenanceId ? `${ctx.base}/maintenance/${log.maintenanceId}` : undefined,
            sn: log.serialNumber || undefined, referensi: log.reference || undefined, catatan: text(log.note, 200) || undefined,
            oleh: log.createdBy
          }))
        }
      }
      case 'simpan_barang': {
        wajibAkses(ctx, 'tulis', 'menyimpan suku cadang')
        const isi = { ...(args.data || {}) }
        delete isi.id
        delete isi.active
        if (args.suku_cadang) {
          const part = resolveSparePart(data, args.suku_cadang)
          const saved = await api<any>(ctx, 'PUT', `/api/spare-parts/${encodeURIComponent(part.id)}`, isi)
          return { aksi: 'diubah', kode: saved.code, nama: saved.name, url: `${ctx.base}/suku-cadang` }
        }
        if (!isi.name || !isi.category) throw new ToolError('Barang baru wajib punya data.name dan data.category (SPARE_PART_CATEGORY).')
        const saved = await api<any>(ctx, 'POST', '/api/spare-parts', isi)
        return { aksi: 'dibuat', kode: saved.code, nama: saved.name, url: `${ctx.base}/suku-cadang`, catatan: 'Stok awal dicatat dengan aksi transaksi jenis IN.' }
      }
      case 'transaksi': {
        wajibAkses(ctx, 'tulis', 'mencatat transaksi suku cadang')
        const part = resolveSparePart(data, args.suku_cadang)
        if (!args.jenis || args.jenis === 'MAINTENANCE') throw new ToolError('jenis transaksi: IN, OUT, TRANSFER, atau ADJUSTMENT.')
        const body = {
          type: args.jenis,
          warehouse: resolveGudang(data, args.gudang),
          targetWarehouse: args.jenis === 'TRANSFER' ? resolveGudang(data, args.gudang_tujuan) : undefined,
          quantity: args.jumlah,
          countedQuantity: args.jumlah_hitung,
          date: args.tanggal ? tanggalValid(args.tanggal, 'tanggal') : undefined,
          serialNumber: args.sn, reference: args.referensi, note: args.catatan
        }
        const logs = await api<any[]>(ctx, 'POST', `/api/spare-parts/${encodeURIComponent(part.id)}/transaksi`, body)
        const sesudah = (await api<any[]>(ctx, 'GET', '/api/spare-parts')).find(item => item.id === part.id)
        return {
          aksi: 'transaksi dicatat', barang: `${part.code} ${part.name}`,
          baris: logs.map((log: any) => ({ jenis: log.typeLabel || log.type, gudang: log.warehouseLabel, jumlah: log.quantity })),
          stok_sekarang: sesudah ? barangRingkas(sesudah).stok_per_gudang : undefined
        }
      }
      case 'arsipkan':
      case 'pulihkan': {
        wajibAkses(ctx, 'tulis', 'mengarsipkan suku cadang')
        const part = resolveSparePart(data, args.suku_cadang)
        await api(ctx, 'PUT', `/api/spare-parts/${encodeURIComponent(part.id)}`, { active: args.aksi === 'pulihkan' })
        return { aksi: args.aksi === 'pulihkan' ? 'dipulihkan' : 'diarsipkan', kode: part.code, nama: part.name }
      }
      case 'hapus': {
        wajibAkses(ctx, 'hapus', 'menghapus suku cadang')
        const part = resolveSparePart(data, args.suku_cadang)
        wajibKonfirmasi(args.konfirmasi, part.code, 'kode barang')
        await api(ctx, 'DELETE', `/api/spare-parts/${encodeURIComponent(part.id)}`)
        return { aksi: 'dihapus', kode: part.code, nama: part.name }
      }
      default:
        throw new ToolError('aksi tidak dikenal.')
    }
  }
}

// ---------- Aloptama portable ----------

function portableRingkas(ctx: ToolContext, item: any) {
  return {
    id: item.id,
    kode: item.code,
    nama: item.name,
    kategori: item.categoryLabel || item.category,
    model: [item.vendor, item.model].filter(Boolean).join(' ') || undefined,
    sn: item.serialNumber || undefined,
    ketersediaan: item.availabilityLabel,
    kondisi: item.conditionLabel || undefined,
    basis: item.homeBase || undefined,
    dipakai_sekarang: item.currentUsage ? { sejak: item.currentUsage.startDate, lokasi: item.currentUsage.location, kegiatan: item.currentUsage.activity, pj: item.currentUsage.responsiblePerson, id_penggunaan: item.currentUsage.id } : undefined,
    kalibrasi: item.calibration?.label,
    maintenance_terakhir: item.lastMaintenance?.date || undefined,
    jumlah_penggunaan: item.usageCount,
    hari_penggunaan: item.usageDays,
    foto: item.photos?.length || 0,
    url: `${ctx.base}/portable/${item.id}`
  }
}

async function portableById(ctx: ToolContext, ref: unknown) {
  const key = String(ref || '').trim()
  if (!key) throw new ToolError('Sebutkan alat portable (kode PRT-xxx atau id).')
  const list = await api<any[]>(ctx, 'GET', '/api/portable')
  const found = list.find(item => item.id === key) || list.find(item => String(item.code).toLowerCase() === key.toLowerCase())
    || (list.filter(item => `${item.name} ${item.serialNumber || ''}`.toLowerCase().includes(key.toLowerCase())).length === 1
      ? list.find(item => `${item.name} ${item.serialNumber || ''}`.toLowerCase().includes(key.toLowerCase())) : undefined)
  if (!found) throw new ToolError(`Alat portable "${key}" tidak ditemukan. Daftar: ${list.slice(0, 15).map(i => `${i.code} ${i.name}`).join(', ')}`)
  return found
}

function isianPenggunaan(args: any, dasar: any = {}) {
  return {
    assetId: dasar.assetId,
    startDate: args.mulai ? tanggalValid(args.mulai, 'mulai') : dasar.startDate,
    plannedEndDate: args.rencana_selesai !== undefined ? (args.rencana_selesai ? tanggalValid(args.rencana_selesai, 'rencana_selesai') : undefined) : dasar.plannedEndDate,
    endDate: args.selesai !== undefined ? (args.selesai ? tanggalValid(args.selesai, 'selesai') : undefined) : dasar.endDate,
    location: args.lokasi ?? dasar.location,
    province: args.provinsi ?? dasar.province,
    latitude: args.lintang ?? dasar.latitude,
    longitude: args.bujur ?? dasar.longitude,
    activity: args.kegiatan ?? dasar.activity,
    responsiblePerson: args.penanggung_jawab ?? dasar.responsiblePerson,
    contact: args.kontak ?? dasar.contact,
    notes: args.catatan ?? dasar.notes,
    returnCondition: args.kondisi_kembali ?? dasar.returnCondition,
    returnNotes: args.catatan_kembali ?? dasar.returnNotes
  }
}

const toolPortable: ToolDefinition = {
  name: 'moams_portable',
  title: 'Aloptama portable',
  description: 'Aloptama portable (alat bergerak, kode PRT-xxx) dan log penggunaannya. aksi: daftar (filter q, ketersediaan TERSEDIA/DIGUNAKAN/MAINTENANCE/NONAKTIF), detail (alat; termasuk riwayat penggunaan, maintenance, kalibrasi), riwayat_penggunaan (filter alat, dari, sampai, aktif=true), mulai_pakai (alat, mulai, lokasi, kegiatan, penanggung_jawab, rencana_selesai, provinsi, lintang, bujur, kontak, catatan), selesai_pakai (alat atau id_penggunaan; selesai, kondisi_kembali, catatan_kembali), ubah_penggunaan (id_penggunaan + field), hapus_penggunaan (khusus Superadmin akses PENUH; konfirmasi = kode alat). Data alat (nama, sensor, dll.) diubah dengan moams_simpan_aset; foto alat diunggah lewat moams_unggah (tujuan PORTABLE_FOTO). Minta persetujuan pengguna sebelum menulis.',
  inputSchema: {
    type: 'object',
    properties: {
      aksi: { type: 'string', enum: ['daftar', 'detail', 'riwayat_penggunaan', 'mulai_pakai', 'selesai_pakai', 'ubah_penggunaan', 'hapus_penggunaan'] },
      alat: { type: 'string', description: 'Kode PRT-xxx atau id' },
      id_penggunaan: { type: 'string' },
      q: { type: 'string' }, ketersediaan: { type: 'string', enum: ['TERSEDIA', 'DIGUNAKAN', 'MAINTENANCE', 'NONAKTIF'] },
      aktif: { type: 'boolean' }, dari: { type: 'string' }, sampai: { type: 'string' },
      halaman: { type: 'integer', minimum: 1 }, per_halaman: { type: 'integer', minimum: 1, maximum: 100 },
      mulai: { type: 'string' }, rencana_selesai: { type: 'string' }, selesai: { type: 'string' },
      lokasi: { type: 'string' }, provinsi: { type: 'string' }, lintang: { type: 'number' }, bujur: { type: 'number' },
      kegiatan: { type: 'string' }, penanggung_jawab: { type: 'string' }, kontak: { type: 'string' }, catatan: { type: 'string' },
      kondisi_kembali: { type: 'string' }, catatan_kembali: { type: 'string' },
      konfirmasi: { type: 'string' }
    },
    required: ['aksi']
  },
  annotations: { readOnlyHint: false, destructiveHint: true },
  akses: 'baca',
  async run(ctx, args) {
    switch (args.aksi) {
      case 'daftar': {
        let list = await api<any[]>(ctx, 'GET', '/api/portable')
        if (args.q) {
          const q = String(args.q).toLowerCase()
          list = list.filter(item => `${item.code} ${item.name} ${item.serialNumber || ''} ${item.model || ''} ${item.homeBase || ''}`.toLowerCase().includes(q))
        }
        if (args.ketersediaan) list = list.filter(item => item.availability === args.ketersediaan)
        const page = paginate(list, args.halaman, ukuranHalaman(args.per_halaman))
        return { total: page.total, halaman: page.halaman, jumlah_halaman: page.jumlah_halaman, alat: page.items.map(item => portableRingkas(ctx, item)) }
      }
      case 'detail': {
        const found = await portableById(ctx, args.alat)
        const detail = await api<any>(ctx, 'GET', `/api/portable/${encodeURIComponent(found.id)}`)
        const usage = await api<any[]>(ctx, 'GET', `/api/portable/usage?assetId=${encodeURIComponent(found.id)}`).catch(() => [])
        return {
          ...portableRingkas(ctx, found),
          penggunaan: (Array.isArray(usage) ? usage : []).filter((u: any) => u.assetId === found.id).slice(0, 20).map((u: any) => ({
            id: u.id, mulai: u.startDate, selesai: u.endDate || null, rencana_selesai: u.plannedEndDate || undefined,
            lokasi: u.location, kegiatan: u.activity, pj: u.responsiblePerson, hari: u.days, kondisi_kembali: u.returnCondition || undefined
          })),
          maintenance: (detail.maintenanceLogs || []).slice(0, 10).map((m: any) => ({ id: m.id, no: m.displayId, tanggal: m.maintenanceDate, jenis: m.maintenanceTypeLabel || m.maintenanceType })),
          kalibrasi: (detail.calibrationLogs || []).slice(0, 10).map((c: any) => ({ id: c.id, no: c.displayId, tanggal: c.calibrationDate, berlaku_sampai: c.expiryDate, hasil: c.resultLabel || c.result }))
        }
      }
      case 'riwayat_penggunaan': {
        let list = await api<any[]>(ctx, 'GET', '/api/portable/usage')
        if (args.alat) {
          const found = await portableById(ctx, args.alat)
          list = list.filter(item => item.assetId === found.id)
        }
        if (args.aktif) list = list.filter(item => item.active)
        if (args.dari) list = list.filter(item => (item.endDate || '9999-12-31') >= String(args.dari))
        if (args.sampai) list = list.filter(item => item.startDate <= String(args.sampai))
        const page = paginate(list, args.halaman, ukuranHalaman(args.per_halaman, 50, 100))
        return {
          total: page.total, halaman: page.halaman, jumlah_halaman: page.jumlah_halaman,
          penggunaan: page.items.map((u: any) => ({
            id: u.id, alat: `${u.assetCode} ${u.assetName}`, mulai: u.startDate, selesai: u.endDate || null, aktif: u.active,
            lokasi: u.location, kegiatan: u.activity, pj: u.responsiblePerson, hari: u.days
          }))
        }
      }
      case 'mulai_pakai': {
        wajibAkses(ctx, 'tulis', 'mencatat penggunaan portable')
        const found = await portableById(ctx, args.alat)
        const body = { ...isianPenggunaan(args), assetId: found.id }
        if (!body.startDate) body.startDate = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10)
        const saved = await api<any>(ctx, 'POST', '/api/portable/usage', body)
        return { aksi: 'penggunaan dicatat', id_penggunaan: saved.id || saved.usage?.id, alat: `${found.code} ${found.name}`, mulai: body.startDate, url: `${ctx.base}/portable/${found.id}` }
      }
      case 'selesai_pakai':
      case 'ubah_penggunaan': {
        wajibAkses(ctx, 'tulis', 'mengubah penggunaan portable')
        const semua = await api<any[]>(ctx, 'GET', '/api/portable/usage')
        let target = args.id_penggunaan ? semua.find(u => u.id === args.id_penggunaan) : undefined
        if (!target && args.alat) {
          const found = await portableById(ctx, args.alat)
          target = semua.find(u => u.assetId === found.id && u.active)
        }
        if (!target) throw new ToolError(args.aksi === 'selesai_pakai' ? 'Tidak ada penggunaan aktif untuk alat ini.' : 'id_penggunaan tidak ditemukan.')
        const isi = isianPenggunaan(args, target)
        if (args.aksi === 'selesai_pakai' && !isi.endDate) isi.endDate = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10)
        await api(ctx, 'PUT', `/api/portable/usage/${encodeURIComponent(target.id)}`, { ...isi, assetId: target.assetId })
        return { aksi: args.aksi === 'selesai_pakai' ? 'pengembalian dicatat' : 'penggunaan diubah', id_penggunaan: target.id, alat: `${target.assetCode} ${target.assetName}`, selesai: isi.endDate || null }
      }
      case 'hapus_penggunaan': {
        wajibAkses(ctx, 'hapus', 'menghapus log penggunaan portable')
        const semua = await api<any[]>(ctx, 'GET', '/api/portable/usage')
        const target = semua.find(u => u.id === args.id_penggunaan)
        if (!target) throw new ToolError('id_penggunaan tidak ditemukan.')
        wajibKonfirmasi(args.konfirmasi, target.assetCode, 'kode alat')
        await api(ctx, 'DELETE', `/api/portable/usage/${encodeURIComponent(target.id)}`)
        return { aksi: 'dihapus', alat: `${target.assetCode} ${target.assetName}`, mulai: target.startDate }
      }
      default:
        throw new ToolError('aksi tidak dikenal.')
    }
  }
}

export const toolsGudang: ToolDefinition[] = [toolSukuCadang, toolPortable]
