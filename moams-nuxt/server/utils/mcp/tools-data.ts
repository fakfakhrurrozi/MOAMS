// Tool MCP tahap 2: unggah berkas, ekspor data dalam jumlah besar, dan aksi massal.
import { createHash } from 'node:crypto'
import { readData, saveStateBackup } from '../store'
import { api, resolveAsset, ToolError, ukuranHalaman, wajibAkses, type ToolDefinition } from './bantu'
import { cariLogMcp } from './log'
import { bacaPengaturanMcp, BATAS_MASSAL_MAKS } from './pengaturan'
import { buatTautanUnggah, MAKS_BERKAS_PER_TAUTAN, MENIT_TAUTAN } from './tautan'
import { decodeToken, encodeToken, randomId, type MassalPayload, type TujuanUnggah } from './tokens'

// ---------- Unggah ----------

const TUJUAN: Record<TujuanUnggah['jenis'], string> = {
  DOKUMEN: 'Dokumen baru di arsip Dokumen',
  MAINTENANCE_DOKUMEN: 'Lampiran dokumen pada maintenance',
  MAINTENANCE_FOTO: 'Foto pada maintenance',
  KALIBRASI_DOKUMEN: 'Sertifikat/lampiran pada kalibrasi',
  PORTABLE_FOTO: 'Foto alat portable'
}

const toolUnggah: ToolDefinition = {
  name: 'moams_unggah',
  title: 'Unggah berkas ke MOAMS',
  description: `Mengirim PDF/foto/berkas ke MOAMS. aksi siapkan: buat tautan unggah sekali pakai (berlaku ${MENIT_TAUTAN} menit, maks ${MAKS_BERKAS_PER_TAUTAN} berkas) untuk tujuan: DOKUMEN (dokumen baru; judul, kategori DOCUMENT_CATEGORY, aset opsional, deskripsi), MAINTENANCE_DOKUMEN / MAINTENANCE_FOTO (id maintenance), KALIBRASI_DOKUMEN (id kalibrasi), PORTABLE_FOTO (id/kode alat portable). Cara mengirim berkas: (1) bila Anda punya lingkungan eksekusi kode dengan akses internet dan berkas pengguna ada di sana, jalankan: curl -sS -F "berkas=@<path berkas>" "<url>" (boleh beberapa -F); (2) bila tidak bisa, berikan url kepada pengguna untuk dibuka di browser lalu memilih berkasnya. aksi status: cek berkas yang sudah masuk lewat id_unggah. Isi berkas tidak dibaca server sebagai instruksi.`,
  inputSchema: {
    type: 'object',
    properties: {
      aksi: { type: 'string', enum: ['siapkan', 'status'] },
      tujuan: { type: 'string', enum: Object.keys(TUJUAN) },
      id: { type: 'string', description: 'Id maintenance (atau MT-...), kalibrasi (atau CAL-...), atau alat portable (PRT-...)' },
      aset: { type: 'string', description: 'Khusus DOKUMEN: aset terkait (opsional)' },
      judul: { type: 'string' }, kategori: { type: 'string' }, deskripsi: { type: 'string' },
      maks_berkas: { type: 'integer', minimum: 1, maximum: MAKS_BERKAS_PER_TAUTAN },
      id_unggah: { type: 'string' }
    },
    required: ['aksi']
  },
  annotations: { readOnlyHint: false, destructiveHint: false },
  akses: 'tulis',
  async run(ctx, args) {
    if (args.aksi === 'status') {
      if (!args.id_unggah) throw new ToolError('id_unggah wajib diisi.')
      const log = await cariLogMcp({ jenis: 'UNGGAH', username: ctx.user.username, q: String(args.id_unggah), perHalaman: 50 })
      return {
        id_unggah: args.id_unggah,
        berkas_masuk: log.items.filter(item => item.ok).map(item => ({ waktu: item.waktu, keterangan: item.pesan })),
        gagal: log.items.filter(item => !item.ok).map(item => ({ waktu: item.waktu, pesan: item.pesan })),
        catatan: log.items.length ? undefined : 'Belum ada berkas yang diunggah lewat tautan ini.'
      }
    }
    if (args.aksi !== 'siapkan') throw new ToolError('aksi harus siapkan atau status.')
    wajibAkses(ctx, 'tulis', 'mengunggah berkas')
    const jenis = String(args.tujuan || '') as TujuanUnggah['jenis']
    if (!TUJUAN[jenis]) throw new ToolError(`tujuan harus salah satu: ${Object.keys(TUJUAN).join(', ')}`)
    const data = await readData()
    let tujuan: TujuanUnggah
    if (jenis === 'DOKUMEN') {
      const kategori = String(args.kategori || 'OTHER')
      if (!data.catalogs.some(item => item.group === 'DOCUMENT_CATEGORY' && item.value === kategori)) {
        throw new ToolError(`kategori "${kategori}" bukan DOCUMENT_CATEGORY yang sah; lihat moams_referensi(jenis="DOCUMENT_CATEGORY").`)
      }
      const asset = args.aset ? await resolveAsset(ctx, args.aset) : null
      tujuan = {
        jenis, aset: asset?.id, judul: args.judul ? String(args.judul).slice(0, 200) : undefined, kategori, deskripsi: args.deskripsi ? String(args.deskripsi).slice(0, 2000) : undefined,
        label: `Dokumen baru${args.judul ? ` "${String(args.judul).slice(0, 80)}"` : ''}${asset ? ` — ${asset.code} ${asset.name}` : ''}`
      }
    } else if (jenis === 'MAINTENANCE_DOKUMEN' || jenis === 'MAINTENANCE_FOTO') {
      const key = String(args.id || '').trim()
      const log = data.maintenance.find(item => item.id === key || `MT-${item.maintenanceDate.slice(0, 4)}-${item.id.slice(-6).toUpperCase()}` === key.toUpperCase())
      if (!log) throw new ToolError(`Maintenance "${key}" tidak ditemukan.`)
      const asset = data.assets.find(item => item.id === log.assetId)
      tujuan = { jenis, id: log.id, label: `${jenis === 'MAINTENANCE_FOTO' ? 'Foto' : 'Dokumen'} maintenance MT-${log.maintenanceDate.slice(0, 4)}-${log.id.slice(-6).toUpperCase()} (${log.maintenanceDate}) — ${asset?.code || ''} ${asset?.name || ''}` }
    } else if (jenis === 'KALIBRASI_DOKUMEN') {
      const key = String(args.id || '').trim()
      const log = data.calibration.find(item => item.id === key || `CAL-${item.calibrationDate.slice(0, 4)}-${item.id.slice(-6).toUpperCase()}` === key.toUpperCase())
      if (!log) throw new ToolError(`Kalibrasi "${key}" tidak ditemukan.`)
      const asset = data.assets.find(item => item.id === log.assetId)
      tujuan = { jenis, id: log.id, label: `Lampiran kalibrasi ${log.certificateNumber} (${log.calibrationDate}) — ${asset?.code || ''} ${asset?.name || ''}` }
    } else {
      const key = String(args.id || '').trim()
      const asset = data.assets.find(item => item.portable && (item.id === key || item.code.toLowerCase() === key.toLowerCase()))
      if (!asset) throw new ToolError(`Alat portable "${key}" tidak ditemukan.`)
      tujuan = { jenis, id: asset.id, label: `Foto alat portable ${asset.code} ${asset.name}` }
    }
    const maks = Math.min(Math.max(Number(args.maks_berkas) || MAKS_BERKAS_PER_TAUTAN, 1), MAKS_BERKAS_PER_TAUTAN)
    const tautan = await buatTautanUnggah(ctx, tujuan, maks)
    return {
      tujuan: tujuan.label,
      url_unggah: tautan.url,
      id_unggah: tautan.id_unggah,
      berlaku_sampai: tautan.berlaku_sampai,
      maks_berkas: maks,
      cara_otomatis: `curl -sS -F "berkas=@NAMA_BERKAS" "${tautan.url}"`,
      cara_manual: 'Berikan url_unggah kepada pengguna: buka di browser (HP/desktop), pilih berkas, tekan Unggah. Tidak perlu login.',
      cek: `moams_unggah(aksi="status", id_unggah="${tautan.id_unggah}")`
    }
  }
}

// ---------- Ekspor ----------

type Kolom = Record<string, (item: any, bantu: any) => unknown>

function label(data: any, group: string, value?: string) {
  if (!value) return ''
  return data.catalogs.find((item: any) => item.group === group && item.value === value)?.label || value
}

const KOLOM: Record<string, { bawaan: string[]; kolom: Kolom }> = {
  aset: {
    bawaan: ['kode', 'nama', 'kategori', 'status', 'provinsi', 'kabupaten', 'lokasi', 'pabrikan', 'model', 'sn'],
    kolom: {
      id: a => a.id, kode: a => a.code, nama: a => a.name, kategori: (a, b) => label(b, 'ASSET_CATEGORY', a.category),
      jenis_alat: (a, b) => label(b, 'ASSET_TYPE', a.assetType), status: (a, b) => label(b, 'ASSET_STATUS', a.status),
      kondisi: (a, b) => label(b, 'ASSET_CONDITION', a.condition), kekritisan: (a, b) => label(b, 'ASSET_CRITICALITY', a.criticality),
      provinsi: (a, b) => label(b, 'PROVINCE', a.province), kabupaten: (a, b) => label(b, 'REGENCY', a.regency), lokasi: a => a.siteName,
      lintang: a => a.latitude, bujur: a => a.longitude, pabrikan: (a, b) => label(b, 'MANUFACTURER', a.vendor), model: (a, b) => label(b, 'MODEL', a.model),
      sn: a => a.serialNumber, no_inventaris: a => a.inventoryNumber, wigos_id: a => a.wigosId, tahun_pengadaan: a => a.procurementYear,
      tanggal_instalasi: a => a.installationDate, unit_pemilik: (a, b) => label(b, 'OWNERSHIP_UNIT', a.ownershipUnit),
      portable: a => Boolean(a.portable), jumlah_sensor: a => a.sensors?.length || 0, catatan: a => a.notes, tindak_lanjut_isu: a => a.issueFollowUp
    }
  },
  sensor: {
    bawaan: ['kode_aset', 'nama_aset', 'sensor', 'jenis', 'besaran', 'pabrikan', 'model', 'sn', 'status'],
    kolom: {
      kode_aset: s => s._asset.code, nama_aset: s => s._asset.name, sensor_id: s => s.id, sensor: s => s.name,
      jenis: (s, b) => label(b, 'SENSOR_TYPE', s.sensorType), besaran: (s, b) => label(b, 'MEASURED_QUANTITY', s.measuredQuantity),
      pabrikan: s => s.manufacturer, model: s => s.model, sn: s => s.serialNumber, imei: s => s.imei, status: (s, b) => label(b, 'SENSOR_STATUS', s.status),
      tanggal_pasang: s => s.installationDate
    }
  },
  maintenance: {
    bawaan: ['no', 'tanggal', 'kode_aset', 'nama_aset', 'jenis', 'teknisi', 'deskripsi'],
    kolom: {
      id: m => m.id, no: m => `MT-${m.maintenanceDate.slice(0, 4)}-${m.id.slice(-6).toUpperCase()}`, tanggal: m => m.maintenanceDate,
      kode_aset: m => m._asset?.code, nama_aset: m => m._asset?.name, jenis: (m, b) => label(b, 'MAINTENANCE_TYPE', m.maintenanceType),
      teknisi: (m, b) => label(b, 'TECHNICIAN_TEAM', m.technician), durasi_jam: m => m.durationHours, deskripsi: m => m.description,
      catatan_teknisi: m => m.technicianNotes, jumlah_checklist: m => m.checklist?.length || 0,
      penggantian_sensor: m => [...new Set((m.sensorReplacements || []).map((r: any) => r.groupId))].length,
      suku_cadang: m => (m.sparePartUsage || []).length
    }
  },
  kalibrasi: {
    bawaan: ['no', 'tanggal', 'berlaku_sampai', 'kode_aset', 'nama_aset', 'jenis', 'vendor', 'no_sertifikat', 'hasil'],
    kolom: {
      id: c => c.id, no: c => `CAL-${c.calibrationDate.slice(0, 4)}-${c.id.slice(-6).toUpperCase()}`, tanggal: c => c.calibrationDate,
      berlaku_sampai: c => c.expiryDate, kode_aset: c => c._asset?.code, nama_aset: c => c._asset?.name,
      jenis: (c, b) => label(b, 'CALIBRATION_TYPE', c.calibrationType), metode: (c, b) => label(b, 'CALIBRATION_METHOD', c.calibrationMethod),
      vendor: (c, b) => label(b, 'CALIBRATION_VENDOR', c.vendor), no_sertifikat: c => c.certificateNumber,
      hasil: (c, b) => label(b, 'CALIBRATION_RESULT', c.result), catatan: c => c.notes
    }
  },
  dokumen: {
    bawaan: ['judul', 'kategori', 'kode_aset', 'sumber', 'tanggal', 'tautan'],
    kolom: {
      id: d => d.id, judul: d => d.title, kategori: (d, b) => label(b, 'DOCUMENT_CATEGORY', d.category), kode_aset: d => d._asset?.code,
      sumber: d => d.scope || 'GENERAL', jenis: d => d.kind, tanggal: d => d.createdAt, tautan: d => d.externalUrl, deskripsi: d => d.description
    }
  },
  suku_cadang: {
    bawaan: ['kode', 'nama', 'kategori', 'pabrikan', 'model', 'part_number', 'stok_total', 'stok_minimum'],
    kolom: {
      id: p => p.id, kode: p => p.code, nama: p => p.name, kategori: (p, b) => label(b, 'SPARE_PART_CATEGORY', p.category),
      jenis_sensor: (p, b) => label(b, 'SENSOR_TYPE', p.sensorType), pabrikan: p => p.manufacturer, model: p => p.model,
      part_number: p => p.partNumber, satuan: (p, b) => label(b, 'SPARE_PART_UNIT', p.unit), stok_total: p => p._stok,
      stok_minimum: p => p.minStock, aktif: p => p.active !== false
    }
  },
  penggunaan_portable: {
    bawaan: ['kode_alat', 'nama_alat', 'mulai', 'selesai', 'lokasi', 'kegiatan', 'penanggung_jawab'],
    kolom: {
      id: u => u.id, kode_alat: u => u._asset?.code, nama_alat: u => u._asset?.name, mulai: u => u.startDate, selesai: u => u.endDate || '',
      rencana_selesai: u => u.plannedEndDate, lokasi: u => u.location, provinsi: u => u.province, kegiatan: u => u.activity,
      penanggung_jawab: u => u.responsiblePerson, kontak: u => u.contact, kondisi_kembali: u => u.returnCondition
    }
  }
}

const toolEkspor: ToolDefinition = {
  name: 'moams_ekspor',
  title: 'Ekspor data (banyak baris)',
  description: `Ambil data MOAMS dalam jumlah besar dalam format tabel ringkas {kolom, baris} (hemat token). entitas: ${Object.keys(KOLOM).join(', ')}. kolom = daftar kolom (atau ["semua"]); tanpa kolom = kolom bawaan. Filter: q (teks bebas), aset (kode/id), kategori, status, provinsi, dari/sampai (tanggal). per_halaman maks 500; ulangi dengan halaman berikutnya bila jumlah_halaman > 1. Panggil tanpa filter dengan per_halaman=1 untuk melihat daftar kolom yang tersedia.`,
  inputSchema: {
    type: 'object',
    properties: {
      entitas: { type: 'string', enum: Object.keys(KOLOM) },
      kolom: { type: 'array', items: { type: 'string' } },
      q: { type: 'string' }, aset: { type: 'string' }, kategori: { type: 'string' }, status: { type: 'string' }, provinsi: { type: 'string' },
      dari: { type: 'string' }, sampai: { type: 'string' },
      halaman: { type: 'integer', minimum: 1 }, per_halaman: { type: 'integer', minimum: 1, maximum: 500 }
    },
    required: ['entitas']
  },
  annotations: { readOnlyHint: true },
  akses: 'baca',
  async run(ctx, args) {
    const def = KOLOM[args.entitas]
    if (!def) throw new ToolError('entitas tidak dikenal.')
    // Semua user MCP minimal punya akses baca (sama dengan role apa pun di web).
    const data = await readData()
    const assets = new Map(data.assets.map(a => [a.id, a]))
    const assetFilter = args.aset ? (await resolveAsset(ctx, args.aset)).id : ''
    let rows: any[]
    switch (args.entitas) {
      case 'aset': rows = data.assets.slice(); break
      case 'sensor': rows = data.assets.flatMap(a => (a.sensors || []).map(s => ({ ...s, _asset: a, assetId: a.id }))); break
      case 'maintenance': rows = data.maintenance.map(m => ({ ...m, _asset: assets.get(m.assetId), _date: m.maintenanceDate })); break
      case 'kalibrasi': rows = data.calibration.map(c => ({ ...c, _asset: assets.get(c.assetId), _date: c.calibrationDate })); break
      case 'dokumen': rows = data.documents.filter(d => (d as any).kind !== 'PHOTO').map(d => ({ ...d, _asset: assets.get(d.assetId), _date: String(d.createdAt || '').slice(0, 10) })); break
      case 'suku_cadang': {
        const stok = new Map<string, number>()
        for (const log of data.sparePartLogs || []) stok.set(log.sparePartId, (stok.get(log.sparePartId) || 0) + log.quantity)
        rows = (data.spareParts || []).map(p => ({ ...p, _stok: stok.get(p.id) || 0 }))
        break
      }
      default: rows = (data.portableUsage || []).map(u => ({ ...u, _asset: assets.get(u.assetId), _date: u.startDate }))
    }
    if (assetFilter) rows = rows.filter(r => (r.assetId || r.id) === assetFilter)
    if (args.kategori) rows = rows.filter(r => r.category === args.kategori || r._asset?.category === args.kategori)
    if (args.status) rows = rows.filter(r => r.status === args.status)
    if (args.provinsi) rows = rows.filter(r => (r.province || r._asset?.province) === args.provinsi)
    if (args.dari) rows = rows.filter(r => !r._date || r._date >= String(args.dari))
    if (args.sampai) rows = rows.filter(r => !r._date || r._date <= String(args.sampai))
    const getter = def.kolom
    if (args.q) {
      const q = String(args.q).toLowerCase()
      rows = rows.filter(r => def.bawaan.map(k => getter[k]!(r, data)).join(' ').toLowerCase().includes(q))
    }
    const semuaKolom = Object.keys(getter)
    const diminta: string[] = !args.kolom?.length ? def.bawaan : args.kolom.includes('semua') ? semuaKolom : args.kolom
    const salah = diminta.filter(k => !getter[k])
    if (salah.length) throw new ToolError(`Kolom tidak dikenal: ${salah.join(', ')}. Tersedia: ${semuaKolom.join(', ')}`)
    const per = ukuranHalaman(args.per_halaman, 200, 500)
    const total = rows.length
    const jumlahHalaman = Math.max(1, Math.ceil(total / per))
    const halaman = Math.min(Math.max(1, Number(args.halaman) || 1), jumlahHalaman)
    const potong = rows.slice((halaman - 1) * per, halaman * per)
    return {
      entitas: args.entitas, total, halaman, jumlah_halaman: jumlahHalaman,
      kolom: diminta,
      kolom_tersedia: halaman === 1 ? semuaKolom : undefined,
      baris: potong.map(r => diminta.map(k => {
        const v = getter[k]!(r, data)
        return v === undefined || v === null ? '' : v
      }))
    }
  }
}

// ---------- Aksi massal (aset) ----------

const FIELD_MASSAL: Record<string, string> = {
  status: 'ASSET_STATUS', condition: 'ASSET_CONDITION', criticality: 'ASSET_CRITICALITY', ownershipUnit: 'OWNERSHIP_UNIT',
  vendor: 'MANUFACTURER', model: 'MODEL', assetType: 'ASSET_TYPE', province: 'PROVINCE', regency: 'REGENCY',
  operatingEnvironment: 'OPERATING_ENVIRONMENT', powerSource: 'POWER_SOURCE', communicationMethod: 'COMMUNICATION_METHOD',
  telemetryProvider: 'TELEMETRY_PROVIDER', networkType: 'NETWORK_TYPE',
  siteName: '', notes: '', issueFollowUp: '', procurementYear: '', installationDate: ''
}

interface RencanaMassal { username: string; ids: string[]; perubahan: Record<string, unknown>; hash: string; exp: number }
const rencana = new Map<string, RencanaMassal>()

function hashRencana(ids: string[], perubahan: Record<string, unknown>) {
  return createHash('sha256').update(JSON.stringify({ ids: [...ids].sort(), perubahan })).digest('base64url').slice(0, 22)
}

const toolMassal: ToolDefinition = {
  name: 'moams_massal',
  title: 'Ubah banyak aset sekaligus',
  description: `Ubah field yang sama pada banyak aset sekaligus. Khusus Superadmin dengan akses PENUH. Penghapusan massal tidak tersedia. Dua langkah wajib: (1) aksi pratinjau: target = daftar kode aset, ATAU filter (kategori, status, provinsi, q); perubahan = {field: nilai}, field yang boleh: ${Object.keys(FIELD_MASSAL).join(', ')} (nilai master data harus sah). Hasil: daftar perubahan lama→baru dan token_konfirmasi (berlaku 10 menit). Tampilkan pratinjau ke pengguna. (2) aksi jalankan: token_konfirmasi + konfirmasi = "UBAH <jumlah> ASET" yang diketik pengguna. Sebelum dijalankan MOAMS membuat cadangan data otomatis. Jumlah maksimum per aksi diatur Superadmin.`,
  inputSchema: {
    type: 'object',
    properties: {
      aksi: { type: 'string', enum: ['pratinjau', 'jalankan'] },
      target: { type: 'array', items: { type: 'string' }, description: 'Kode/id aset' },
      kategori: { type: 'string' }, status: { type: 'string' }, provinsi: { type: 'string' }, q: { type: 'string' },
      perubahan: { type: 'object', additionalProperties: true },
      token_konfirmasi: { type: 'string' },
      konfirmasi: { type: 'string' }
    },
    required: ['aksi']
  },
  annotations: { readOnlyHint: false, destructiveHint: true },
  akses: 'massal',
  async run(ctx, args) {
    wajibAkses(ctx, 'massal', 'aksi massal')
    const pengaturan = await bacaPengaturanMcp()
    const batas = Math.min(pengaturan.batasMassal, BATAS_MASSAL_MAKS)
    const now = Date.now()
    for (const [key, item] of rencana) if (item.exp <= now) rencana.delete(key)

    if (args.aksi === 'pratinjau') {
      const perubahan = { ...(args.perubahan || {}) }
      const fields = Object.keys(perubahan)
      if (!fields.length) throw new ToolError('perubahan kosong.')
      const ditolak = fields.filter(f => !(f in FIELD_MASSAL))
      if (ditolak.length) throw new ToolError(`Field tidak boleh diubah massal: ${ditolak.join(', ')}. Boleh: ${Object.keys(FIELD_MASSAL).join(', ')}`)
      const data = await readData()
      for (const f of fields) {
        const group = FIELD_MASSAL[f]
        if (group && perubahan[f] !== '' && !data.catalogs.some(c => c.group === group && c.value === perubahan[f])) {
          throw new ToolError(`Nilai ${f}="${perubahan[f]}" bukan ${group} yang sah; lihat moams_referensi(jenis="${group}").`)
        }
      }
      let targets = data.assets.filter(a => !a.portable || args.target?.length)
      if (args.target?.length) {
        const daftar = data.assets
        targets = []
        for (const ref of args.target) targets.push(await resolveAsset(ctx, ref, daftar))
      } else {
        if (!args.kategori && !args.status && !args.provinsi && !args.q) throw new ToolError('Isi target (daftar kode) atau minimal satu filter (kategori/status/provinsi/q).')
        if (args.kategori) targets = targets.filter(a => a.category === args.kategori)
        if (args.status) targets = targets.filter(a => a.status === args.status)
        if (args.provinsi) targets = targets.filter(a => a.province === args.provinsi)
        if (args.q) {
          const q = String(args.q).toLowerCase()
          targets = targets.filter(a => `${a.code} ${a.name} ${a.siteName || ''}`.toLowerCase().includes(q))
        }
      }
      targets = [...new Map(targets.map(a => [a.id, a])).values()]
      const berubah = targets.filter(a => fields.some(f => String((a as any)[f] ?? '') !== String(perubahan[f] ?? '')))
      if (!berubah.length) return { jumlah: 0, catatan: 'Tidak ada aset yang berubah (nilai sudah sama).' }
      if (berubah.length > batas) throw new ToolError(`${berubah.length} aset melebihi batas aksi massal (${batas}). Persempit target, atau minta Superadmin menaikkan batas di Admin → MCP Connector.`)
      const ids = berubah.map(a => a.id)
      const hash = hashRencana(ids, perubahan)
      const j = randomId()
      rencana.set(j, { username: ctx.user.username, ids, perubahan, hash, exp: now + 10 * 60_000 })
      const token = encodeToken({ t: 'massal', u: ctx.user.username, h: hash, exp: now + 10 * 60_000, j } satisfies MassalPayload)
      return {
        jumlah: berubah.length,
        perubahan: berubah.slice(0, 100).map(a => ({
          kode: a.code, nama: a.name,
          ...Object.fromEntries(fields.map(f => [f, `${(a as any)[f] ?? ''} → ${perubahan[f]}`]))
        })),
        lainnya: berubah.length > 100 ? berubah.length - 100 : undefined,
        token_konfirmasi: token,
        konfirmasi_yang_harus_diketik: `UBAH ${berubah.length} ASET`,
        catatan: 'Tampilkan daftar ini ke pengguna. Jalankan hanya bila pengguna mengetik konfirmasi persis.'
      }
    }

    if (args.aksi !== 'jalankan') throw new ToolError('aksi harus pratinjau atau jalankan.')
    const payload = decodeToken<MassalPayload>(args.token_konfirmasi, 'massal')
    const item = payload ? rencana.get(payload.j) : undefined
    if (!payload || !item || payload.u !== ctx.user.username || item.hash !== payload.h) {
      throw new ToolError('token_konfirmasi tidak valid atau kedaluwarsa (10 menit). Buat pratinjau ulang.')
    }
    const harus = `UBAH ${item.ids.length} ASET`
    if (String(args.konfirmasi || '').trim().toUpperCase() !== harus) throw new ToolError(`Konfirmasi tidak cocok. Pengguna harus mengetik persis: ${harus}`)
    rencana.delete(payload.j)
    const cadangan = await saveStateBackup(await readData(), `sebelum-mcp-massal-${ctx.user.username}`)
    const berhasil: string[] = []
    const gagal: Array<{ aset: string; pesan: string }> = []
    for (const id of item.ids) {
      try {
        const saved = await api<any>(ctx, 'PUT', `/api/assets/${encodeURIComponent(id)}`, item.perubahan)
        berhasil.push(saved.code)
      } catch (error: any) {
        gagal.push({ aset: id, pesan: error?.message || String(error) })
      }
    }
    return { aksi: 'aksi massal selesai', berhasil: berhasil.length, gagal, kode_berhasil: berhasil, cadangan_sebelum: cadangan }
  }
}

export const toolsData: ToolDefinition[] = [toolUnggah, toolEkspor, toolMassal]

