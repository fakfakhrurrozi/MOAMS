/**
 * Status pemuatan saat berpindah halaman. Halaman MOAMS umumnya mengambil datanya
 * sebelum tampil, sehingga tanpa penanda pengguna hanya melihat halaman lama diam.
 * Plugin `nav-memuat.client.ts` mengisi status ini; layout menampilkan kerangka
 * (skeleton) yang bentuknya mengikuti jenis halaman tujuan.
 */
export type JenisKerangka = 'daftar' | 'kartu' | 'detail' | 'dasbor' | 'monitor' | 'form' | 'peta'

const NAMA_BAGIAN: Record<string, string> = {
  assets: 'Aset', maintenance: 'Maintenance', calibration: 'Kalibrasi', documents: 'Dokumen', portable: 'Aloptama Portable',
  'suku-cadang': 'Suku Cadang', performance: 'Performance', reports: 'Laporan', satelit: 'Produk Satelit', admin: 'Panel Admin',
  dashboard: 'Dashboard', 'pencarian-terdekat': 'Pencarian Terdekat'
}

/** Jenis kerangka dan label untuk satu path tujuan. */
export function kerangkaHalaman(path: string): { jenis: JenisKerangka, label: string } {
  const bagian = path.split('/').filter(Boolean)
  const [pertama = '', kedua = ''] = bagian
  const label = `Memuat ${NAMA_BAGIAN[pertama] || 'halaman'}`
  if (!pertama || pertama === 'dashboard') return { jenis: 'dasbor', label: 'Memuat Dashboard' }
  if (pertama === 'performance' || pertama === 'pencarian-terdekat') return { jenis: 'monitor', label }
  if (pertama === 'admin') return { jenis: kedua ? 'daftar' : 'dasbor', label }
  if (pertama === 'satelit') return { jenis: kedua ? 'peta' : 'kartu', label }
  if (pertama === 'portable' && !kedua) return { jenis: 'kartu', label }
  if (kedua === 'new') return { jenis: 'form', label }
  if (pertama === 'reports') return { jenis: bagian[2] ? 'detail' : 'daftar', label: 'Memuat Laporan Kecelakaan Kapal' }
  return { jenis: kedua ? 'detail' : 'daftar', label }
}

export function useNavigasiMemuat() {
  const memuat = useState('nav-memuat', () => false)
  const tujuan = useState('nav-tujuan', () => '')
  const kerangka = computed(() => kerangkaHalaman(tujuan.value))
  return { memuat, tujuan, kerangka }
}
