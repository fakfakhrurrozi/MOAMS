import { readdir, readFile, stat } from 'node:fs/promises'
import { statfs } from 'node:fs/promises'
import path from 'node:path'
import { requireSuperadmin } from '../../utils/auth'
import { bacaManifest, panggilLayanan, satelitDir } from '../../utils/satelit'

async function ukuranFolder(dir: string): Promise<number> {
  let total = 0
  let isi
  try {
    isi = await readdir(dir, { withFileTypes: true })
  } catch {
    return 0
  }
  for (const e of isi) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) total += await ukuranFolder(p)
    else if (e.isFile()) total += (await stat(p)).size
  }
  return total
}

let cacheDisk: { at: number; nilai: any } | null = null

async function pemakaianDisk(akar: string) {
  if (cacheDisk && Date.now() - cacheDisk.at < 10 * 60 * 1000) return cacheDisk.nilai
  const mb = (b: number) => Math.round(b / 1e5) / 10
  const perProduk: Record<string, number> = {}
  for (const kode of ['sst', 'ssh', 'sla', 'chl', 'olr']) perProduk[kode] = mb(await ukuranFolder(path.join(akar, 'produk', kode)))
  const kerja = mb(await ukuranFolder(path.join(akar, 'kerja')) + await ukuranFolder(path.join(akar, 'raw')))
  const klimatologi = mb(await ukuranFolder(path.join(akar, 'klimatologi')))
  let sisaGb: number | null = null
  try {
    const fs = await statfs(akar)
    sisaGb = Math.round((fs.bavail * fs.bsize) / 1e8) / 10
  } catch { /* folder belum ada */ }
  const nilai = {
    total_mb: Math.round((Object.values(perProduk).reduce((a, b) => a + b, 0) + kerja + klimatologi) * 10) / 10,
    per_produk: perProduk,
    kerja_mb: kerja,
    klimatologi_mb: klimatologi,
    sisa_gb: sisaGb
  }
  cacheDisk = { at: Date.now(), nilai }
  return nilai
}

async function runTerakhir(akar: string, batas = 30) {
  let berkas: string[] = []
  try {
    berkas = (await readdir(path.join(akar, 'runs'))).filter(f => f.endsWith('.jsonl')).sort().reverse()
  } catch {
    return []
  }
  const hasil: any[] = []
  for (const f of berkas) {
    const baris = (await readFile(path.join(akar, 'runs', f), 'utf8')).trim().split('\n').reverse()
    for (const b of baris) {
      try { hasil.push(JSON.parse(b)) } catch { /* baris rusak */ }
      if (hasil.length >= batas) return hasil
    }
  }
  return hasil
}

/** API-14: status pipeline untuk panel admin. */
export default defineEventHandler(async (event) => {
  await requireSuperadmin(event)
  const akar = satelitDir(event)
  const [manifest, layanan, runs, disk] = await Promise.all([
    bacaManifest(event),
    panggilLayanan(event, '/status', { timeout: 3000 }),
    runTerakhir(akar),
    pemakaianDisk(akar)
  ])
  const kesehatan = layanan.ok ? await panggilLayanan(event, '/kesehatan', { timeout: 3000 }) : null
  setHeader(event, 'Cache-Control', 'no-store')
  return {
    layanan: {
      tersedia: layanan.ok,
      galat: layanan.ok ? null : layanan.galat,
      versi: kesehatan?.data?.versi || null,
      sumber: kesehatan?.data?.sumber || null,
      kredensial: kesehatan?.data?.kredensial || null,
      job_berjalan: layanan.data?.job_berjalan || null
    },
    manifest_dibuat: manifest?.dibuat || null,
    sintetis: manifest?.sintetis || false,
    produk: Object.values(manifest?.produk || {}).map((p: any) => ({
      kode: p.kode,
      nama: p.nama,
      kondisi: p.status.kondisi,
      pesan: p.status.pesan,
      data_terakhir: p.harian.akhir,
      bulan_terakhir: p.bulanan.akhir,
      terakhir_sukses: p.status.terakhir_sukses,
      terakhir_dicoba: p.status.terakhir_dicoba
    })),
    runs,
    disk
  }
})
