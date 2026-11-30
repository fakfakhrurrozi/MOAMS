/**
 * Uji modul Produk Satelit sisi TypeScript (PRD 11 §3.3).
 * Jalankan: node --test tests/satelit.test.ts  (Node ≥ 22.18 menjalankan TypeScript langsung)
 *
 * Fixture grid dibuat oleh layanan Python (satelit/render/grid.py) sehingga uji ini
 * memastikan pembaca TypeScript cocok byte-per-byte dengan penulis Python.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import {
  bacaGrid, bulanDefault, daftarTanggal, formatBulan, formatKoordinat, formatNilai, formatTanggal,
  geserBulan, nilaiDi, pathBerkas, posisiSkala, urlBerkas, warnaGradien
} from '../shared/satelit.ts'

const dir = path.dirname(fileURLToPath(import.meta.url))

test('pathBerkas sesuai PRD 05 §1 (sama dengan satelit/lokasi.py)', () => {
  assert.equal(pathBerkas('sst', 'harian', '2026-11-10', 'grid.bin.gz'), 'sst/harian/2026/11/sst_20261110.grid.bin.gz')
  assert.equal(pathBerkas('sla', 'bulanan', '2026-10', 'nc'), 'sla/bulanan/2026/sla_2026_10.nc')
  assert.equal(pathBerkas('sst', 'anomali', '2026-10', 'png'), 'sst/anomali/2026/ssta_2026_10.png')
  assert.equal(pathBerkas('chl', 'klimatologi', '3', 'overlay.png'), 'chl/klimatologi/chl_klim_03.overlay.png')
  assert.equal(pathBerkas('sst', 'tren', '', 'png'), 'sst/tren/sst_tren.png')
  assert.equal(urlBerkas('/satelit-berkas/', 'ssh', 'harian', '2026-11-01', 'vektor.json.gz', '2026-11-11T03:00:00Z'),
    '/satelit-berkas/ssh/harian/2026/11/ssh_20261101.vektor.json.gz?v=2026-11-11T03%3A00%3A00Z')
})

test('grid MSG1 dari Python terbaca dan nilainya cocok', () => {
  const fixture = JSON.parse(readFileSync(path.join(dir, 'fixtures', 'satelit-grid.json'), 'utf8'))
  for (const kasus of fixture.kasus) {
    const mentah = gunzipSync(Buffer.from(kasus.gz_base64, 'base64'))
    const grid = bacaGrid(mentah.buffer.slice(mentah.byteOffset, mentah.byteOffset + mentah.byteLength))
    assert.equal(grid.nx, kasus.nx)
    assert.equal(grid.ny, kasus.ny)
    assert.equal(grid.log10, kasus.log10)
    for (const t of kasus.titik) {
      const v = nilaiDi(grid, t.lat, t.lon)
      if (t.nilai === null) assert.equal(v, null, `nodata di ${t.lat},${t.lon}`)
      else assert.ok(Math.abs((v as number) - t.nilai) <= kasus.toleransi, `${kasus.nama} ${t.lat},${t.lon}: ${v} vs ${t.nilai}`)
    }
    assert.equal(nilaiDi(grid, 40, 100), null)       // di luar grid
  }
})

test('bacaGrid menolak berkas bukan MSG1 dan berkas terpotong', () => {
  assert.throws(() => bacaGrid(new Uint8Array(40).buffer), /MSG1/)
  const b = new Uint8Array(40)
  b.set([77, 83, 71, 49]); b[4] = 10; b[6] = 10        // nx=ny=10 tetapi data hanya 4 byte
  assert.throws(() => bacaGrid(b.buffer), /terpotong/)
})

test('format angka Indonesia (UI-03..UI-09)', () => {
  const sst = { desimal: 2, angka_penting: null }
  assert.equal(formatNilai(sst, 29.4123, { satuan: '°C' }), '29,41 °C')
  assert.equal(formatNilai(sst, 0.32, { bertanda: true, satuan: '°C' }), '+0,32 °C')
  assert.equal(formatNilai({ desimal: 3, angka_penting: null }, -0.0512, { bertanda: true, satuan: 'm' }), '−0,051 m')
  assert.equal(formatNilai({ desimal: 2, angka_penting: 2 }, 0.2134, { satuan: 'mg/m³' }), '0,21 mg/m³')
  assert.equal(formatNilai({ desimal: 2, angka_penting: 2 }, 3.41), '3,4')
  assert.equal(formatNilai(sst, 0.001, { bertanda: true }), '0,00')   // nol tanpa tanda
  assert.equal(formatNilai(sst, null), '–')
  assert.equal(formatTanggal('2026-11-10'), '10 Nov 2026')
  assert.equal(formatBulan('2026-10'), 'Oktober 2026')
  assert.equal(formatKoordinat(-3.25, 118.4), '3,25° LS · 118,40° BT')
})

test('waktu: geser bulan, daftar tanggal melompati yang hilang (UI-18)', () => {
  assert.equal(geserBulan('2026-12', 1), '2027-01')
  assert.equal(geserBulan('2027-01', -1), '2026-12')
  assert.deepEqual(daftarTanggal({ awal: '2026-12-30', akhir: '2027-01-02', hilang: ['2026-12-31'], png: false }),
    ['2026-12-30', '2027-01-01', '2027-01-02'])
})

test('bulan default: final terakhir, kecuali bulan berjalan sudah ≥ 15 hari', () => {
  const bulan = (hari: number) => ({
    '2026-10': { status: 'final' as const, jumlah_hari: 31, hari_dalam_bulan: 31, diperbarui: '' },
    '2026-11': { status: 'sementara' as const, jumlah_hari: hari, hari_dalam_bulan: 30, diperbarui: '' }
  })
  assert.equal(bulanDefault({ bulan: bulan(10), awal: '2026-10', akhir: '2026-11', final_terakhir: '2026-10' }), '2026-10')
  assert.equal(bulanDefault({ bulan: bulan(16), awal: '2026-10', akhir: '2026-11', final_terakhir: '2026-10' }), '2026-11')
})

test('colorbar: posisi linier dan log, gradien dari 256 warna', () => {
  assert.equal(posisiSkala({ vmin: 24, vmax: 32, log: false }, 28), 0.5)
  assert.equal(posisiSkala({ vmin: 24, vmax: 32, log: false }, 40), 1)
  assert.ok(Math.abs(posisiSkala({ vmin: 0.05, vmax: 10, log: true }, Math.sqrt(0.5)) - 0.5) < 1e-9)
  const warna = Array.from({ length: 256 }, (_, i) => `#${i.toString(16).padStart(2, '0')}0000`)
  const g = warnaGradien(warna)
  assert.ok(g.startsWith('linear-gradient(90deg, #000000') && g.endsWith('#ff0000)'))
  assert.ok(g.split('#').length - 1 <= 34)
})
