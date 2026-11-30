// Tool MCP tambahan agar seluruh fitur MOAMS tercakup: Monitoring Radar (HF & X-Band),
// Produk Satelit, alarm sistem, visualisasi aset, serta hapus aset/kalibrasi.
import { ringkasLokasi, ringkasJaringan, LABEL_STATUS_LOKASI, NAMA_JARINGAN } from '~~/shared/radar-ringkasan'
import { KODE_PRODUK } from '~~/shared/satelit'
import { api, resolveAsset, tanggalValid, ToolError, wajibAkses, wajibKonfirmasi, type ToolContext, type ToolDefinition } from './bantu'

// ---------- Monitoring Radar ----------

const toolRadar: ToolDefinition = {
  name: 'moams_radar',
  title: 'Monitoring Radar (HF & X-Band)',
  description: 'Monitoring Radar per hari UTC (hanya baca): HF Radar Array, HF Radar Monopoles, dan X-Band. aksi: ringkasan (status tiap lokasi radar: Normal/Perlu dipantau/Bermasalah, persen efektif, berkas terakhir, daftar masalah dalam bahasa biasa, plus ringkasan per jaringan), seri (daftar produk/seri beserta ketersediaan; filter q nama lokasi/produk), berkas (penilaian setiap berkas untuk satu seri; wajib seri = id dari aksi seri). tanggal = YYYY-MM-DD (bawaan hari ini, maks 30 hari ke belakang). Bila hasil berisi menghitung=true, pemeriksaan sedang berjalan; coba lagi 1–2 menit kemudian. Untuk ketersediaan berkas HF Radar versi lama gunakan moams_monitoring sistem hf_radar; performa X-Band dari API monitoring = moams_monitoring sistem xband.',
  inputSchema: {
    type: 'object',
    properties: {
      aksi: { type: 'string', enum: ['ringkasan', 'seri', 'berkas'] },
      tanggal: { type: 'string' },
      seri: { type: 'string', description: 'Id seri (aksi berkas)' },
      jaringan: { type: 'string', enum: ['ARRAY', 'MONO', 'XBAND'] },
      q: { type: 'string' }
    },
    required: ['aksi']
  },
  annotations: { readOnlyHint: true },
  akses: 'baca',
  async run(ctx, args) {
    if (args.tanggal) tanggalValid(args.tanggal, 'tanggal')
    const query = new URLSearchParams()
    if (args.tanggal) query.set('date', String(args.tanggal))
    const url = `${ctx.base}/performance/radar${args.tanggal ? `?date=${args.tanggal}` : ''}`
    if (args.aksi === 'berkas') {
      if (!args.seri) throw new ToolError('aksi berkas butuh seri (id dari aksi seri).')
      query.set('seri', String(args.seri))
      const hasil = await api<any>(ctx, 'GET', `/api/radar/monitoring?${query}`)
      if (hasil.menghitung) return { ...hasil, pesan: 'Pemeriksaan hari ini sedang berjalan; coba lagi 1–2 menit lagi.' }
      const berkas = Array.isArray(hasil.berkas) ? hasil.berkas : []
      return { tanggal: hasil.tanggal, seri: hasil.id, acuan: hasil.acuan, jumlah: berkas.length, berkas: berkas.slice(-150), url }
    }
    const hasil = await api<any>(ctx, 'GET', `/api/radar/monitoring?${query}`)
    if (hasil.menghitung && !Array.isArray(hasil.seri)) return { tanggal: hasil.tanggal, menghitung: true, pesan: 'Pemeriksaan hari ini baru dimulai; coba lagi 1–2 menit lagi.', url }
    let seri: any[] = Array.isArray(hasil.seri) ? hasil.seri : []
    if (args.jaringan) seri = seri.filter(s => s.jaringan === args.jaringan)
    const q = String(args.q || '').toLowerCase()
    if (args.aksi === 'seri') {
      const daftar = seri
        .filter(s => !q || `${s.lokasi} ${s.radar} ${s.produk} ${s.id}`.toLowerCase().includes(q))
        .map(s => ({
          id: s.id, jaringan: NAMA_JARINGAN[s.jaringan as keyof typeof NAMA_JARINGAN] || s.jaringan, radar: s.radar, lokasi: s.lokasi,
          produk: s.produk, kelompok: s.kelompok || undefined, tingkat: s.tingkat, status: s.status, jumlah_berkas: s.jumlahBerkas,
          berkas_kosong: s.berkasKosong, persen_berkas: s.persenBerkas, persen_efektif: s.persenEfektif, berkas_terakhir_utc: s.terakhirBerkas,
          pesan: s.pesan || undefined
        }))
      return { tanggal: hasil.tanggal, menghitung: hasil.menghitung || undefined, jumlah: daftar.length, seri: daftar, url }
    }
    if (args.aksi !== 'ringkasan') throw new ToolError('aksi harus ringkasan, seri, atau berkas.')
    const lokasi = ringkasLokasi(seri)
      .filter(l => !q || `${l.lokasi} ${l.radar}`.toLowerCase().includes(q))
      .map(l => ({
        radar: l.radar, lokasi: l.lokasi, jaringan: NAMA_JARINGAN[l.jaringan], status: LABEL_STATUS_LOKASI[l.status],
        produk: l.produk, ok: l.ok, warning: l.warning, not_ok: l.notOk, offline: l.offline, berkas_kosong: l.berkasKosong,
        rata_efektif_persen: l.rataEfektif, rata_berkas_persen: l.rataBerkas, berkas_terakhir_utc: l.terakhirBerkas,
        pesan_server: l.pesanServer || undefined,
        masalah: l.masalah.map(m => ({ judul: m.judul, keterangan: m.keterangan, produk: m.produk.slice(0, 8) }))
      }))
    return {
      tanggal: hasil.tanggal,
      menghitung: hasil.menghitung || undefined,
      diperiksa_pada: hasil.dibuat || undefined,
      jaringan: ringkasJaringan(ringkasLokasi(seri)),
      lokasi,
      url
    }
  }
}

// ---------- Produk Satelit ----------

const toolSatelit: ToolDefinition = {
  name: 'moams_satelit',
  title: 'Produk Satelit',
  description: `Produk Satelit MOAMS (hanya baca): ${KODE_PRODUK.join(', ')} (SST, SSH, SLA, klorofil, OLR). aksi: katalog (produk yang tersedia beserta rentang waktu dan metadata), deret (time series rata-rata wilayah; produk wajib; skala bulanan (bawaan; opsional tahun) atau harian (tahun YYYY, atau bulan YYYY-MM)). Peta per tanggal dilihat lewat url halaman.`,
  inputSchema: {
    type: 'object',
    properties: {
      aksi: { type: 'string', enum: ['katalog', 'deret'] },
      produk: { type: 'string', enum: [...KODE_PRODUK] },
      skala: { type: 'string', enum: ['bulanan', 'harian'] },
      tahun: { type: 'integer', minimum: 1950, maximum: 2200 },
      bulan: { type: 'string', description: 'YYYY-MM (skala harian)' }
    },
    required: ['aksi']
  },
  annotations: { readOnlyHint: true },
  akses: 'baca',
  async run(ctx, args) {
    const url = `${ctx.base}/satelit`
    if (args.aksi === 'katalog') {
      const manifest = await api<any>(ctx, 'GET', '/api/satelit/manifest')
      const { berkas_base: _abaikan, ...isi } = manifest || {}
      return { ...isi, url }
    }
    if (args.aksi !== 'deret') throw new ToolError('aksi harus katalog atau deret.')
    if (!KODE_PRODUK.includes(args.produk)) throw new ToolError(`produk wajib salah satu: ${KODE_PRODUK.join(', ')}.`)
    if (args.bulan && !/^\d{4}-\d{2}$/.test(String(args.bulan))) throw new ToolError('bulan harus YYYY-MM.')
    const query = new URLSearchParams({ skala: args.skala === 'harian' ? 'harian' : 'bulanan' })
    if (args.tahun) query.set('tahun', String(args.tahun))
    if (args.bulan) query.set('bulan', String(args.bulan))
    const isi = await api<any>(ctx, 'GET', `/api/satelit/${args.produk}/timeseries?${query}`)
    const data = Array.isArray(isi?.data) ? isi.data : []
    return { ...isi, jumlah: data.length, data: data.slice(-400), url: `${url}?produk=${args.produk}` }
  }
}

// ---------- Alarm sistem dan visualisasi aset ----------

const toolAlarm: ToolDefinition = {
  name: 'moams_alarm',
  title: 'Alarm sistem & visualisasi aset',
  description: 'Hanya baca. aksi: alarm (peringatan sistem yang sedang aktif: API monitoring putus, radar/satelit gagal, data terlambat, dsb.), visual (agregat dashboard Visualisasi Aset: komposisi jenis/status/kondisi, sebaran wilayah/UPT, umur aset, maintenance & kalibrasi, suku cadang & portable).',
  inputSchema: {
    type: 'object',
    properties: { aksi: { type: 'string', enum: ['alarm', 'visual'] } },
    required: ['aksi']
  },
  annotations: { readOnlyHint: true },
  akses: 'baca',
  async run(ctx, args) {
    if (args.aksi === 'alarm') {
      const hasil = await api<any>(ctx, 'GET', '/api/alerts')
      return { ...(Array.isArray(hasil) ? { alarm: hasil } : hasil), url: `${ctx.base}/` }
    }
    if (args.aksi !== 'visual') throw new ToolError('aksi harus alarm atau visual.')
    return { ...(await api<any>(ctx, 'GET', '/api/dashboard/aset')), url: `${ctx.base}/dashboard/aset` }
  }
}

// ---------- Hapus permanen aset / kalibrasi ----------

async function kalibrasiDari(ctx: ToolContext, ref: unknown) {
  const key = String(ref || '').trim()
  if (!key) throw new ToolError('id kalibrasi wajib diisi (UUID atau CAL-YYYY-XXXXXX).')
  const list = await api<any[]>(ctx, 'GET', '/api/calibration')
  const found = list.find(item => item.id === key || String(item.displayId || '').toUpperCase() === key.toUpperCase())
  if (!found) throw new ToolError(`Kalibrasi ${key} tidak ditemukan.`)
  return found
}

const toolHapus: ToolDefinition = {
  name: 'moams_hapus',
  title: 'Hapus aset / kalibrasi',
  description: 'Hapus permanen (khusus Superadmin dengan akses PENUH). jenis: aset (aset beserta maintenance, kalibrasi, dokumen terkait; konfirmasi = kode aset) atau kalibrasi (id UUID atau CAL-YYYY-XXXXXX beserta lampirannya; konfirmasi = nomor CAL). Panggil dulu TANPA konfirmasi untuk melihat dampaknya, tampilkan ke pengguna, lalu minta pengguna sendiri mengetik konfirmasi. Bila cukup menonaktifkan aset, gunakan moams_nonaktifkan_aset.',
  inputSchema: {
    type: 'object',
    properties: {
      jenis: { type: 'string', enum: ['aset', 'kalibrasi'] },
      id: { type: 'string', description: 'Id/kode aset atau id/nomor kalibrasi' },
      konfirmasi: { type: 'string', description: 'Diketik ulang oleh pengguna' }
    },
    required: ['jenis', 'id']
  },
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
  akses: 'hapus',
  async run(ctx, args) {
    wajibAkses(ctx, 'hapus', 'menghapus data')
    if (args.jenis === 'aset') {
      const aset = await resolveAsset(ctx, args.id)
      if (!args.konfirmasi) {
        const dampak = await api<any>(ctx, 'GET', `/api/assets/${encodeURIComponent(aset.id)}/dampak-hapus`)
        return { pratinjau: true, kode: aset.code, nama: aset.name, dampak, langkah: `Minta pengguna mengetik kode aset ${aset.code} sebagai konfirmasi.` }
      }
      wajibKonfirmasi(args.konfirmasi, aset.code, 'kode aset')
      const hasil = await api<any>(ctx, 'DELETE', `/api/assets/${encodeURIComponent(aset.id)}?konfirmasi=${encodeURIComponent(aset.code)}`)
      return { aksi: 'aset dihapus', kode: aset.code, nama: aset.name, hasil }
    }
    if (args.jenis !== 'kalibrasi') throw new ToolError('jenis harus aset atau kalibrasi.')
    const item = await kalibrasiDari(ctx, args.id)
    const nomor = String(item.displayId || item.id)
    if (!args.konfirmasi) {
      return {
        pratinjau: true, nomor, aset: `${item.assetCode} ${item.assetName}`, tanggal: item.calibrationDate, sertifikat: item.certificateNumber,
        langkah: `Lampiran kalibrasi ikut terhapus. Minta pengguna mengetik ${nomor} sebagai konfirmasi.`
      }
    }
    wajibKonfirmasi(args.konfirmasi, nomor, 'nomor kalibrasi')
    await api<any>(ctx, 'DELETE', `/api/calibration/${encodeURIComponent(item.id)}`)
    return { aksi: 'kalibrasi dihapus', nomor, aset: item.assetCode }
  }
}

export const toolsCakupan: ToolDefinition[] = [toolRadar, toolSatelit, toolAlarm, toolHapus]
