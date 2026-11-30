// Pengaturan MCP yang dikelola Superadmin dari halaman Admin → MCP Connector.
// Disimpan di moams_side_state (bukan data utama), sehingga tidak bentrok dengan
// penyimpanan form. Env hanya untuk infrastruktur:
//   NUXT_MCP_AKTIF=true      saklar induk (tanpa ini /mcp dan /oauth 404)
//   NUXT_MCP_TOKEN_SECRET    kunci tanda tangan token
//   NUXT_MCP_PUBLIC_URL      alamat publik
// NUXT_MCP_ALLOWED_USERS hanya dipakai sebagai isian awal sebelum pengaturan
// pertama kali disimpan dari halaman admin.
import { createSideStore } from '../side-store'

/** BACA = hanya melihat; TULIS = tambah/ubah; PENUH = + hapus & aksi massal (khusus role SUPERADMIN). */
export type TingkatMcp = 'BACA' | 'TULIS' | 'PENUH'

export interface AksesPenggunaMcp {
  username: string
  tingkat: TingkatMcp
  aktif: boolean
  ditambahkanOleh?: string
  ditambahkanPada?: string
}

export interface PengaturanMcp {
  /** false = belum pernah disimpan dari halaman admin; daftar user diambil dari env. */
  terkonfigurasi: boolean
  /** Saklar lunak dari halaman admin (saklar induk tetap NUXT_MCP_AKTIF). */
  aktif: boolean
  pengguna: AksesPenggunaMcp[]
  klien: {
    claude: boolean
    chatgpt: boolean
    /** Redirect URI tambahan (persis), untuk klien MCP lain. */
    redirectTambahan: string[]
  }
  /** Jumlah maksimum item per aksi massal. */
  batasMassal: number
  /** Masa simpan log aktivitas (hari). */
  simpanLogHari: number
  /** Dinaikkan untuk mencabut semua token; per user lewat versiPengguna. */
  versiToken: number
  versiPengguna: Record<string, number>
  diubahOleh?: string
  diubahPada?: string
}

export const BATAS_MASSAL_MAKS = 500

function awal(): PengaturanMcp {
  return {
    terkonfigurasi: false,
    aktif: true,
    pengguna: [],
    klien: { claude: true, chatgpt: false, redirectTambahan: [] },
    batasMassal: 50,
    simpanLogHari: 180,
    versiToken: 1,
    versiPengguna: {}
  }
}

const store = createSideStore<PengaturanMcp>('mcp-pengaturan', awal)

function daftarEnv(value?: string) {
  return (value || '').split(',').map(item => item.trim()).filter(Boolean)
}

/** Pengaturan efektif; sebelum disimpan pertama kali, user dari NUXT_MCP_ALLOWED_USERS. */
export async function bacaPengaturanMcp(): Promise<PengaturanMcp> {
  const isi = await store.read()
  const hasil: PengaturanMcp = {
    ...awal(),
    ...isi,
    klien: { ...awal().klien, ...(isi.klien || {}) },
    versiPengguna: { ...(isi.versiPengguna || {}) }
  }
  if (!hasil.terkonfigurasi) {
    hasil.pengguna = daftarEnv(process.env.NUXT_MCP_ALLOWED_USERS).map(username => ({ username, tingkat: 'PENUH', aktif: true }))
    hasil.klien.redirectTambahan = daftarEnv(process.env.NUXT_MCP_EXTRA_REDIRECT_URIS)
  }
  return hasil
}

export async function simpanPengaturanMcp(ubah: (isi: PengaturanMcp) => void, oleh: string) {
  const sekarang = await bacaPengaturanMcp()
  return store.update((isi) => {
    Object.assign(isi, sekarang)
    ubah(isi)
    isi.terkonfigurasi = true
    isi.diubahOleh = oleh
    isi.diubahPada = new Date().toISOString()
  })
}

export function versiTokenUntuk(pengaturan: PengaturanMcp, username: string) {
  return `${pengaturan.versiToken}.${pengaturan.versiPengguna[username] || 0}`
}

export function aksesPengguna(pengaturan: PengaturanMcp, username: string) {
  return pengaturan.pengguna.find(item => item.username === username && item.aktif) || null
}
