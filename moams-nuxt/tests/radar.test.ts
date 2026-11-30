// Uji logika ringkasan Monitoring Radar, bilah persen simpan, dan pemetaan kerangka halaman.
// Jalankan: npm run test:radar
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ringkasLokasi, ringkasJaringan, kelasPersen } from '../shared/radar-ringkasan.ts'
import { persenSimpan } from '../app/utils/persen-simpan.ts'

const jamKosong = () => Array.from({ length: 24 }, (_, j) => ({ jam: j, status: 'MENDATANG', harapan: 4, ada: 0, efektif: 0, kosong: 0, berkas: 0, titikMaks: null }))
function seri(sebagian: Record<string, any>) {
  return {
    id: 'X', jaringan: 'ARRAY', radar: 'HF Radar Array', lokasi: 'Selat Sunda', produk: 'Arus (grid gabungan)', kelompok: '',
    tingkat: 'ISI', sampel: false, ok: true, pesan: '', acuan: null, slotHarapan: 10, slotBerkas: 10, slotEfektif: 10, slotKosong: 0,
    persenBerkas: 100, persenEfektif: 100, status: 'OK', jumlahBerkas: 10, berkasKosong: 0, berkasSebagian: 0, belumDicek: 0,
    terakhirBerkas: '10:00:00', terakhirBerisi: '10:00:00', tundaMenit: 5, statusTunda: 'ONLINE', alasanUtama: '', jam: jamKosong(),
    ...sebagian
  } as any
}

test('lokasi dengan semua produk OK berstatus NORMAL tanpa masalah', () => {
  const [l] = ringkasLokasi([seri({}), seri({ id: 'Y', produk: 'Gelombang (grid gabungan)' })])
  assert.equal(l!.status, 'NORMAL')
  assert.equal(l!.masalah.length, 0)
  assert.equal(l!.produk, 2)
})

test('produk offline tanpa berkas menjadi KRITIS dengan masalah "Belum ada berkas"', () => {
  const [l] = ringkasLokasi([seri({ statusTunda: 'OFFLINE', terakhirBerkas: null, status: 'NOT OK', persenEfektif: 0, produk: 'Radial arus A10-DLolak' })])
  assert.equal(l!.status, 'KRITIS')
  assert.equal(l!.masalah[0]!.jenis, 'tanpa')
  assert.deepEqual(l!.masalah[0]!.produk, ['Radial arus A10-DLolak'])
})

test('berkas kosong saja menjadikan lokasi WASPADA dan menyebut jumlahnya', () => {
  const [l] = ringkasLokasi([seri({ berkasKosong: 3, alasanUtama: 'cakupan rendah dari normal' })])
  assert.equal(l!.status, 'WASPADA')
  const kosong = l!.masalah.find(m => m.jenis === 'kosong')!
  assert.match(kosong.judul, /^3 berkas/)
  assert.match(kosong.keterangan, /cakupan rendah/)
})

test('server tidak terbaca menjadi satu masalah "server"', () => {
  const [l] = ringkasLokasi([seri({ ok: false, status: 'TIDAK TERBACA', pesan: 'Server radar tidak dapat dihubungi' })])
  assert.equal(l!.status, 'TIDAK_TERBACA')
  assert.equal(l!.masalah[0]!.jenis, 'server')
})

test('ringkasan jaringan menghitung normal, dipantau, bermasalah', () => {
  const lokasi = ringkasLokasi([
    seri({}),
    seri({ lokasi: 'Manado', statusTunda: 'OFFLINE', terakhirBerkas: null, status: 'NOT OK' }),
    seri({ lokasi: 'Aceh', berkasKosong: 1 })
  ])
  const [array] = ringkasJaringan(lokasi)
  assert.deepEqual([array!.normal, array!.waspada, array!.kritis], [1, 1, 1])
})

test('kelas warna pita mengikuti ambang', () => {
  assert.equal(kelasPersen(null), 'p-na')
  assert.equal(kelasPersen(95), 'p-ok')
  assert.equal(kelasPersen(60), 'p-warn')
  assert.equal(kelasPersen(10), 'p-low')
  assert.equal(kelasPersen(0), 'p-nol')
})

test('persen simpan: unggah 0–90%, menyimpan di server 95%', () => {
  assert.equal(persenSimpan(0), 2)
  assert.equal(persenSimpan(50), 45)
  assert.equal(persenSimpan(100), 95)
  assert.equal(persenSimpan(null), 2)
})
