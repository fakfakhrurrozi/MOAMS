// Jalankan: node tests/e2e-satelit/uji.mjs <folder-hasil>   (MOAMS dev + data satelit harus menyala; butuh Chrome)
// Uji E2E modul Satelit di MOAMS dev (http://127.0.0.1:3210). Setiap cek dipetakan ke ID PRD.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { bukaChrome } from './cdp.mjs'

const BASE = process.env.SATELIT_E2E_BASE || 'http://127.0.0.1:3210'
const OUT = path.resolve(process.argv[2] || './hasil')
mkdirSync(OUT, { recursive: true })
// Admin diuji bila sesi Superadmin tersedia: SATELIT_E2E_SECRET (= NUXT_SESSION_SECRET server uji)
// dan SATELIT_E2E_ADMIN (username Superadmin). Cookie ditandatangani sama seperti server/utils/auth.ts.
import { createHmac } from 'node:crypto'
const COOKIE = (() => {
  const rahasia = process.env.SATELIT_E2E_SECRET, admin = process.env.SATELIT_E2E_ADMIN
  if (!rahasia || !admin) return null
  const isi = Buffer.from(JSON.stringify({ username: admin, expiresAt: Date.now() + 3600e3 })).toString('base64url')
  return `${isi}.${createHmac('sha256', rahasia).update(isi).digest('base64url')}`
})()
const hasil = []
const cek = (id, nama, lulus, info = '') => { hasil.push({ id, nama, lulus: !!lulus, info: String(info).slice(0, 300) }); console.log(`${lulus ? 'LULUS' : 'GAGAL'}  ${id.padEnd(8)} ${nama}${info ? '  — ' + String(info).slice(0, 160) : ''}`) }
const c = await bukaChrome()

try {
  // ---------------------------------------------------------------- Ringkasan
  await c.buka(`${BASE}/satelit`, 5000)
  const kartu = await c.nilai(`[...document.querySelectorAll('.satelit-kartu')].map(k => ({ judul: k.querySelector('header strong')?.textContent, nilai: k.querySelector('.satelit-kartu-nilai strong')?.textContent, status: k.querySelector('.status-pill')?.textContent, gambar: k.querySelector('img')?.naturalWidth || 0 }))`)
  cek('US-08', 'Ringkasan menampilkan 5 kartu produk', kartu.length === 5, JSON.stringify(kartu.map(k => k.judul)))
  cek('UI-13', 'Thumbnail overlay termuat di semua kartu', kartu.every(k => k.gambar > 0), kartu.map(k => k.gambar).join(','))
  cek('UI-15', 'Kartu punya status pill bertanggal', kartu.every(k => /Data \d+ \w+ \d{4}/.test(k.status || '')), kartu.map(k => k.status).join(' | '))
  cek('UI-03', 'Nilai kartu berformat Indonesia (koma desimal; OLR bilangan bulat)', kartu.every(k => /\d,\d/.test(k.nilai || '') || /^\d+ W\/m²$/.test(k.nilai || '')), kartu.map(k => k.nilai).join(' | '))
  cek('LABEL', 'Banner DATA SINTETIS tampil', await c.nilai(`!!document.querySelector('.satelit-sintetis')`))
  cek('FE-01', 'Menu Satelit tampil untuk pengunjung tanpa login', await c.nilai(`[...document.querySelectorAll('.nav-links button, .nav-links a')].some(e => e.textContent.includes('Produk Satelit'))`))
  await c.foto(path.join(OUT, '01-ringkasan.png'))

  // ---------------------------------------------------------------- Produk SST
  await c.buka(`${BASE}/satelit/sst`, 6000)
  const tabs = await c.nilai(`[...document.querySelectorAll('.satelit-tab button')].map(b => b.textContent.trim())`)
  cek('G-02', 'Tab SST sesuai manifest', tabs.join(',') === 'Harian,Bulanan,Anomali,Klimatologi,Tren', tabs.join(','))
  cek('UI-21', 'Overlay produk termuat di Leaflet', await c.nilai(`[...document.querySelectorAll('img.satelit-overlay')].some(i => i.naturalWidth > 0)`))
  cek('UI-23', 'Tampilan awal: data memenuhi seluruh peta (tanpa area kosong)', await c.nilai(`(() => { const p = document.querySelector('.satelit-peta').getBoundingClientRect(); const o = document.querySelector('img.satelit-overlay').getBoundingClientRect(); return o.left <= p.left + 1 && o.top <= p.top + 1 && o.right >= p.right - 1 && o.bottom >= p.bottom - 1 })()`))
  cek('UI-21', 'Lapisan daratan Natural Earth digambar di atas data', await c.nilai(`!!document.querySelector('.leaflet-satelitDarat-pane canvas')`))
  const kotak = await c.nilai(`(() => { const r = document.querySelector('.satelit-peta-leaflet').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })()`)
  const sebelum = c.permintaan.length
  const tooltips = []
  for (const [fx, fy] of [[0.5, 0.5], [0.3, 0.6], [0.7, 0.35], [0.85, 0.7], [0.15, 0.3]]) {
    await c.gerakKursor(kotak.x + kotak.w * fx, kotak.y + kotak.h * fy)
    tooltips.push(await c.nilai(`document.querySelector('.satelit-tooltip')?.innerText || ''`))
  }
  for (let i = 0; i < 20; i++) await c.gerakKursor(kotak.x + 100 + i * 15, kotak.y + 200 + i * 5)
  const baru = c.permintaan.slice(sebelum).filter(u => !u.includes('tile.openstreetmap') && !u.includes('/_nuxt/builds/meta/'))
  cek('UI-24', 'Tooltip kursor menampilkan nilai °C dan koordinat LS/LU BT', tooltips.some(t => /°C/.test(t) && /(LS|LU) · .*BT/.test(t)), tooltips.join(' || ').replace(/\n/g, ' '))
  cek('AC-12', 'Tidak ada permintaan jaringan saat kursor digerakkan (selain ubin peta)', baru.length === 0, baru.join(', '))
  writeFileSync(path.join(OUT, 'tooltip-sst.json'), JSON.stringify({ waktu: await c.nilai('location.search'), tooltips }, null, 1))
  cek('UI-20', 'Penanda nilai kursor tampil di colorbar', await c.nilai(`!!document.querySelector('.satelit-colorbar-penanda')`))
  const ringkasan = await c.nilai(`[...document.querySelectorAll('.satelit-ringkasan dt')].map(d => d.textContent)`)
  cek('UI-28', 'Panel ringkasan harian berisi rata-rata dan titik maks/min', ringkasan.includes('Rata-rata wilayah') && ringkasan.some(x => x.includes('Tertinggi')), ringkasan.join(','))
  cek('UI-28', 'Grafik time series tergambar (canvas)', await c.nilai(`!!document.querySelector('.satelit-grafik canvas')`))
  await c.foto(path.join(OUT, '02-sst-harian.png'))

  // Tab Bulanan + unduhan (AC-08)
  await c.nilai(`[...document.querySelectorAll('.satelit-tab button')].find(b => b.textContent.trim() === 'Bulanan').click()`)
  await new Promise(r => setTimeout(r, 2500))
  const q = await c.nilai('location.search')
  cek('US-09', 'URL menyimpan tab & waktu', /tab=bulanan/.test(q), q)
  const waktuBulan = await c.nilai(`document.querySelector('.satelit-pemilih select')?.value`)
  await c.nilai(`document.querySelector('.satelit-menu-unduh button').click()`)
  await new Promise(r => setTimeout(r, 300))
  const unduh = await c.nilai(`(async () => { const a = [...document.querySelectorAll('.satelit-menu-unduh-daftar a')]; const out = []; for (const x of a) { const r = await fetch(x.href); const b = await r.arrayBuffer(); out.push({ label: x.textContent.trim(), href: x.getAttribute('href'), status: r.status, tipe: r.headers.get('content-type'), byte: b.byteLength }) } return out })()`)
  cek('AC-08', 'Semua tautan unduh berhasil (200) dan berisi data', unduh.length >= 4 && unduh.every(u => u.status === 200 && u.byte > 100), JSON.stringify(unduh.map(u => [u.label, u.status, u.byte])))
  cek('AC-08', 'PNG & NetCDF unduhan milik bulan yang sedang dilihat', unduh.filter(u => /PNG resmi|NetCDF/.test(u.label)).every(u => u.href.includes(`sst_${waktuBulan.replace('-', '_')}`)), `${waktuBulan} ${unduh.map(u => u.href).join(' ')}`)
  const csv = unduh.find(u => u.label.startsWith('CSV harian'))
  cek('DF-CSV', 'CSV bertipe text/csv', csv && /text\/csv/.test(csv.tipe), csv?.tipe)
  await c.foto(path.join(OUT, '03-sst-bulanan.png'))

  // Keyboard (UI-35)
  await c.nilai(`document.activeElement?.blur(); document.body.focus()`)
  const qa = await c.nilai('location.search')
  await c.tombol('ArrowLeft', 'ArrowLeft', 37)
  const qb = await c.nilai('location.search')
  cek('UI-35', 'Tombol ← mengganti bulan', qa !== qb && /waktu=/.test(qb), `${qa} → ${qb}`)

  // Tautan berbagi (AC-13)
  await c.buka(`${BASE}/satelit/sst?tab=anomali&waktu=2026-09`, 5000)
  const aktif = await c.nilai(`({ tab: document.querySelector('.satelit-tab .active')?.textContent.trim(), waktu: document.querySelector('.satelit-pemilih select')?.value, overlay: document.querySelector('img.satelit-overlay')?.getAttribute('src') })`)
  cek('AC-13', 'Tautan berbagi membuka tab & waktu yang sama', aktif.tab === 'Anomali' && aktif.waktu === '2026-09' && /ssta_2026_09/.test(aktif.overlay || ''), JSON.stringify(aktif))
  const label = await c.nilai(`document.querySelector('.satelit-colorbar-label')?.innerText`)
  cek('UI-14', 'Colorbar anomali berlabel lebih dingin/hangat', /dingin/.test(label) && /hangat/.test(label), label?.replace(/\n/g, ' '))
  await c.foto(path.join(OUT, '04-sst-anomali.png'))

  // Klimatologi & tren
  await c.buka(`${BASE}/satelit/sst?tab=klimatologi&waktu=07`, 4000)
  cek('UI-19', 'Klimatologi Juli memuat overlay klim_07', /sst_klim_07/.test(await c.nilai(`document.querySelector('img.satelit-overlay')?.getAttribute('src') || ''`)))
  await c.buka(`${BASE}/satelit/sst?tab=tren`, 4000)
  cek('PR-TREN', 'Tab tren memuat overlay tren', /sst_tren/.test(await c.nilai(`document.querySelector('img.satelit-overlay')?.getAttribute('src') || ''`)))

  // ---------------------------------------------------------------- SLA: vektor arus
  await c.buka(`${BASE}/satelit/sla?tab=bulanan`, 5000)
  cek('UI-26', 'SLA: lapisan arus (animasi partikel) + keterangan tampil', await c.nilai(`!!document.querySelector('canvas.satelit-vektor') && !!document.querySelector('.satelit-legenda-vektor')`))
  await c.nilai(`[...document.querySelectorAll('.satelit-segmen button')].find(b => b.textContent.includes('Tanpa arus')).click()`)
  await new Promise(r => setTimeout(r, 800))
  cek('US-16', 'Pilihan "Tanpa arus" menyembunyikan lapisan arus', await c.nilai(`!document.querySelector('canvas.satelit-vektor') && /arus=mati/.test(location.search)`))
  await c.nilai(`[...document.querySelectorAll('.satelit-segmen button')].find(b => b.textContent.includes('Panah')).click()`)
  await new Promise(r => setTimeout(r, 1200))
  cek('US-16', 'Mode panah menampilkan legenda skala m/s', await c.nilai(`!!document.querySelector('canvas.satelit-vektor') && (document.querySelector('.satelit-legenda-vektor')?.textContent || '').includes('m/s')`))
  await c.foto(path.join(OUT, '05-sla-bulanan-arus.png'), false)   // tanpa full-page: kanvas Leaflet tidak digambar ulang saat viewport diubah

  // ---------------------------------------------------------------- CHL: skala log & anomali rasio
  await c.buka(`${BASE}/satelit/chl?tab=anomali`, 5000)
  const kc = await c.nilai(`(() => { const r = document.querySelector('.satelit-peta-leaflet').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } })()`)
  let tt = ''
  for (const [fx, fy] of [[0.2, 0.75], [0.5, 0.5], [0.6, 0.8], [0.8, 0.4]]) {
    await c.gerakKursor(kc.x + kc.w * fx, kc.y + kc.h * fy)
    tt = await c.nilai(`document.querySelector('.satelit-tooltip')?.innerText || ''`)
    if (/×/.test(tt)) break
  }
  cek('PR-CHL', 'Anomali CHL ditampilkan sebagai rasio (×… dari normal)', /×[\d,]+ dari normal/.test(tt), tt.replace(/\n/g, ' '))
  await c.foto(path.join(OUT, '06-chl-anomali.png'))
  await c.buka(`${BASE}/satelit/chl?tab=bulanan`, 4000)
  const ticks = await c.nilai(`[...document.querySelectorAll('.satelit-colorbar-ticks span')].map(s => s.textContent)`)
  cek('PR-CHL', 'Colorbar CHL memakai tick logaritmik 0,05…10', ticks[0] === '0,05' && ticks.at(-1) === '10', ticks.join(' '))

  // ---------------------------------------------------------------- OLR
  await c.buka(`${BASE}/satelit/olr`, 5000)
  cek('PR-OLR', 'OLR: overlay termuat, tab tanpa Tren', await c.nilai(`[...document.querySelectorAll('img.satelit-overlay')].some(i => i.naturalWidth > 0) && ![...document.querySelectorAll('.satelit-tab button')].some(b => b.textContent.includes('Tren'))`))
  await c.foto(path.join(OUT, '07-olr-harian.png'))

  // ---------------------------------------------------------------- responsif (≤ 720 px)
  await c.ukuran(390, 844)
  await c.buka(`${BASE}/satelit/sst?tab=bulanan`, 5000)
  const lebar = await c.nilai(`({ dok: document.documentElement.scrollWidth, layar: window.innerWidth, peta: document.querySelector('.satelit-peta')?.getBoundingClientRect().height })`)
  cek('UI-27', 'Seluler: tinggi peta 380 px, tanpa luapan horizontal halaman', lebar.peta === 380 && lebar.dok <= lebar.layar + 1, JSON.stringify(lebar))
  await c.foto(path.join(OUT, '08-seluler-sst.png'))
  await c.ukuran(1440, 1000)

  // ---------------------------------------------------------------- Admin
  if (COOKIE) {
  await c.cookie('moams_session', COOKIE)
  await c.buka(`${BASE}/admin/satelit`, 5000)
  const baris = await c.nilai(`document.querySelectorAll('.form-panel table')[0]?.querySelectorAll('tbody tr').length || 0`)
  cek('US-12', 'Admin: tabel status 5 produk', baris === 5, baris)
  cek('US-14', 'Admin: pemakaian disk per produk tampil', await c.nilai(`document.querySelectorAll('.bar-list > div').length === 5`))
  cek('US-12', 'Admin: riwayat run berisi baris', await c.nilai(`(document.querySelectorAll('.form-panel table')[1]?.querySelectorAll('tbody tr').length || 0) > 1`))
  await c.foto(path.join(OUT, '09-admin.png'))
  } else console.log('LEWAT   admin (SATELIT_E2E_SECRET/SATELIT_E2E_ADMIN tidak diisi)')

  const err = c.konsol.filter(k => !/Download the Vue Devtools|DevTools|favicon/i.test(k))
  cek('KONSOL', 'Tanpa exception/galat JavaScript di konsol', err.length === 0, err.join(' | '))
} catch (e) {
  cek('E2E', 'Skrip uji berjalan sampai selesai', false, e.stack)
} finally {
  c.tutup()
  writeFileSync(path.join(OUT, 'hasil.json'), JSON.stringify(hasil, null, 1))
  const gagal = hasil.filter(h => !h.lulus).length
  console.log(`\n${hasil.length - gagal}/${hasil.length} lulus`)
  process.exit(gagal ? 1 : 0)
}
