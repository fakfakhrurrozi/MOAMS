import { createSign } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

/**
 * Klien Google Drive minimal untuk Shared Drive MOAMS, memakai service
 * account (berkas kunci JSON) tanpa pustaka tambahan.
 *
 * Konfigurasi: NUXT_GDRIVE_CREDENTIALS_FILE (path kunci JSON) dan
 * NUXT_GDRIVE_ROOT_FOLDER_ID (folder induk "MOAMS" di Shared Drive). Service
 * account harus menjadi anggota Shared Drive dengan peran Content manager.
 */

const API = 'https://www.googleapis.com'
const FOLDER_MIME = 'application/vnd.google-apps.folder'
const TIMEOUT_MS = 60_000

interface ServiceAccountKey { client_email: string; private_key: string }

export function driveConfig() {
  const config = useRuntimeConfig()
  return {
    credentialsFile: String(config.gdriveCredentialsFile || ''),
    rootFolderId: String(config.gdriveRootFolderId || '')
  }
}

export function driveEnabled() {
  const { credentialsFile, rootFolderId } = driveConfig()
  return Boolean(credentialsFile && rootFolderId)
}

let keyCache: ServiceAccountKey | null = null
let tokenCache: { token: string; expiresAt: number } | null = null

async function serviceAccountKey() {
  if (keyCache) return keyCache
  const path = resolve(process.cwd(), driveConfig().credentialsFile)
  let key: ServiceAccountKey
  try {
    key = JSON.parse(await readFile(path, 'utf-8'))
  } catch (error: any) {
    throw new Error(`Kunci service account Google Drive tidak terbaca (${error?.code || error?.message || error})`)
  }
  if (!key.client_email || !key.private_key) throw new Error('Berkas kunci service account Google Drive tidak lengkap')
  keyCache = key
  return key
}

async function accessToken() {
  if (tokenCache && Date.now() < tokenCache.expiresAt - 60_000) return tokenCache.token
  const key = await serviceAccountKey()
  const now = Math.floor(Date.now() / 1000)
  const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({
    iss: key.client_email,
    scope: 'https://www.googleapis.com/auth/drive',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600
  })}`
  const signature = createSign('RSA-SHA256').update(unsigned).sign(key.private_key, 'base64url')
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${signature}` }),
    signal: AbortSignal.timeout(TIMEOUT_MS)
  })
  const json: any = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(`Token Google ditolak (${response.status} ${json.error_description || json.error || ''})`.trim())
  tokenCache = { token: json.access_token, expiresAt: Date.now() + Number(json.expires_in || 3600) * 1000 }
  return tokenCache.token
}

async function driveFetch(path: string, init: RequestInit = {}) {
  const token = await accessToken()
  const response = await fetch(`${API}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${token}`, ...(init.headers || {}) },
    signal: AbortSignal.timeout(TIMEOUT_MS)
  })
  if (!response.ok) {
    const json: any = await response.json().catch(() => ({}))
    throw new Error(`Google Drive ${response.status}: ${json?.error?.message || response.statusText}`)
  }
  return response
}

const escapeQuery = (value: string) => value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")

/** Nama folder aman untuk Drive: tanpa karakter kendali dan spasi berlebih. */
export function driveFolderName(value: string) {
  return String(value || '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200) || 'Tanpa Nama'
}

const folderCache = new Map<string, string>()

async function ensureChildFolder(name: string, parentId: string) {
  const cacheKey = `${parentId}/${name}`
  const cached = folderCache.get(cacheKey)
  if (cached) return cached
  const q = encodeURIComponent(`name = '${escapeQuery(name)}' and '${parentId}' in parents and mimeType = '${FOLDER_MIME}' and trashed = false`)
  const found: any = await (await driveFetch(`/drive/v3/files?q=${q}&supportsAllDrives=true&includeItemsFromAllDrives=true&corpora=allDrives&fields=files(id)&pageSize=1`)).json()
  let id = found.files?.[0]?.id as string | undefined
  if (!id) {
    const made: any = await (await driveFetch('/drive/v3/files?supportsAllDrives=true&fields=id', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name, parents: [parentId], mimeType: FOLDER_MIME })
    })).json()
    id = made.id as string
  }
  folderCache.set(cacheKey, id)
  return id
}

/** Memastikan folder bertingkat di bawah folder induk ada; mengembalikan ID folder terdalam. */
export async function ensureDriveFolder(path: string[]) {
  let parent = driveConfig().rootFolderId
  for (const part of path) parent = await ensureChildFolder(driveFolderName(part), parent)
  return parent
}

/** Unggah resumable (aman untuk berkas sampai puluhan MB). */
export async function uploadDriveFile(options: { name: string; mimeType: string; data: Buffer; folderId: string }) {
  const start = await driveFetch('/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=id,webViewLink', {
    method: 'POST',
    headers: {
      'content-type': 'application/json; charset=UTF-8',
      'x-upload-content-type': options.mimeType || 'application/octet-stream',
      'x-upload-content-length': String(options.data.length)
    },
    body: JSON.stringify({ name: options.name, parents: [options.folderId] })
  })
  const location = start.headers.get('location')
  if (!location) throw new Error('Google Drive tidak memberi alamat unggah')
  const token = await accessToken()
  const response = await fetch(location, {
    method: 'PUT',
    headers: { authorization: `Bearer ${token}`, 'content-type': options.mimeType || 'application/octet-stream' },
    body: new Uint8Array(options.data),
    signal: AbortSignal.timeout(5 * TIMEOUT_MS)
  })
  const json: any = await response.json().catch(() => ({}))
  if (!response.ok || !json.id) throw new Error(`Unggah ke Google Drive gagal (${response.status} ${json?.error?.message || ''})`.trim())
  return { id: json.id as string, webViewLink: (json.webViewLink as string) || `https://drive.google.com/file/d/${json.id}/view` }
}

/** Memindahkan berkas ke Sampah Shared Drive (dapat dipulihkan selama 30 hari). */
export async function trashDriveFile(fileId: string) {
  try {
    await driveFetch(`/drive/v3/files/${encodeURIComponent(fileId)}?supportsAllDrives=true&fields=id`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ trashed: true })
    })
  } catch (error: any) {
    // Berkas yang sudah dihapus manual di Drive dianggap selesai.
    if (/Google Drive 404/.test(String(error?.message))) return
    throw error
  }
}
