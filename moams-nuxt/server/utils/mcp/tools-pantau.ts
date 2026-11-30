// Tool MCP tahap 2: Monitoring (baca) dan Laporan Kecelakaan Kapal.
import { BATAS, JENIS_KEJADIAN, SUMBER, VARIABEL, ZONA_WAKTU } from '~~/shared/insiden'
import {
  api, paginate, tanggalValid, text, ToolError, ukuranHalaman, wajibAkses, wajibKonfirmasi,
  type ToolContext, type ToolDefinition
} from './bantu'
import { buatTautanUnduh } from './tautan'

// ---------- Monitoring ----------

/**
 * Perkecil respons monitoring agar hemat token: deret per jam/per record panjang
 * diringkas menjadi jumlah, kecuali `rinci` diminta.
 */
function ringkasJson(value: any, rinci: boolean, depth = 0): any {
  if (Array.isArray(value)) {
    const batas = rinci ? 200 : 30
    const primitif = value.every(item => item === null || typeof item !== 'object')
    if (depth > 0 && value.length > batas) {
      return primitif ? { jumlah: value.length, contoh: value.slice(-5) } : { jumlah: value.length, terakhir: ringkasJson(value.at(-1), rinci, depth + 1) }
    }
    return value.map(item => ringkasJson(item, rinci, depth + 1))
  }
  if (value && typeof value === 'object') {
    if (depth > 6) return '…'
    const out: Record<string, any> = {}
    for (const [key, item] of Object.entries(value)) {
      if (!rinci && /^(hours|hourly|records|points|trajectory|series|raw|buckets|jam)$/i.test(key) && Array.isArray(item) && item.length > 6) {
        out[key] = { jumlah: item.length, ringkasan_terakhir: ringkasJson(item.slice(-3), rinci, depth + 1) }
        continue
      }
      out[key] = ringkasJson(item, rinci, depth + 1)
    }
    return out
  }
  return value
}

/** Saring daftar stasiun/aset di dalam respons berdasarkan teks (nama/kode). */
function saringTeks(value: any, q: string): any {
  if (!q) return value
  const lower = q.toLowerCase()
  if (Array.isArray(value) && value.length && typeof value[0] === 'object') {
    return value.filter(item => JSON.stringify(item).toLowerCase().includes(lower))
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, Array.isArray(item) ? saringTeks(item, q) : item]))
  }
  return value
}

const SISTEM: Record<string, (args: any) => string> = {
  ringkasan: () => '/api/monitoring',
  vaws: args => `/api/vaws/performance${args.tanggal ? `?date=${args.tanggal}` : ''}`,
  vaws_posisi: () => '/api/vaws/latest',
  maws: args => `/api/maws/stations${args.tanggal ? `?date=${args.tanggal}` : ''}`,
  aws_maritim: args => `/api/aws-maritim/performance${args.tanggal ? `?date=${args.tanggal}` : ''}`,
  xband: args => `/api/xband/performance${args.tanggal ? `?date=${args.tanggal}` : ''}`,
  hf_radar: args => `/api/hf-radar/ketersediaan${args.tanggal ? `?date=${args.tanggal}` : ''}`,
  terdekat: (args) => {
    const query = new URLSearchParams({ lat: String(args.lintang), lon: String(args.bujur), limit: String(args.jumlah || 10), windowHours: String(args.jendela_jam || 3) })
    if (args.waktu) query.set('time', String(args.waktu))
    return `/api/nearest?${query}`
  }
}

const toolMonitoring: ToolDefinition = {
  name: 'moams_monitoring',
  title: 'Data monitoring',
  description: 'Data monitoring aloptama (hanya baca). sistem: ringkasan (status semua stasiun dari API monitoring), vaws (performa 24 jam per kapal), vaws_posisi (posisi terakhir kapal), maws (stasiun MAWS hari ini/tanggal), aws_maritim, xband (performa X-Band dari API monitoring), hf_radar (ketersediaan berkas Array & Monopoles versi lama, bawaan kemarin; status lengkap HF & X-Band per lokasi ada di moams_radar), terdekat (aloptama terdekat dari lintang/bujur, opsional waktu ISO, jendela_jam ≤12, jumlah ≤25). tanggal = YYYY-MM-DD (maks ±30 hari ke belakang). q menyaring stasiun berdasarkan nama/kode. Deret per jam diringkas kecuali rinci=true.',
  inputSchema: {
    type: 'object',
    properties: {
      sistem: { type: 'string', enum: Object.keys(SISTEM) },
      tanggal: { type: 'string' },
      q: { type: 'string' },
      rinci: { type: 'boolean' },
      lintang: { type: 'number' }, bujur: { type: 'number' }, waktu: { type: 'string' },
      jendela_jam: { type: 'integer', minimum: 1, maximum: 12 }, jumlah: { type: 'integer', minimum: 1, maximum: 25 }
    },
    required: ['sistem']
  },
  annotations: { readOnlyHint: true },
  akses: 'baca',
  async run(ctx, args) {
    const path = SISTEM[args.sistem]
    if (!path) throw new ToolError('sistem tidak dikenal.')
    if (args.tanggal) tanggalValid(args.tanggal, 'tanggal')
    if (args.sistem === 'terdekat' && (!Number.isFinite(Number(args.lintang)) || !Number.isFinite(Number(args.bujur)))) {
      throw new ToolError('sistem terdekat butuh lintang dan bujur (desimal).')
    }
    const hasil = await api<any>(ctx, 'GET', path(args))
    const ringkas = ringkasJson(saringTeks(hasil, String(args.q || '')), Boolean(args.rinci))
    const json = JSON.stringify(ringkas)
    if (json.length > 120_000) {
      return { peringatan: 'Data terlalu besar; persempit dengan q (nama/kode stasiun) atau tanpa rinci.', ukuran_karakter: json.length, potongan_awal: json.slice(0, 20_000) }
    }
    return ringkas
  }
}

// ---------- Laporan Kecelakaan Kapal ----------

function kasusRingkas(ctx: ToolContext, kasus: any) {
  return {
    id: kasus.id,
    nomor: kasus.nomor,
    judul: kasus.judul,
    jenis: kasus.jenis,
    kapal: kasus.namaKapal || undefined,
    waktu: `${kasus.waktuInput?.tanggal} ${kasus.waktuInput?.jam} ${ZONA_WAKTU.find(z => z.value === kasus.waktuInput?.zona)?.short || kasus.waktuInput?.zona}`,
    waktu_utc: kasus.waktuUtc,
    koordinat: [kasus.latitude, kasus.longitude],
    lokasi: kasus.deskripsiLokasi || undefined,
    arsip: kasus.arsip || undefined,
    url: `${ctx.base}/reports/kecelakaan-kapal/${kasus.id}`
  }
}

async function kasusById(ctx: ToolContext, ref: unknown) {
  const key = String(ref || '').trim()
  if (!key) throw new ToolError('Sebutkan kasus (id atau nomor kasus).')
  const daftar = await api<any>(ctx, 'GET', '/api/insiden')
  const list: any[] = daftar.kasus || daftar || []
  const found = list.find(item => item.id === key) || list.find(item => String(item.nomor).toLowerCase() === key.toLowerCase())
  if (!found) throw new ToolError(`Kasus "${key}" tidak ditemukan.`)
  return api<any>(ctx, 'GET', `/api/insiden/${encodeURIComponent(found.id)}`)
}

/** WIB/WITA/WIT/UTC (atau nama zona IANA) → nilai zona MOAMS. */
function zonaDari(value: unknown) {
  const teks = String(value || '').trim()
  const found = ZONA_WAKTU.find(z => z.value === teks || z.short.toUpperCase() === teks.toUpperCase())
  if (!found) throw new ToolError(`Zona waktu "${teks}" tidak dikenal; pakai WIB, WITA, WIT, atau UTC.`)
  return found.value
}

function isianKasus(args: any, dasar: any = {}) {
  return {
    judul: args.judul ?? dasar.judul,
    jenis: args.jenis ?? dasar.jenis,
    namaKapal: args.nama_kapal ?? dasar.namaKapal,
    referensi: args.referensi ?? dasar.referensi,
    deskripsiLokasi: args.deskripsi_lokasi ?? dasar.deskripsiLokasi,
    catatan: args.catatan ?? dasar.catatan,
    waktuInput: {
      tanggal: args.tanggal ?? dasar.waktuInput?.tanggal,
      jam: args.jam ?? dasar.waktuInput?.jam,
      zona: args.zona ? zonaDari(args.zona) : (dasar.waktuInput?.zona || 'Asia/Jakarta')
    },
    koordinat: args.koordinat ?? dasar.koordinatInput,
    jendelaSebelumJam: args.jendela_sebelum_jam ?? dasar.jendelaSebelumJam ?? BATAS.jendelaBawaanJam,
    jendelaSesudahJam: args.jendela_sesudah_jam ?? dasar.jendelaSesudahJam ?? BATAS.jendelaBawaanJam,
    radiusKm: args.radius_km ?? dasar.radiusKm ?? BATAS.radiusBawaanKm,
    unitAngin: args.unit_angin ?? dasar.unitAngin ?? 'knot',
    sumber: args.sumber ?? dasar.sumber ?? SUMBER.filter(s => s.aktif).map(s => s.kode),
    variabel: args.variabel ?? dasar.variabel ?? VARIABEL.filter(v => v.bawaan).map(v => v.kode)
  }
}

const toolLaporanKapal: ToolDefinition = {
  name: 'moams_laporan_kapal',
  title: 'Laporan Kecelakaan Kapal',
  description: 'Analisis cuaca maritim untuk kecelakaan kapal (laporan DOCX). Alur: buat kasus → jalankan (analisis data aloptama/satelit, ±1–3 menit) → status_run sampai selesai → buat_laporan (DOCX DRAFT, narasi otomatis; bisa disertai narasi/isian) → tautan_unduh → sahkan_final. aksi: referensi (pilihan jenis, sumber, variabel, batas), daftar (q, arsip), detail (kasus; run & versi laporan), buat / ubah (judul, jenis, tanggal YYYY-MM-DD, jam HH:MM, zona WIB/WITA/WIT/UTC, koordinat teks bebas mis. "-6.12, 105.83" atau "6°7\'S 105°50\'E", nama_kapal, referensi, deskripsi_lokasi, catatan, radius_km, jendela_sebelum_jam, jendela_sesudah_jam, unit_angin ms/knot, sumber[], variabel[]), arsipkan, jalankan (kasus), status_run (run), narasi (run: narasi & isian bawaan/draft), buat_laporan (run; opsional narasi {kunci: [paragraf]}, isian, catatan_analis), tautan_unduh (laporan: id versi; berlaku 60 menit tanpa login), sahkan_final (laporan; catatan), hapus (kasus + konfirmasi = nomor kasus; khusus Superadmin akses PENUH). Minta persetujuan pengguna sebelum buat/ubah/sahkan/hapus.',
  inputSchema: {
    type: 'object',
    properties: {
      aksi: { type: 'string', enum: ['referensi', 'daftar', 'detail', 'buat', 'ubah', 'arsipkan', 'jalankan', 'status_run', 'narasi', 'buat_laporan', 'tautan_unduh', 'sahkan_final', 'hapus'] },
      kasus: { type: 'string', description: 'Id atau nomor kasus' },
      run: { type: 'string', description: 'Id run analisis' },
      laporan: { type: 'string', description: 'Id versi laporan' },
      q: { type: 'string' }, arsip: { type: 'boolean' },
      halaman: { type: 'integer', minimum: 1 }, per_halaman: { type: 'integer', minimum: 1, maximum: 100 },
      judul: { type: 'string' }, jenis: { type: 'string' }, tanggal: { type: 'string' }, jam: { type: 'string' },
      zona: { type: 'string', enum: ['WIB', 'WITA', 'WIT', 'UTC'] }, koordinat: { type: 'string' },
      nama_kapal: { type: 'string' }, referensi: { type: 'string' }, deskripsi_lokasi: { type: 'string' }, catatan: { type: 'string' },
      radius_km: { type: 'number' }, jendela_sebelum_jam: { type: 'number' }, jendela_sesudah_jam: { type: 'number' },
      unit_angin: { type: 'string', enum: ['ms', 'knot'] },
      sumber: { type: 'array', items: { type: 'string' } }, variabel: { type: 'array', items: { type: 'string' } },
      narasi: { type: 'object', additionalProperties: { type: 'array', items: { type: 'string' } } },
      isian: { type: 'object', additionalProperties: { type: 'string' } },
      catatan_analis: { type: 'string' },
      konfirmasi: { type: 'string' }
    },
    required: ['aksi']
  },
  annotations: { readOnlyHint: false, destructiveHint: true },
  akses: 'baca',
  async run(ctx, args) {
    switch (args.aksi) {
      case 'referensi':
        return {
          jenis_kejadian: JENIS_KEJADIAN,
          sumber: SUMBER.map(s => ({ kode: s.kode, nama: s.nama, aktif: s.aktif, keterangan: text(s.keterangan, 200), alasan_nonaktif: s.alasanNonaktif })),
          variabel: VARIABEL.map(v => ({ kode: v.kode, nama: v.nama, unit: v.unit, bawaan: v.bawaan })),
          batas: BATAS,
          zona: ['WIB', 'WITA', 'WIT', 'UTC']
        }
      case 'daftar': {
        const isi = await api<any>(ctx, 'GET', '/api/insiden')
        let list: any[] = isi.kasus || isi || []
        list = list.filter(item => Boolean(item.arsip) === Boolean(args.arsip))
        if (args.q) {
          const q = String(args.q).toLowerCase()
          list = list.filter(item => `${item.nomor} ${item.judul} ${item.namaKapal || ''} ${item.deskripsiLokasi || ''}`.toLowerCase().includes(q))
        }
        list.sort((a, b) => String(b.waktuUtc).localeCompare(String(a.waktuUtc)))
        const page = paginate(list, args.halaman, ukuranHalaman(args.per_halaman))
        return { total: page.total, halaman: page.halaman, jumlah_halaman: page.jumlah_halaman, kasus: page.items.map(item => kasusRingkas(ctx, item)) }
      }
      case 'detail': {
        const detail = await kasusById(ctx, args.kasus)
        return {
          ...kasusRingkas(ctx, detail.kasus),
          radius_km: detail.kasus.radiusKm, jendela_jam: [detail.kasus.jendelaSebelumJam, detail.kasus.jendelaSesudahJam],
          sumber: detail.kasus.sumber, variabel: detail.kasus.variabel, catatan: detail.kasus.catatan || undefined,
          run: (detail.run || []).slice(0, 10).map((run: any) => ({
            id: run.id, nomor: run.nomorRun, status: run.status, mulai: run.dimulai, selesai: run.selesai,
            sumber: (run.sumber || []).map((s: any) => `${s.sumber}: ${s.status}${s.jumlahDalamRadius ? ` (${s.jumlahDalamRadius} data, ${s.jumlahPlatform} platform)` : ''}${s.pesan ? ` — ${text(s.pesan, 120)}` : ''}`)
          })),
          laporan: (detail.laporan || []).map((lap: any) => ({ id: lap.id, versi: lap.versi, status: lap.status, run: lap.runId, dibuat: lap.dibuatPada, oleh: lap.dibuatOleh, berkas: lap.namaBerkas }))
        }
      }
      case 'buat':
      case 'ubah': {
        wajibAkses(ctx, 'tulis', `${args.aksi === 'buat' ? 'membuat' : 'mengubah'} kasus`)
        if (args.aksi === 'buat') {
          for (const field of ['judul', 'jenis', 'tanggal', 'jam', 'koordinat'] as const) {
            if (!args[field]) throw new ToolError(`${field} wajib diisi untuk kasus baru.`)
          }
          const hasil = await api<any>(ctx, 'POST', '/api/insiden', isianKasus(args))
          return { aksi: 'kasus dibuat', ...kasusRingkas(ctx, hasil.kasus), langkah_berikutnya: 'moams_laporan_kapal(aksi="jalankan", kasus)' }
        }
        const detail = await kasusById(ctx, args.kasus)
        const hasil = await api<any>(ctx, 'PUT', `/api/insiden/${encodeURIComponent(detail.kasus.id)}`, isianKasus(args, detail.kasus))
        return { aksi: 'kasus diubah', ...kasusRingkas(ctx, hasil.kasus), catatan: 'Jalankan ulang analisis agar laporan memakai parameter baru.' }
      }
      case 'arsipkan': {
        wajibAkses(ctx, 'tulis', 'mengarsipkan kasus')
        const detail = await kasusById(ctx, args.kasus)
        await api(ctx, 'PUT', `/api/insiden/${encodeURIComponent(detail.kasus.id)}`, { arsip: !detail.kasus.arsip })
        return { aksi: detail.kasus.arsip ? 'dibuka dari arsip' : 'diarsipkan', nomor: detail.kasus.nomor }
      }
      case 'jalankan': {
        wajibAkses(ctx, 'tulis', 'menjalankan analisis')
        const detail = await kasusById(ctx, args.kasus)
        const hasil = await api<any>(ctx, 'POST', `/api/insiden/${encodeURIComponent(detail.kasus.id)}/run`, {})
        return { aksi: 'analisis dimulai', run: hasil.run?.id, status: hasil.run?.status, langkah_berikutnya: 'Tunggu ±1–3 menit lalu moams_laporan_kapal(aksi="status_run", run).' }
      }
      case 'status_run': {
        if (!args.run) throw new ToolError('run wajib diisi.')
        const hasil = await api<any>(ctx, 'GET', `/api/insiden/run/${encodeURIComponent(args.run)}`)
        const run = hasil.run
        return {
          run: run.id, status: run.status, mulai: run.dimulai, selesai: run.selesai,
          sumber: (run.sumber || []).map((s: any) => ({ sumber: s.sumber, status: s.status, data_dalam_radius: s.jumlahDalamRadius, platform: s.jumlahPlatform, pesan: text(s.pesan, 160) || undefined })),
          ringkasan: hasil.hasil ? ringkasJson(hasil.hasil?.ringkasan || hasil.hasil?.summary || {}, false) : undefined,
          langkah_berikutnya: run.status === 'RUNNING' || run.status === 'QUEUED' ? 'Masih berjalan; cek lagi sebentar.' : 'moams_laporan_kapal(aksi="buat_laporan", run)'
        }
      }
      case 'narasi': {
        if (!args.run) throw new ToolError('run wajib diisi.')
        const hasil = await api<any>(ctx, 'GET', `/api/insiden/run/${encodeURIComponent(args.run)}/narasi`)
        const isi = hasil.draft || hasil.bawaan || {}
        return { sumber_isi: hasil.draft ? 'draft analis' : 'bawaan otomatis', narasi: isi.narasi, isian: isi.isian, catatan_analis: isi.catatanAnalis || undefined }
      }
      case 'buat_laporan': {
        wajibAkses(ctx, 'tulis', 'membuat laporan')
        if (!args.run) throw new ToolError('run wajib diisi.')
        const awal = await api<any>(ctx, 'GET', `/api/insiden/run/${encodeURIComponent(args.run)}/narasi`)
        const isi = { ...(awal.bawaan || {}), ...(awal.draft || {}) }
        const body = {
          ...isi,
          narasi: { ...(isi.narasi || {}), ...(args.narasi || {}) },
          isian: { ...(isi.isian || {}), ...(args.isian || {}) },
          catatanAnalis: args.catatan_analis ?? isi.catatanAnalis ?? '',
          namaAnalis: isi.namaAnalis || ctx.user.name || ctx.user.username
        }
        const hasil = await api<any>(ctx, 'POST', `/api/insiden/run/${encodeURIComponent(args.run)}/laporan`, body)
        const lap = hasil.laporan
        return {
          aksi: 'laporan DRAFT dibuat', laporan: lap.id, versi: lap.versi, status: lap.status, berkas: lap.namaBerkas,
          tautan_unduh: await buatTautanUnduh(ctx, 'LAPORAN_KAPAL', lap.id),
          catatan: 'Tautan berlaku 60 menit tanpa login. Periksa isinya, lalu sahkan_final bila sudah benar.'
        }
      }
      case 'tautan_unduh': {
        if (!args.laporan) throw new ToolError('laporan (id versi) wajib diisi; lihat aksi detail.')
        return { tautan_unduh: await buatTautanUnduh(ctx, 'LAPORAN_KAPAL', String(args.laporan)), berlaku: '60 menit' }
      }
      case 'sahkan_final': {
        wajibAkses(ctx, 'tulis', 'mengesahkan laporan')
        if (!args.laporan) throw new ToolError('laporan (id versi) wajib diisi.')
        const hasil = await api<any>(ctx, 'PUT', `/api/insiden/laporan/${encodeURIComponent(args.laporan)}`, { status: 'FINAL', catatan: args.catatan || '' })
        return { aksi: 'disahkan FINAL', laporan: hasil.laporan?.id, versi: hasil.laporan?.versi, tautan_unduh: await buatTautanUnduh(ctx, 'LAPORAN_KAPAL', hasil.laporan?.id || args.laporan) }
      }
      case 'hapus': {
        wajibAkses(ctx, 'hapus', 'menghapus kasus')
        const detail = await kasusById(ctx, args.kasus)
        wajibKonfirmasi(args.konfirmasi, detail.kasus.nomor, 'nomor kasus')
        await api(ctx, 'DELETE', `/api/insiden/${encodeURIComponent(detail.kasus.id)}`)
        return { aksi: 'kasus dihapus', nomor: detail.kasus.nomor }
      }
      default:
        throw new ToolError('aksi tidak dikenal.')
    }
  }
}

export const toolsPantau: ToolDefinition[] = [toolMonitoring, toolLaporanKapal]
