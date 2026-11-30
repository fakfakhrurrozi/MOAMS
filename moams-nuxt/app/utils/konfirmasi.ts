import type { ConfirmOptions } from '~/composables/useConfirmDialog'

/**
 * Isi dialog konfirmasi untuk tindakan hapus yang dampaknya lebih dari satu
 * baris data, agar pengguna tahu apa saja yang ikut berubah.
 */
export function dampakHapusMaintenance(log: any): ConfirmOptions {
  const foto = log?.photos?.length || 0
  const dokumen = log?.documents?.length || 0
  const ganti = new Set((log?.sensorReplacements || []).map((item: any) => item.groupId)).size
  return {
    title: `Hapus maintenance ${log?.displayId || ''}?`,
    message: `Maintenance ${log?.displayId || ''} untuk ${log?.assetCode || ''} ${log?.assetName || ''} akan dihapus permanen.`.replace(/\s+/g, ' '),
    details: [
      foto ? `${foto} foto maintenance ikut terhapus.` : '',
      dokumen ? `${dokumen} dokumen maintenance ikut terhapus (berkas di Google Drive dipindah ke sampah).` : '',
      ganti ? `${ganti} penggantian sensor dibatalkan: serial number di Detail Alat dikembalikan ke unit sebelumnya.` : '',
      log?.sparePartUsage?.length ? `${log.sparePartUsage.reduce((t: number, u: any) => t + u.quantity, 0)} unit suku cadang yang dipakai dikembalikan ke stok gudang.` : '',
      'Tindakan ini tidak dapat dibatalkan.'
    ].filter(Boolean),
    tone: 'danger',
    confirmLabel: 'Hapus maintenance'
  }
}

export function dampakHapusAset(dampak: { code: string; name: string; maintenance: number; kalibrasi: number; dokumen: number; penggunaanPortable: number; riwayatStatus: number; pemakaianSukuCadang: number }): ConfirmOptions {
  return {
    title: `Hapus aset ${dampak.code}?`,
    message: `${dampak.code} ${dampak.name} beserta seluruh catatannya akan dihapus permanen. Untuk aset yang sudah tidak beroperasi, sebaiknya ubah statusnya saja agar riwayatnya tetap tersimpan.`,
    details: [
      dampak.maintenance ? `${dampak.maintenance} catatan maintenance ikut terhapus${dampak.pemakaianSukuCadang ? ` (${dampak.pemakaianSukuCadang} pemakaian suku cadang dikembalikan ke stok gudang)` : ''}.` : '',
      dampak.kalibrasi ? `${dampak.kalibrasi} catatan kalibrasi ikut terhapus.` : '',
      dampak.dokumen ? `${dampak.dokumen} dokumen/foto ikut terhapus (berkas di Google Drive dipindah ke sampah).` : '',
      dampak.penggunaanPortable ? `${dampak.penggunaanPortable} log penggunaan portable ikut terhapus.` : '',
      dampak.riwayatStatus ? `${dampak.riwayatStatus} riwayat status operasional ikut terhapus.` : '',
      'Cadangan data dibuat otomatis sebelum penghapusan.'
    ].filter(Boolean),
    tone: 'danger',
    confirmLabel: 'Hapus aset',
    ketik: dampak.code
  }
}

export function dampakHapusKalibrasi(log: any): ConfirmOptions {
  const dokumen = log?.documents?.length || 0
  return {
    title: 'Hapus kalibrasi?',
    message: `Kalibrasi ${log?.certificateNumber ? `sertifikat ${log.certificateNumber} ` : ''}untuk ${log?.assetCode || ''} ${log?.assetName || ''} akan dihapus permanen.`.replace(/\s+/g, ' '),
    details: [
      dokumen ? `${dokumen} dokumen kalibrasi ikut terhapus (berkas di Google Drive dipindah ke sampah).` : '',
      'Tindakan ini tidak dapat dibatalkan.'
    ].filter(Boolean),
    tone: 'danger',
    confirmLabel: 'Hapus kalibrasi'
  }
}

export function dampakHapusDokumen(document: any): ConfirmOptions {
  const berkas = document?.files?.length || (document?.storedFileName ? 1 : 0)
  return {
    title: `Hapus dokumen "${document?.title || ''}"?`,
    details: [
      berkas ? `${berkas} berkas ikut terhapus.` : '',
      document?.driveFileId || document?.driveState === 'SYNCED' ? 'Berkas di Google Drive dipindah ke sampah (dapat dipulihkan dari sampah Drive selama 30 hari).' : '',
      document?.assetName ? `Dokumen ini milik ${document.assetCode || ''} ${document.assetName}.`.replace(/\s+/g, ' ') : '',
      'Tindakan ini tidak dapat dibatalkan dari MOAMS.'
    ].filter(Boolean),
    tone: 'danger',
    confirmLabel: 'Hapus dokumen'
  }
}

const sama = (a: unknown, b: unknown) => JSON.stringify(a ?? '') === JSON.stringify(b ?? '')

/**
 * Daftar nama isian yang berubah antara isi awal dan isi sekarang, memakai label
 * formulir. Isian tanpa label (turunan/otomatis) tidak dicantumkan.
 */
export function isianBerubah(awal: Record<string, any> | null | undefined, sekarang: Record<string, any>, label: Record<string, string>) {
  if (!awal) return []
  return Object.keys(label).filter(key => !sama(awal[key], sekarang[key])).map(key => label[key] ?? key)
}

/** Ringkasan perubahan sensor: ditambah, dihapus, dan diubah (beserta isiannya). */
export function ringkasSensor(awal: any[] = [], sekarang: any[] = [], label: Record<string, string>) {
  const hasil: string[] = []
  const lama = new Map(awal.map(sensor => [sensor.id, sensor]))
  const baru = sekarang.filter(sensor => !lama.has(sensor.id))
  if (baru.length) hasil.push(`${baru.length} sensor ditambahkan: ${baru.map(sensor => sensor.name || '(tanpa nama)').join(', ')}.`)
  for (const sensor of sekarang) {
    const sebelum = lama.get(sensor.id)
    if (!sebelum) continue
    const ubah = isianBerubah(sebelum, sensor, label)
    if (ubah.length) hasil.push(`Sensor ${sensor.name || sebelum.name}: ${ubah.join(', ')} diubah.`)
  }
  return hasil
}

/** Gabungkan daftar isian menjadi satu kalimat yang tidak terlalu panjang. */
export function kalimatIsian(daftar: string[], maks = 8) {
  if (!daftar.length) return ''
  const tampil = daftar.slice(0, maks).join(', ')
  return daftar.length > maks ? `${tampil}, dan ${daftar.length - maks} isian lain` : tampil
}
