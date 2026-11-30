import { requireUser } from '../../utils/auth'
import { availabilityOf, AVAILABILITY_LABELS, type PortableAvailability } from '../../utils/portable'
import { presentSpareParts } from '../../utils/spare-part-presenter'
import { readData } from '../../utils/store'
import type { MoamsData } from '../../utils/types'

/**
 * Agregat untuk dashboard Visualisasi Aset: komposisi, sebaran & umur, maintenance &
 * kalibrasi, serta suku cadang & portable. Semua dihitung dari data MOAMS saat diminta.
 */
type Baris = { key: string, label: string, value: number }

function hitung<T>(items: T[], kunci: (item: T) => string | undefined | null, label: (key: string) => string): Baris[] {
  const map = new Map<string, number>()
  for (const item of items) {
    const key = kunci(item) || '-'
    map.set(key, (map.get(key) || 0) + 1)
  }
  return [...map.entries()]
    .map(([key, value]) => ({ key, label: key === '-' ? 'Belum diisi' : label(key), value }))
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label, 'id'))
}

/** N teratas, sisanya digabung menjadi "Lainnya". */
function teratas(baris: Baris[], n: number): Baris[] {
  if (baris.length <= n) return baris
  const sisa = baris.slice(n - 1)
  return [...baris.slice(0, n - 1), { key: '_LAINNYA', label: `Lainnya (${sisa.length})`, value: sisa.reduce((t, b) => t + b.value, 0) }]
}

function bulanTerakhir(jumlah: number) {
  const now = new Date()
  return Array.from({ length: jumlah }, (_, i) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (jumlah - 1 - i), 1))
    return d.toISOString().slice(0, 7)
  })
}

function tahunAset(asset: MoamsData['assets'][number]) {
  const tahun = asset.procurementYear || (asset.installationDate ? Number(asset.installationDate.slice(0, 4)) : undefined)
  return tahun && tahun > 1950 && tahun <= new Date().getFullYear() + 1 ? tahun : undefined
}

export default defineEventHandler(async (event) => {
  await requireUser(event)
  const data = await readData()
  const label = (group: string) => (value: string) =>
    data.catalogs.find(item => item.group === group && item.value === value)?.label || value
  const jaringan = data.assets.filter(asset => !asset.portable)
  const portable = data.assets.filter(asset => asset.portable)
  const hariIni = new Date().toISOString().slice(0, 10)
  const tahunIni = new Date().getFullYear()

  // ---- Komposisi (aloptama tetap)
  const perKategori = hitung(jaringan, a => a.category, label('ASSET_CATEGORY'))
  const perStatus = hitung(jaringan, a => a.status, label('ASSET_STATUS'))
  const perKondisi = hitung(jaringan, a => a.condition, label('ASSET_CONDITION'))
  const perPabrikan = teratas(hitung(jaringan, a => a.vendor, v => v), 10)

  // ---- Sebaran & umur
  const perProvinsi = hitung(jaringan, a => a.province, v => v)
  const umurKelas: Array<[string, (u: number) => boolean]> = [
    ['0–2 tahun', u => u <= 2], ['3–5 tahun', u => u >= 3 && u <= 5], ['6–10 tahun', u => u >= 6 && u <= 10],
    ['11–15 tahun', u => u >= 11 && u <= 15], ['> 15 tahun', u => u > 15]
  ]
  const umur: Baris[] = umurKelas.map(([nama, cocok]) => ({
    key: nama, label: nama,
    value: jaringan.filter(a => { const t = tahunAset(a); return t !== undefined && cocok(tahunIni - t) }).length
  }))
  umur.push({ key: '-', label: 'Tahun tidak diketahui', value: jaringan.filter(a => tahunAset(a) === undefined).length })
  const tahunPengadaan = hitung(jaringan.filter(a => tahunAset(a)), a => String(tahunAset(a)), v => v)
    .sort((a, b) => Number(a.key) - Number(b.key))

  // ---- Maintenance & kalibrasi
  const bulan = bulanTerakhir(12)
  const jenisMaintenance = [...new Set(data.maintenance.map(m => m.maintenanceType))]
  const maintenancePerBulan = {
    months: bulan,
    series: jenisMaintenance.map(jenis => ({
      key: jenis,
      label: label('MAINTENANCE_TYPE')(jenis),
      values: bulan.map(b => data.maintenance.filter(m => m.maintenanceType === jenis && m.maintenanceDate.startsWith(b)).length)
    })).filter(s => s.values.some(Boolean))
  }
  const batas90 = new Date(Date.now() + 90 * 86400_000).toISOString().slice(0, 10)
  const statusKalibrasi = (assetId: string) => {
    const terbaru = data.calibration.filter(c => c.assetId === assetId).sort((a, b) => b.calibrationDate.localeCompare(a.calibrationDate))[0]
    if (!terbaru) return 'BELUM'
    if (terbaru.expiryDate < hariIni) return 'KEDALUWARSA'
    if (terbaru.expiryDate <= batas90) return 'SEGERA'
    return 'BERLAKU'
  }
  const labelKalibrasi: Record<string, string> = { BERLAKU: 'Berlaku', SEGERA: 'Habis ≤ 90 hari', KEDALUWARSA: 'Kedaluwarsa', BELUM: 'Belum ada data kalibrasi' }
  const kalibrasi = ['BERLAKU', 'SEGERA', 'KEDALUWARSA', 'BELUM'].map(key => ({
    key, label: labelKalibrasi[key], value: data.assets.filter(a => statusKalibrasi(a.id) === key).length
  }))
  const terakhirDirawat = (assetId: string) => data.maintenance.filter(m => m.assetId === assetId).map(m => m.maintenanceDate).sort().at(-1) || null
  const lamaTidakDirawat = jaringan
    .map(a => ({ id: a.id, code: a.code, name: a.name, last: terakhirDirawat(a.id) }))
    .filter(a => !a.last || (Date.now() - Date.parse(a.last)) > 365 * 86400_000)
    .sort((a, b) => (a.last || '').localeCompare(b.last || ''))
  const kedaluwarsa = data.assets
    .filter(a => statusKalibrasi(a.id) === 'KEDALUWARSA' || statusKalibrasi(a.id) === 'SEGERA')
    .map(a => {
      const c = data.calibration.filter(x => x.assetId === a.id).sort((x, y) => y.calibrationDate.localeCompare(x.calibrationDate))[0]
      return { id: a.id, code: a.code, name: a.name, expiryDate: c?.expiryDate || null, expired: (c?.expiryDate || '') < hariIni }
    })
    .sort((a, b) => (a.expiryDate || '').localeCompare(b.expiryDate || ''))

  // ---- Suku cadang & portable
  const barang = presentSpareParts(data).filter(p => p.active)
  const pemakaianPerBulan = bulan.map(b => -(data.sparePartLogs || [])
    .filter(log => (log.type === 'MAINTENANCE' || log.type === 'OUT') && log.date.startsWith(b))
    .reduce((t, log) => t + log.quantity, 0))
  const perGudang = new Map<string, number>()
  for (const p of barang) for (const s of p.stock) perGudang.set(s.warehouseLabel, (perGudang.get(s.warehouseLabel) || 0) + s.quantity)
  const ketersediaan = (['TERSEDIA', 'DIGUNAKAN', 'MAINTENANCE', 'NONAKTIF'] as PortableAvailability[]).map(key => ({
    key, label: AVAILABILITY_LABELS[key], value: portable.filter(a => availabilityOf(data, a) === key).length
  }))

  return {
    generatedAt: new Date().toISOString(),
    ringkasan: {
      asetJaringan: jaringan.length,
      portable: portable.length,
      kategori: perKategori.length,
      provinsi: perProvinsi.filter(p => p.key !== '-').length,
      aktifPersen: jaringan.length ? Math.round(jaringan.filter(a => a.status === 'ACTIVE').length / jaringan.length * 1000) / 10 : 0,
      maintenance30Hari: data.maintenance.filter(m => (Date.now() - Date.parse(m.maintenanceDate)) <= 30 * 86400_000).length,
      kalibrasiPerluTindakan: kedaluwarsa.length,
      stokMenipis: barang.filter(p => p.lowStock).length
    },
    komposisi: { perKategori, perStatus, perKondisi, perPabrikan },
    sebaran: { perProvinsi, umur, tahunPengadaan },
    perawatan: {
      maintenancePerBulan,
      kalibrasi,
      lamaTidakDirawat: { total: lamaTidakDirawat.length, items: lamaTidakDirawat.slice(0, 8) },
      kalibrasiPerluTindakan: kedaluwarsa.slice(0, 8)
    },
    sukuCadang: {
      jenis: barang.length,
      totalUnit: barang.reduce((t, p) => t + p.totalStock, 0),
      stokMenipis: barang.filter(p => p.lowStock).slice(0, 8)
        .map(p => ({ id: p.id, code: p.code, name: p.name, totalStock: p.totalStock, minStock: p.minStock, unitLabel: p.unitLabel })),
      pemakaianPerBulan: { months: bulan, values: pemakaianPerBulan },
      perGudang: [...perGudang.entries()].map(([lbl, value]) => ({ key: lbl, label: lbl, value })).sort((a, b) => b.value - a.value)
    },
    portable: { total: portable.length, ketersediaan }
  }
})
