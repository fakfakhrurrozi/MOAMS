// Peran pengguna MOAMS dan hak aksesnya. Dipakai server (penjaga API) dan tampilan (tombol).
// MEMBER adalah nama lama untuk ADMIN; dimigrasi otomatis saat data dibaca.

export const DAFTAR_PERAN = ['SUPERADMIN', 'ADMIN', 'UPT', 'TEKNISI', 'PUBLIC'] as const
export type Peran = typeof DAFTAR_PERAN[number]

export const LABEL_PERAN: Record<Peran, string> = {
  SUPERADMIN: 'Superadmin',
  ADMIN: 'Admin',
  UPT: 'UPT',
  TEKNISI: 'Teknisi',
  PUBLIC: 'Public'
}

export const KETERANGAN_PERAN: Record<Peran, string> = {
  SUPERADMIN: 'semua hak Admin, ditambah mengelola pengguna, master data, template, dan MCP',
  ADMIN: 'menambah, mengubah, dan menghapus semua data (aset, maintenance, kalibrasi, dokumen, portable, suku cadang, laporan)',
  UPT: 'semua hak Teknisi, ditambah mengubah data aset, mengunggah dokumen, transaksi suku cadang, dan laporan kecelakaan kapal; tidak dapat menghapus',
  TEKNISI: 'menginput dan mengubah maintenance (termasuk penggantian sensor dan pemakaian suku cadang), kalibrasi, dan penggunaan alat portable; tidak dapat menghapus',
  PUBLIC: 'hanya melihat data dan monitoring'
}

export type Izin =
  | 'aset.ubah'
  | 'maintenance.ubah'
  | 'kalibrasi.ubah'
  | 'portable.pakai'
  | 'dokumen.ubah'
  | 'sukucadang.ubah'
  | 'laporan.ubah'
  | 'hapus'

const SEMUA_PENGINPUT: Peran[] = ['SUPERADMIN', 'ADMIN', 'UPT', 'TEKNISI']
const SAMPAI_UPT: Peran[] = ['SUPERADMIN', 'ADMIN', 'UPT']

export const IZIN_PERAN: Record<Izin, Peran[]> = {
  'aset.ubah': SAMPAI_UPT,
  'maintenance.ubah': SEMUA_PENGINPUT,
  'kalibrasi.ubah': SEMUA_PENGINPUT,
  'portable.pakai': SEMUA_PENGINPUT,
  'dokumen.ubah': SAMPAI_UPT,
  'sukucadang.ubah': SAMPAI_UPT,
  'laporan.ubah': SAMPAI_UPT,
  hapus: ['SUPERADMIN', 'ADMIN']
}

/** Role tersimpan → peran sah. MEMBER (nama lama) dan role kosong/tak dikenal → ADMIN, seperti perilaku lama. */
export function normalisasiPeran(role: unknown): Peran {
  if (role === 'MEMBER') return 'ADMIN'
  return (DAFTAR_PERAN as readonly string[]).includes(role as string) ? role as Peran : 'ADMIN'
}

export function punyaIzin(role: string | undefined | null, izin: Izin) {
  if (!role) return false
  return IZIN_PERAN[izin].includes(normalisasiPeran(role))
}

export function peranSah(role: unknown): role is Peran {
  return (DAFTAR_PERAN as readonly string[]).includes(role as string)
}
