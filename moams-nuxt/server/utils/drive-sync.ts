import { readFile, unlink } from 'node:fs/promises'
import { basename, resolve } from 'node:path'
import { documentAttachments, inferAttachmentBucket } from './attachments'
import { catalogLabel } from './catalogs'
import { driveEnabled, ensureDriveFolder, trashDriveFile, uploadDriveFile } from './google-drive'
import { createSideStore } from './side-store'
import { readData } from './store'
import type { AssetDocument, DocumentAttachment, MoamsData } from './types'

/**
 * Sinkronisasi dokumen unggahan ke Google Drive.
 *
 * - Berkas dokumen baru disimpan dulu di server dan ditandai `pending` pada
 *   data utama (oleh form yang menyimpannya, lihat file-storage.ts).
 * - Pekerja ini mengirimnya ke Drive di folder
 *   `<Kategori Aloptama>/<Kode - Nama Aloptama>` (tanpa aset: `Dokumen Umum`),
 *   lalu menghapus salinan di server.
 * - Hasilnya (ID dan tautan Drive, percobaan gagal) disimpan di penyimpanan
 *   terpisah `drive`, BUKAN di data utama: pekerja latar yang menulis ulang
 *   data utama dapat menimpa perubahan pengguna yang sedang menyimpan form.
 *   Status ditampilkan dengan menggabungkan keduanya (mergeDriveFields).
 * - Berkas Drive yang dokumennya sudah dihapus di MOAMS dibuang ke Sampah.
 * - Bila Drive tidak dapat diakses, berkas tetap di server dan dicoba lagi
 *   tiap 5 menit (tugas terjadwal drive:sync).
 */

interface UploadedEntry { fileId: string; url: string; folderPath: string; uploadedAt: string; documentId: string }
interface FailureEntry { attempts: number; error: string; lastAttemptAt: string }
interface DriveState {
  /** Berkas yang sudah di Drive, menurut nama berkas tersimpan (unik per unggahan). */
  files: Record<string, UploadedEntry>
  failures: Record<string, FailureEntry>
}

export const driveStore = createSideStore<DriveState>('drive', () => ({ files: {}, failures: {} }))

/** Muat status Drive sebelum menyajikan dokumen (dipakai endpoint GET). */
export function loadDriveState() {
  return driveStore.read()
}

/** Field Drive sebuah berkas: gabungan penanda di data utama dan status pekerja. */
export function mergeDriveFields(file: DocumentAttachment, state: DriveState | null = driveStore.peek()): DocumentAttachment {
  const uploaded = state?.files[file.storedFileName]
  if (uploaded) {
    return {
      ...file,
      driveStatus: 'uploaded',
      driveFileId: uploaded.fileId,
      driveUrl: uploaded.url,
      driveFolderPath: uploaded.folderPath,
      driveUploadedAt: uploaded.uploadedAt,
      drivePendingSince: undefined,
      driveError: undefined
    }
  }
  const failure = file.driveStatus === 'pending' ? state?.failures[file.storedFileName] : undefined
  return failure
    ? { ...file, driveAttempts: failure.attempts, driveError: failure.error, driveLastAttemptAt: failure.lastAttemptAt }
    : file
}

/** Daftar berkas dokumen lengkap dengan status Drive terkini. */
export function documentFilesWithDrive(document: Partial<AssetDocument>, state: DriveState | null = driveStore.peek()) {
  return documentAttachments(document).map(file => mergeDriveFields(file, state))
}

const health = { lastRunAt: null as string | null, lastSuccessAt: null as string | null, lastError: null as string | null }
export function driveSyncHealth() {
  return { ...health }
}

export interface DriveSyncResult {
  ok: boolean
  skipped?: string
  uploaded: number
  failed: number
  trashed: number
  errors: string[]
}

function uploadPath(bucket: string, storedFileName: string) {
  return resolve(process.cwd(), String(useRuntimeConfig().documentUploadDir), bucket, basename(storedFileName))
}

export function driveFolderPath(document: AssetDocument, data: MoamsData) {
  const asset = data.assets.find(item => item.id === document.assetId)
  if (!asset) return ['Dokumen Umum']
  const kategori = catalogLabel(data.catalogs, 'ASSET_CATEGORY', asset.category) || asset.category || 'Lainnya'
  return [kategori, `${asset.code} - ${asset.name}`]
}

function pendingItems(data: MoamsData, state: DriveState, documentIds?: Set<string>) {
  const items: Array<{ documentId: string; storedFileName: string }> = []
  for (const document of data.documents) {
    if (documentIds && !documentIds.has(document.id)) continue
    for (const file of documentAttachments(document)) {
      if (file.driveStatus === 'pending' && file.storedFileName && !state.files[file.storedFileName]) {
        items.push({ documentId: document.id, storedFileName: file.storedFileName })
      }
    }
  }
  return items
}

const documentHasFile = (document: AssetDocument | undefined, storedFileName: string) =>
  Boolean(document && documentAttachments(document).some(file => file.storedFileName === storedFileName))

async function uploadOne(documentId: string, storedFileName: string) {
  const data = await readData()
  const document = data.documents.find(item => item.id === documentId)
  const file = document && documentAttachments(document).find(item => item.storedFileName === storedFileName)
  if (!document || !file) return
  const bucket = file.storageBucket || inferAttachmentBucket(document)
  const path = uploadPath(bucket, storedFileName)
  const folderPath = driveFolderPath(document, data)
  const isi = await readFile(path).catch((error: NodeJS.ErrnoException) => {
    throw new Error(error.code === 'ENOENT' ? 'Berkas sementara di server tidak ditemukan' : `Berkas di server tidak terbaca (${error.code})`)
  })
  const folderId = await ensureDriveFolder(folderPath)
  const uploaded = await uploadDriveFile({ name: file.originalFileName || document.title || storedFileName, mimeType: file.mimeType || 'application/octet-stream', data: isi, folderId })

  // Selama unggah berjalan, pengguna bisa saja menghapus dokumen atau berkasnya.
  const latest = (await readData()).documents.find(item => item.id === documentId)
  if (!documentHasFile(latest, storedFileName)) {
    await trashDriveFile(uploaded.id).catch(() => undefined)
    return
  }
  await driveStore.update((state) => {
    state.files[storedFileName] = { fileId: uploaded.id, url: uploaded.webViewLink, folderPath: folderPath.join('/'), uploadedAt: new Date().toISOString(), documentId }
    delete state.failures[storedFileName]
  })
  // Salinan di server tidak diperlukan lagi setelah tersimpan di Drive.
  await unlink(path).catch(() => undefined)
}

function recordFailure(storedFileName: string, message: string) {
  return driveStore.update((state) => {
    const previous = state.failures[storedFileName]
    state.failures[storedFileName] = { attempts: (previous?.attempts || 0) + 1, error: message.slice(0, 300), lastAttemptAt: new Date().toISOString() }
  })
}

/** Membuang ke Sampah berkas Drive yang dokumen/berkasnya sudah tidak ada di MOAMS. */
async function trashOrphans() {
  const state = await driveStore.read()
  const data = await readData()
  const referenced = new Set<string>()
  for (const document of data.documents) for (const file of documentAttachments(document)) referenced.add(file.storedFileName)
  const orphans = Object.entries(state.files).filter(([storedFileName]) => !referenced.has(storedFileName))
  const errors: string[] = []
  const trashed: string[] = []
  for (const [storedFileName, entry] of orphans) {
    try {
      await trashDriveFile(entry.fileId)
      trashed.push(storedFileName)
    } catch (error: any) {
      errors.push(`Buang ke Sampah gagal: ${error?.message || error}`)
    }
  }
  // Catatan kegagalan untuk berkas yang sudah tidak ada ikut dibersihkan.
  const staleFailures = Object.keys(state.failures).filter(key => !referenced.has(key))
  if (trashed.length || staleFailures.length) {
    await driveStore.update((next) => {
      for (const key of trashed) delete next.files[key]
      for (const key of staleFailures) delete next.failures[key]
    })
  }
  return { trashed: trashed.length, errors }
}

async function run(documentIds?: string[]): Promise<DriveSyncResult> {
  if (!driveEnabled()) return { ok: true, skipped: 'Google Drive belum dikonfigurasi', uploaded: 0, failed: 0, trashed: 0, errors: [] }
  health.lastRunAt = new Date().toISOString()
  const result: DriveSyncResult = { ok: true, uploaded: 0, failed: 0, trashed: 0, errors: [] }
  const items = pendingItems(await readData(), await driveStore.read(), documentIds ? new Set(documentIds) : undefined)
  for (const item of items) {
    try {
      await uploadOne(item.documentId, item.storedFileName)
      result.uploaded += 1
    } catch (error: any) {
      result.failed += 1
      const message = String(error?.message || error)
      result.errors.push(message)
      await recordFailure(item.storedFileName, message).catch(() => undefined)
    }
  }
  if (!documentIds) {
    const orphan = await trashOrphans().catch((error: any) => ({ trashed: 0, errors: [String(error?.message || error)] }))
    result.trashed = orphan.trashed
    result.errors.push(...orphan.errors)
  }
  result.ok = result.errors.length === 0
  if (result.ok) {
    health.lastSuccessAt = new Date().toISOString()
    health.lastError = null
  } else {
    health.lastError = result.errors.at(-1) ?? null
  }
  return result
}

// Putaran dijalankan berurutan agar satu berkas tidak terkirim dua kali.
let queue: Promise<unknown> = Promise.resolve()

/** Menjalankan sinkronisasi (seluruhnya, atau hanya dokumen tertentu). */
export function syncDrive(documentIds?: string[]): Promise<DriveSyncResult> {
  const next = queue.then(() => run(documentIds), () => run(documentIds))
  queue = next.catch(() => undefined)
  return next
}

export interface DriveSendOutcome {
  enabled: boolean
  /** Berkas dari dokumen ini yang belum terkirim (tetap di server, dikirim ulang otomatis). */
  pending: number
  error: string | null
}

/**
 * Mencoba mengirim dokumen yang baru disimpan; tidak menunggu lebih dari
 * `timeoutMs`. Hasilnya dipakai halaman untuk menampilkan pesan bila belum terkirim.
 */
export async function sendDocumentsToDrive(documentIds: string[], timeoutMs = 45_000): Promise<DriveSendOutcome> {
  if (!driveEnabled()) return { enabled: false, pending: 0, error: null }
  const ids = new Set(documentIds)
  if (ids.size) {
    const work = syncDrive([...ids]).catch(() => undefined)
    await Promise.race([work, new Promise(resolveTimeout => setTimeout(resolveTimeout, timeoutMs))])
  }
  const data = await readData()
  const state = await driveStore.read()
  let pending = 0
  let error: string | null = null
  for (const document of data.documents) {
    if (!ids.has(document.id)) continue
    for (const file of documentFilesWithDrive(document, state)) {
      if (file.driveStatus !== 'pending') continue
      pending += 1
      error = file.driveError || error
    }
  }
  return { enabled: true, pending, error: pending ? (error || 'Pengiriman ke Google Drive belum selesai') : null }
}

/** Memicu putaran penuh di latar belakang (dipakai setelah dokumen dihapus). */
export function kickDriveSync() {
  if (!driveEnabled()) return
  void syncDrive().catch(() => undefined)
}

/** Jumlah berkas yang masih menunggu dikirim dan yang tertua, untuk alert sistem. */
export async function pendingDriveSummary(data: MoamsData) {
  const state = await driveStore.read()
  let count = 0
  let oldest: string | null = null
  let lastError: string | null = null
  for (const document of data.documents) {
    for (const file of documentFilesWithDrive(document, state)) {
      if (file.driveStatus !== 'pending') continue
      count += 1
      const since = file.drivePendingSince || file.uploadedAt || document.createdAt
      if (!oldest || (since && since < oldest)) oldest = since || oldest
      if (file.driveError) lastError = file.driveError
    }
  }
  return { count, oldest, lastError }
}
