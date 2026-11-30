import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, resolve } from 'node:path'
import type { KodeSumber, KodeVariabel, StatusLaporan, StatusRun, StatusSumber, UnitAngin } from '../../shared/insiden'
import { createSideStore } from './side-store'

/**
 * Penyimpanan Laporan Kecelakaan Kapal.
 *
 * - Kasus, ringkasan run, versi laporan, dan audit: side store `insiden`
 *   (PostgreSQL bila ada, berkas JSON bila tidak).
 * - Hasil lengkap satu run (rekaman observasi, statistik) dan berkas DOCX:
 *   folder `insidenDir`, karena ukurannya bisa ribuan rekaman per run.
 *
 * Run tidak pernah diubah setelah selesai. Mengubah parameter kasus berarti
 * menjalankan run baru; laporan menunjuk ke run tertentu.
 */

export interface KasusInsiden {
  id: string
  nomor: string
  judul: string
  jenis: string
  namaKapal: string
  referensi: string
  /** Contoh: ±1 NM dari dermaga 6 Pelabuhan Merak. Mengisi {Accident_Location_Desc} template. */
  deskripsiLokasi?: string
  catatan: string
  /** Input pengguna apa adanya, untuk ditampilkan ulang. */
  waktuInput: { tanggal: string; jam: string; zona: string }
  waktuUtc: string
  latitude: number
  longitude: number
  koordinatInput: string
  jendelaSebelumJam: number
  jendelaSesudahJam: number
  radiusKm: number
  zonaTampilan: string
  unitAngin: UnitAngin
  sumber: KodeSumber[]
  variabel: KodeVariabel[]
  arsip: boolean
  dibuatOleh: string
  dibuatPada: string
  diubahOleh: string
  diubahPada: string
}

export interface RingkasanSourceRun {
  sumber: KodeSumber
  status: StatusSumber
  pesan: string
  jumlahMentah: number
  jumlahDalamRadius: number
  jumlahPlatform: number
  durasiMs: number
}

export interface RunInsiden {
  id: string
  kasusId: string
  nomorRun: number
  status: StatusRun
  pipelineVersion: string
  /** Parameter kasus saat run dibuat; tidak berubah walau kasus diubah. */
  parameter: Record<string, any>
  sumber: RingkasanSourceRun[]
  dimulai: string
  selesai: string | null
  dijalankanOleh: string
}

export interface VersiLaporan {
  id: string
  kasusId: string
  runId: string
  versi: number
  status: StatusLaporan
  namaBerkas: string
  ukuran: number
  sha256: string
  generatorVersion: string
  catatanAnalis: string
  dibuatOleh: string
  dibuatPada: string
  riwayatStatus: Array<{ status: StatusLaporan; oleh: string; pada: string; catatan?: string }>
  /** Isi narasi yang dipakai membuat berkas ini; dipakai ulang saat disahkan FINAL. */
  isi?: IsiLaporan
}

export interface AuditInsiden {
  pada: string
  oleh: string
  aksi: string
  target: string
  detail?: Record<string, any>
}

/** Narasi dan isian laporan yang dapat diedit analis di website. */
export interface IsiLaporan {
  narasi: Record<string, string[]>
  isian: Record<string, string>
  namaAnalis: string
  catatanAnalis: string
  waktuAcuanMenit: number
  /** Aloptama yang diplot dan dinarasikan per sumber; kosong = otomatis yang terdekat. */
  pilihan?: Record<string, string[]>
}

interface IsiStore {
  kasus: KasusInsiden[]
  run: RunInsiden[]
  laporan: VersiLaporan[]
  audit: AuditInsiden[]
  nomorTerakhir: Record<string, number>
  /** Draft narasi per run, disimpan saat analis mengedit. */
  narasiDraft: Record<string, IsiLaporan & { diubahOleh: string; diubahPada: string }>
}

const store = createSideStore<IsiStore>('insiden', () => ({ kasus: [], run: [], laporan: [], audit: [], nomorTerakhir: {}, narasiDraft: {} }))

export const insidenStore = store
export const idBaru = () => randomUUID()

/**
 * Folder hasil run dan DOCX. Bila NUXT_INSIDEN_DIR tidak diisi tetapi folder
 * unggahan dokumen berupa path absolut (produksi: /home/bmkg_obs/apps/shared/uploads),
 * dipakai folder saudaranya `insiden`. Folder bawaan ./server/data ada di dalam
 * folder rilis dan akan hilang setiap kali rilis baru dipasang.
 */
export function insidenDir() {
  const config = useRuntimeConfig()
  if (!process.env.NUXT_INSIDEN_DIR && isAbsolute(String(config.documentUploadDir || ''))) {
    return resolve(dirname(String(config.documentUploadDir)), 'insiden')
  }
  return resolve(process.cwd(), String(config.insidenDir))
}

function pathHasilRun(runId: string) {
  if (!/^[0-9a-f-]{36}$/.test(runId)) throw new Error('ID run tidak valid')
  return resolve(insidenDir(), 'run', `${runId}.json`)
}

export function pathLaporan(namaBerkas: string) {
  if (!/^[\w.-]+\.docx$/.test(namaBerkas)) throw new Error('Nama berkas laporan tidak valid')
  return resolve(insidenDir(), 'laporan', namaBerkas)
}

async function tulisAtomik(path: string, isi: string | Buffer) {
  await mkdir(dirname(path), { recursive: true })
  const temp = `${path}.${process.pid}.${Date.now()}.tmp`
  await writeFile(temp, isi)
  await rename(temp, path)
}

export async function simpanHasilRun(runId: string, hasil: unknown) {
  await tulisAtomik(pathHasilRun(runId), JSON.stringify(hasil))
}

// Hasil run lama menamai dataset scatterometer dengan arah orbit, mis. "MetOp-B ASCAT (naik)".
// Arah orbit tidak ditampilkan lagi; lintasan dibedakan dari waktunya.
const ARAH_ORBIT = / \((naik|turun)\)$/

export async function bacaHasilRun(runId: string): Promise<any | null> {
  try {
    return JSON.parse(await readFile(pathHasilRun(runId), 'utf-8'), (kunci, nilai) =>
      (kunci === 'nama' || kunci === 'platformNama') && typeof nilai === 'string' ? nilai.replace(ARAH_ORBIT, '') : nilai)
  } catch (error: any) {
    if (error?.code === 'ENOENT') return null
    throw error
  }
}

export async function simpanBerkasLaporan(namaBerkas: string, isi: Buffer) {
  await tulisAtomik(pathLaporan(namaBerkas), isi)
}

/** Nomor kasus berurutan per tahun, contoh KK-2026-0007. */
export function nomorKasusBaru(isi: IsiStore, tahun: number) {
  const kunci = String(tahun)
  isi.nomorTerakhir[kunci] = (isi.nomorTerakhir[kunci] || 0) + 1
  return `KK-${tahun}-${String(isi.nomorTerakhir[kunci]).padStart(4, '0')}`
}

export function catatAudit(isi: IsiStore, entri: Omit<AuditInsiden, 'pada'>) {
  isi.audit.push({ pada: new Date().toISOString(), ...entri })
  // Audit dibatasi supaya side store tidak tumbuh tanpa batas.
  if (isi.audit.length > 5000) isi.audit.splice(0, isi.audit.length - 5000)
}

/** Menghapus berkas hasil run dan DOCX; berkas yang sudah tidak ada diabaikan. */
export async function hapusBerkasKasus(runIds: string[], namaBerkas: string[]) {
  for (const runId of runIds) await rm(pathHasilRun(runId), { force: true })
  for (const nama of namaBerkas) await rm(pathLaporan(nama), { force: true })
}
