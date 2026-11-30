import { createHash } from 'node:crypto'
import { PIPELINE_VERSION, normalisasiSumber } from '../../shared/insiden'
import {
  bacaHasilRun, catatAudit, hapusBerkasKasus, idBaru, insidenStore, simpanBerkasLaporan, type IsiLaporan, type VersiLaporan
} from './insiden-store'

/**
 * Laporan dibuat dari Template_Analysis.docx oleh layanan analisis Python
 * (folder layanan-analisis). Alurnya:
 *  1. MOAMS meminta narasi bawaan (dihitung dari hasil run) lalu analis
 *     mengeditnya di website; editan disimpan sebagai draft per run.
 *  2. "Buat DOCX" membuat versi baru berstatus DRAFT dari narasi tersebut.
 *  3. "Sahkan FINAL" membuat ulang berkas versi itu dengan tanda FINAL lalu
 *     menguncinya. Perubahan setelah FINAL berarti versi baru.
 */
export function urlLayanan() {
  return String(useRuntimeConfig().insidenServiceUrl).replace(/\/$/, '')
}

export async function cekLayanan(): Promise<any> {
  try {
    const hasil: any = await $fetch<any>(`${urlLayanan()}/kesehatan`, { signal: AbortSignal.timeout(4000) })
    return { siap: Boolean(hasil?.ok), versi: hasil?.versi || null, copernicus: Boolean(hasil?.copernicus), pesan: '' }
  } catch {
    return { siap: false, versi: null, copernicus: false, pesan: 'Layanan analisis (grafik dan DOCX) belum berjalan.' }
  }
}

async function konteksRun(runId: string) {
  const isi = await insidenStore.read()
  const run = isi.run.find(item => item.id === runId)
  if (!run) throw createError({ statusCode: 404, statusMessage: 'Run tidak ditemukan' })
  if (run.status !== 'SUCCEEDED' && run.status !== 'PARTIAL') {
    throw createError({ statusCode: 409, statusMessage: 'Laporan hanya dapat dibuat dari run yang sudah selesai.' })
  }
  const tersimpan = isi.kasus.find(item => item.id === run.kasusId)
  if (!tersimpan) throw createError({ statusCode: 404, statusMessage: 'Kasus tidak ditemukan' })
  // Kasus lama bisa punya zona tampilan berbeda; laporan selalu memakai zona waktu kejadian.
  // Sumber AWS Maritim pada kasus lama sudah menjadi bagian sumber MAWS.
  const kasus = { ...tersimpan, sumber: normalisasiSumber(tersimpan.sumber), zonaTampilan: tersimpan.waktuInput?.zona || tersimpan.zonaTampilan }
  const hasil = await bacaHasilRun(run.id)
  if (!hasil) throw createError({ statusCode: 410, statusMessage: 'Hasil run tidak ditemukan di penyimpanan.' })
  return { run, kasus, hasil }
}

function galatLayanan(error: any): never {
  console.error('[insiden] layanan analisis', error?.statusCode || '', error?.message || error)
  throw createError({
    statusCode: 502,
    statusMessage: error?.statusCode ? 'Layanan analisis gagal memproses laporan.' : 'Layanan analisis (grafik dan DOCX) tidak dapat dihubungi.'
  })
}

/** Membersihkan isi kiriman editor: hanya bagian dan isian yang dikenal, panjang dibatasi. */
export function bersihkanIsi(body: any, namaBawaan: string): IsiLaporan {
  const narasi: Record<string, string[]> = {}
  for (const [kunci, nilai] of Object.entries(body?.narasi || {})) {
    if (!/^[a-z_]{2,30}$/.test(kunci) || !Array.isArray(nilai)) continue
    narasi[kunci] = (nilai as unknown[]).map(v => String(v ?? '').trim().slice(0, 3000)).filter(Boolean).slice(0, 20)
  }
  const isian: Record<string, string> = {}
  for (const [kunci, nilai] of Object.entries(body?.isian || {})) {
    if (/^[A-Za-z_]{2,40}$/.test(kunci)) isian[kunci] = String(nilai ?? '').trim().slice(0, 300)
  }
  const menit = Number(body?.waktuAcuanMenit)
  // Pilihan aloptama yang diplot/dinarasikan, per sumber (kosong = otomatis terdekat).
  const pilihan: Record<string, string[]> = {}
  for (const sumber of ['VAWS', 'MAWS', 'SAT_SWH', 'SAT_ANGIN', 'HF_RADAR_ARRAY', 'HF_RADAR_MONOPOLES', 'XBAND']) {
    // Pilihan AWS Maritim (sebelum digabung ke MAWS) ikut menjadi pilihan MAWS.
    const kunci = sumber === 'MAWS' ? ['MAWS', 'AWS_MARITIM'] : [sumber]
    if (!kunci.some(k => Array.isArray(body?.pilihan?.[k]))) continue
    // Daftar kosong disimpan apa adanya: analis sengaja tidak memakai aloptama sumber ini.
    const daftar = kunci.flatMap(k => Array.isArray(body?.pilihan?.[k]) ? body.pilihan[k] : [])
    pilihan[sumber] = [...new Set(daftar.map((v: unknown) => String(v).slice(0, 120)))].slice(0, 10)
  }
  return {
    narasi,
    isian,
    namaAnalis: String(body?.namaAnalis || namaBawaan).trim().slice(0, 120),
    catatanAnalis: String(body?.catatanAnalis || '').trim().slice(0, 4000),
    waktuAcuanMenit: Number.isFinite(menit) && menit >= 10 && menit <= 360 ? Math.round(menit) : 60,
    pilihan
  }
}

/**
 * Narasi bawaan dari hasil run, ditambah draft editan bila sudah pernah disimpan.
 * `baru` dipakai editor saat analis mengganti aloptama atau waktu acuan, sebelum disimpan.
 */
export async function ambilNarasi(runId: string, namaAnalis: string, baru?: { pilihan: Record<string, string[]>; waktuAcuanMenit: number }) {
  const { kasus, hasil } = await konteksRun(runId)
  const isi = await insidenStore.read()
  const draft = isi.narasiDraft?.[runId] || null
  let bawaan: any
  try {
    bawaan = await $fetch<any>(`${urlLayanan()}/laporan/isian`, {
      method: 'POST',
      body: {
        kasus, hasil,
        laporan: {
          dibuatPada: new Date().toISOString(),
          namaAnalis: draft?.namaAnalis || namaAnalis,
          waktuAcuanMenit: baru?.waktuAcuanMenit ?? draft?.waktuAcuanMenit ?? 60,
          pilihan: baru?.pilihan ?? draft?.pilihan ?? {}
        }
      },
      signal: AbortSignal.timeout(60_000)
    })
  } catch (error) {
    galatLayanan(error)
  }
  return { bawaan, draft, sumber: kasus.sumber }
}

/** Gambar laporan yang sama persis dengan DOCX, untuk pratinjau di website. */
export async function pratinjauPlot(runId: string, isiLaporan: IsiLaporan) {
  const { kasus, hasil } = await konteksRun(runId)
  try {
    return await $fetch<any>(`${urlLayanan()}/laporan/plot`, {
      method: 'POST',
      body: { kasus, hasil, laporan: { ...isiLaporan, dibuatPada: new Date().toISOString() } },
      signal: AbortSignal.timeout(180_000)
    })
  } catch (error) {
    galatLayanan(error)
  }
}

export async function simpanDraftNarasi(runId: string, isiLaporan: IsiLaporan, username: string) {
  await konteksRun(runId)
  await insidenStore.update((isi) => {
    isi.narasiDraft ||= {}
    isi.narasiDraft[runId] = { ...isiLaporan, diubahOleh: username, diubahPada: new Date().toISOString() }
  })
}

async function renderDocx(kasus: any, run: any, hasil: any, laporan: Record<string, any>) {
  try {
    const berkas = await $fetch<ArrayBuffer>(`${urlLayanan()}/laporan/docx`, {
      method: 'POST',
      body: {
        kasus,
        run: { id: run.id, nomorRun: run.nomorRun, dijalankanOleh: run.dijalankanOleh, dimulai: run.dimulai, selesai: run.selesai },
        hasil,
        laporan
      },
      responseType: 'arrayBuffer',
      signal: AbortSignal.timeout(240_000)
    })
    const buffer = Buffer.from(berkas)
    // DOCX adalah ZIP; tanda "PK" memastikan yang diterima memang berkas, bukan pesan galat.
    if (buffer.length < 1000 || buffer.subarray(0, 2).toString() !== 'PK') {
      throw createError({ statusCode: 502, statusMessage: 'Berkas laporan dari layanan analisis tidak valid.' })
    }
    return buffer
  } catch (error: any) {
    if (error?.statusMessage === 'Berkas laporan dari layanan analisis tidak valid.') throw error
    galatLayanan(error)
  }
}

export async function buatLaporan(runId: string, user: { username: string; name?: string }, isiLaporan: IsiLaporan) {
  const { run, kasus, hasil } = await konteksRun(runId)
  const isi = await insidenStore.read()
  const versi = isi.laporan.filter(item => item.kasusId === kasus.id).length + 1
  const dibuatPada = new Date().toISOString()
  const buffer = await renderDocx(kasus, run, hasil, {
    ...isiLaporan, versi, status: 'DRAFT', dibuatPada, dibuatOleh: user.username, pipelineVersion: PIPELINE_VERSION
  })
  const id = idBaru()
  const namaBerkas = `${kasus.nomor}-v${versi}-${id.slice(0, 8)}.docx`
  await simpanBerkasLaporan(namaBerkas, buffer)

  let laporan!: VersiLaporan
  await insidenStore.update((data) => {
    laporan = {
      id, kasusId: kasus.id, runId: run.id, versi, status: 'DRAFT', namaBerkas,
      ukuran: buffer.length,
      sha256: createHash('sha256').update(buffer).digest('hex'),
      generatorVersion: PIPELINE_VERSION,
      catatanAnalis: isiLaporan.catatanAnalis,
      dibuatOleh: user.username,
      dibuatPada,
      riwayatStatus: [{ status: 'DRAFT', oleh: user.username, pada: dibuatPada }],
      isi: isiLaporan
    }
    data.laporan.push(laporan)
    data.narasiDraft ||= {}
    data.narasiDraft[run.id] = { ...isiLaporan, diubahOleh: user.username, diubahPada: dibuatPada }
    catatAudit(data, { oleh: user.username, aksi: 'LAPORAN_DIBUAT', target: kasus.id, detail: { laporanId: id, versi, runId: run.id } })
  })
  return laporan
}

/** Mengesahkan versi: berkasnya dibuat ulang dengan tanda FINAL dari narasi yang sama, lalu dikunci. */
export async function sahkanFinal(laporanId: string, username: string, catatan: string) {
  const isi = await insidenStore.read()
  const lama = isi.laporan.find(item => item.id === laporanId)
  if (!lama) throw createError({ statusCode: 404, statusMessage: 'Laporan tidak ditemukan' })
  if (lama.status === 'FINAL') throw createError({ statusCode: 409, statusMessage: 'Laporan sudah FINAL; buat versi baru untuk perubahan.' })
  const { run, kasus, hasil } = await konteksRun(lama.runId)
  const disahkanPada = new Date().toISOString()
  const buffer = await renderDocx(kasus, run, hasil, {
    ...(lama.isi || { narasi: {}, isian: {}, namaAnalis: username, catatanAnalis: lama.catatanAnalis, waktuAcuanMenit: 60 }),
    versi: lama.versi, status: 'FINAL', dibuatPada: disahkanPada, dibuatOleh: username, pipelineVersion: PIPELINE_VERSION
  })
  const namaBerkas = `${kasus.nomor}-v${lama.versi}-FINAL-${lama.id.slice(0, 8)}.docx`
  await simpanBerkasLaporan(namaBerkas, buffer)
  let hasilAkhir!: VersiLaporan
  await insidenStore.update((data) => {
    const laporan = data.laporan.find(item => item.id === laporanId)!
    if (laporan.status === 'FINAL') throw createError({ statusCode: 409, statusMessage: 'Laporan sudah FINAL.' })
    laporan.status = 'FINAL'
    laporan.namaBerkas = namaBerkas
    laporan.ukuran = buffer.length
    laporan.sha256 = createHash('sha256').update(buffer).digest('hex')
    laporan.riwayatStatus.push({ status: 'FINAL', oleh: username, pada: disahkanPada, ...(catatan ? { catatan } : {}) })
    catatAudit(data, { oleh: username, aksi: 'LAPORAN_FINAL', target: laporan.kasusId, detail: { laporanId, versi: laporan.versi } })
    hasilAkhir = laporan
  })
  // Berkas draft versi ini sudah digantikan berkas FINAL; tidak ada catatan yang menunjuk ke sana lagi.
  if (lama.namaBerkas !== namaBerkas) await hapusBerkasKasus([], [lama.namaBerkas])
  return hasilAkhir
}
