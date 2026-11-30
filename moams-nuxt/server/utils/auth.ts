import { createError, deleteCookie, getCookie, getHeader, getRequestURL, setCookie } from 'h3'
import type { H3Event } from 'h3'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { readData } from './store'
import type { User } from './types'
import { LABEL_PERAN, normalisasiPeran, punyaIzin, type Izin } from '~~/shared/peran'

const cookieName = 'moams_session'
const sessionDurationSeconds = 60 * 60 * 8

function tokenSignature(event: H3Event, encoded: string) {
  return createHmac('sha256', useRuntimeConfig(event).sessionSecret).update(encoded).digest('base64url')
}

function sessionToken(event: H3Event, username: string) {
  const payload = JSON.stringify({ username, expiresAt: Date.now() + sessionDurationSeconds * 1000 })
  const encoded = Buffer.from(payload).toString('base64url')
  return `${encoded}.${tokenSignature(event, encoded)}`
}

/** Header Cookie sesi untuk user tertentu; dipakai MCP connector memanggil API internal sebagai user itu. */
export function sessionCookieHeader(event: H3Event, username: string) {
  return `${cookieName}=${sessionToken(event, username)}`
}

function sessionUsername(event: H3Event) {
  const [encoded, signature] = (getCookie(event, cookieName) || '').split('.')
  if (!encoded || !signature) return null
  const expected = tokenSignature(event, encoded)
  const actualBuffer = Buffer.from(signature)
  const expectedBuffer = Buffer.from(expected)
  if (actualBuffer.length !== expectedBuffer.length || !timingSafeEqual(actualBuffer, expectedBuffer)) return null
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString()) as { username?: string; expiresAt?: number }
    if (!payload.username || !payload.expiresAt || payload.expiresAt <= Date.now()) return null
    return payload.username
  } catch {
    return null
  }
}

export async function getSessionUser(event: H3Event): Promise<User | null> {
  const username = sessionUsername(event)
  if (!username) return null
  const data = await readData()
  const user = data.users.find((item) => item.username === username)
  if (!user || !user.active) return null
  return {
    username: user.username,
    name: user.name,
    role: normalisasiPeran(user.role),
    active: user.active,
    createdAt: user.createdAt
  }
}

export async function requireUser(event: H3Event) {
  const user = await getSessionUser(event)
  if (!user) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
  }
  return user
}

export async function requireEditor(event: H3Event) {
  const user = await requireUser(event)
  if (user.role === 'PUBLIC') {
    throw createError({ statusCode: 403, statusMessage: 'Akun public hanya memiliki akses lihat' })
  }
  return user
}

const PESAN_IZIN: Record<Izin, string> = {
  'aset.ubah': 'menambah atau mengubah data aset',
  'maintenance.ubah': 'menginput atau mengubah maintenance',
  'kalibrasi.ubah': 'menginput atau mengubah kalibrasi',
  'portable.pakai': 'mencatat penggunaan alat portable',
  'dokumen.ubah': 'mengunggah atau mengubah dokumen',
  'sukucadang.ubah': 'mengelola suku cadang',
  'laporan.ubah': 'membuat atau mengubah laporan kecelakaan kapal',
  hapus: 'menghapus data (khusus Superadmin dan Admin)'
}

/** Penjaga API berdasarkan hak peran (lihat shared/peran.ts). */
export async function requireIzin(event: H3Event, izin: Izin) {
  const user = await requireUser(event)
  if (!punyaIzin(user.role, izin)) {
    throw createError({ statusCode: 403, statusMessage: `Peran ${LABEL_PERAN[normalisasiPeran(user.role)]} tidak memiliki hak ${PESAN_IZIN[izin]}` })
  }
  return user
}

export async function requireSuperadmin(event: H3Event) {
  const user = await requireUser(event)
  if (user.role !== 'SUPERADMIN') {
    throw createError({ statusCode: 403, statusMessage: 'Hanya Superadmin yang dapat mengelola master data' })
  }
  return user
}

export function setSession(event: H3Event, username: string) {
  const forwardedProto = getHeader(event, 'x-forwarded-proto')?.split(',')[0]?.trim()
  const secure = forwardedProto === 'https' || getRequestURL(event).protocol === 'https:'
  setCookie(event, cookieName, sessionToken(event, username), {
    httpOnly: true,
    sameSite: 'strict',
    secure,
    path: '/',
    maxAge: sessionDurationSeconds
  })
}

export function clearMoamsSession(event: H3Event) {
  deleteCookie(event, cookieName, { path: '/' })
}
