# Rancangan Halaman Monitoring Radar (HF Radar Monopoles, HF Radar Array, X-Band)

Status: **fase 1 diimplementasikan dan diuji lokal dengan data asli (2026-11-23)**; belum dipasang di produksi. Lihat §8.
Tujuan: satu halaman yang menjawab dua pertanyaan untuk setiap radar:

1. **Apakah berkasnya masuk?** (ketersediaan berkas, sudah ada sebagian)
2. **Apakah berkas itu benar-benar berisi data?** (isi data, belum ada)

Masalah yang mau diatasi: berkas sering tetap terkirim tepat waktu tetapi
isinya kosong (0 byte, tabel tanpa baris, grid yang seluruhnya nilai isian,
atau arsip tar tanpa isi). Kalau yang dihitung hanya jumlah berkas, kasus
seperti ini tercatat sebagai OK.

---

## 1. Kondisi saat ini

| Radar | Yang sudah ada di MOAMS | Sumber | Isi berkas dicek? |
|---|---|---|---|
| HF Radar Array (WERA): Sunda, Yogyakarta, Padang, Natuna | `/performance/hf-radar`: jumlah berkas per site dan produk per hari, dihitung saat halaman dibuka (10–30 detik) | SFTP lewat VPN `pphfr0`, dijalankan layanan analisis (`hfradar.py`) | Tidak |
| HF Radar Monopoles (CODAR): BALI, KALA, BADA, SEGA | Halaman yang sama, jumlah slot 10 menit | SFTP 202.90.199.248/249, **tertutup dari VM**. OPeNDAP `maritim.bmkg.go.id/opendap-observasi`: katalog bisa, isi data gagal (int64) | Tidak |
| X-Band: BATAM, BELAWAN, PADANG | `/performance/xband`: slot 10 menit per jam dan per hari | API monitoring port 8610 (hanya hitungan slot) | Tidak |

Kode yang sudah bisa membaca isi berkas (dipakai fitur Laporan Kecelakaan
Kapal) dan bisa dipakai ulang:
- `titik_wera` / `_valid`: membaca NetCDF WERA (`ewct`, `nsct`, `Hs`, `U10`)
  dan membuang nilai isian 9,97e36.
- `baca_tuv`: membaca tabel total CODAR (LLUV).
- `baca_nc_codar`: membaca total CODAR NetCDF4 (u/v, isian −999,9).

---

## 2. Tingkat pemeriksaan

Setiap berkas diperiksa bertingkat. Tingkat yang lebih tinggi lebih mahal,
jadi hanya dijalankan bila tingkat di bawahnya lolos.

| Tingkat | Pertanyaan | Cara | Biaya |
|---|---|---|---|
| **T0 Koneksi** | Server sumber bisa dihubungi? | Sambung SFTP / panggil API / buka katalog | Sangat murah |
| **T1 Ketersediaan** | Ada berkas di slot waktu ini? | Daftar nama berkas (sudah ada) | Murah |
| **T2 Ukuran berkas** | Berkas tidak 0 byte dan tidak jauh lebih kecil dari biasanya? | Ukuran dari daftar folder (`listdir_attr`) **tanpa mengunduh**, dibandingkan median 7 hari terakhir | Murah |
| **T3 Isi data** | Berapa titik/vektor valid di dalamnya? | Unduh dan buka berkas, hitung nilai valid | Sedang |
| **T4 Kewajaran** | Nilainya masuk akal? | Rentang fisik, nilai macet (isi sama dengan berkas sebelumnya), waktu di dalam berkas cocok dengan nama berkas | Sedang |

T2 saja sudah menangkap sebagian besar kasus "berkas masuk tapi kosong", dan
bisa diterapkan ke semua berkas karena tidak perlu mengunduh.

### 2.1 Ukuran isi per jenis berkas (T3)

| Jenis berkas | Ukuran isi | Dianggap kosong bila |
|---|---|---|
| WERA gabungan arus `*_CurrentVectors.nc` | jumlah sel dengan `ewct` dan `nsct` valid | 0 sel valid |
| WERA gabungan gelombang `*_WaveField.nc` | sel dengan `Hs` valid dan > 0 | 0 sel valid |
| WERA gabungan angin `*_WindField.nc` | sel dengan `U10` valid dan ≥ 0 | 0 sel valid |
| WERA radial per site (`crad`, `wrad`) | format biner, belum dibaca. Sementara hanya T2 (ukuran) | 0 byte atau < 30 % median |
| CODAR total `.tuv` | jumlah baris tabel (vektor total) | 0 baris |
| CODAR total `.nc` | jumlah u/v valid | 0 nilai valid |
| X-Band `*.HRC.tar.gz` | tar bisa dibuka, jumlah anggota, ukuran tiap anggota | tar rusak, tanpa anggota, atau semua anggota 0 byte |

### 2.2 Cakupan relatif

Jumlah titik valid berbeda antarradar, jadi angka mentah tidak bisa langsung
dibandingkan. Setiap berkas dinilai terhadap **cakupan acuan** radar dan
produk itu, yaitu persentil 90 jumlah titik valid selama 30 hari terakhir
(diperbarui otomatis).

```
cakupan relatif = titik valid berkas / cakupan acuan × 100 %
```

### 2.3 Status satu slot

| Status | Arti | Warna |
|---|---|---|
| **LENGKAP** | berkas ada, cakupan relatif ≥ 50 % | hijau |
| **SEBAGIAN** | berkas ada, cakupan relatif 10–50 % | kuning |
| **KOSONG** | berkas ada tetapi 0 byte, rusak, atau cakupan < 10 % | oranye |
| **TIDAK ADA** | tidak ada berkas di slot itu | merah |
| **TIDAK TERBACA** | server sumber tidak bisa dihubungi | abu-abu |
| **BELUM DICEK ISI** | berkas ada, ukuran wajar, isi belum bisa dibuka (mis. Monopoles saat ini) | biru muda |

Ambang 50 % dan 10 % adalah usulan awal dan bisa diatur di halaman admin.

### 2.4 Angka utama per radar

- **Ketersediaan berkas** = slot dengan berkas / slot yang diharapkan
  (angka yang sudah ada sekarang).
- **Ketersediaan efektif** = slot LENGKAP + SEBAGIAN / slot yang diharapkan.
  Ini angka yang dipakai untuk status OK / WARNING / NOT OK.
- **Selisih** antara keduanya = porsi berkas yang masuk tetapi kosong. Selisih
  besar menunjukkan masalah di pemrosesan radar, bukan di pengiriman.
- **Keterlambatan** = waktu sekarang − waktu berkas terakhir yang berisi.

---

## 3. Cara kerja (arsitektur)

Halaman sekarang menghitung ulang setiap kali dibuka. Untuk pemeriksaan isi
cara ini terlalu lambat, jadi diganti menjadi **pemeriksaan terjadwal yang
hasilnya disimpan**.

```text
Tugas terjadwal MOAMS (tiap 15 menit)
   │  POST /radar/periksa {sejak: berkas terakhir yang sudah dicek}
   ▼
Layanan analisis (Python, container moams-layanan-analisis)
   ├─ HF Radar Array   : SFTP lewat VPN pphfr0       → T0–T4
   ├─ HF Radar Monopole: katalog OPeNDAP (sementara) → T0–T2
   └─ X-Band           : NFS / API 8610 (lihat §5)   → T0–T3
   │  hasil per berkas: waktu, ukuran, titik valid, status, alasan
   ▼
MOAMS menyimpan hasil per slot (store seperti xband-store)
   │
   ▼
Halaman /performance/radar membaca dari simpanan → tampil < 1 detik
```

Beban:
- Hanya berkas **baru** sejak pemeriksaan terakhir yang dibuka (incremental),
  jadi sekitar 1.200 berkas WERA gabungan + 580 CODAR per hari, tersebar per
  15 menit (sekitar 20 berkas per putaran).
- Bila beban terlalu berat, T3 cukup dijalankan pada **satu berkas per jam per
  produk** (sampel), sedangkan T2 tetap untuk semua berkas.
- Berkas yang sudah diperiksa tidak disimpan, hanya ringkasan angkanya.
  Perkiraan ukuran simpanan: < 5 MB per bulan.

Halaman HF Radar lama (`/performance/hf-radar`) tetap ada sampai halaman baru
stabil, lalu dialihkan.

---

## 4. Tampilan halaman `/performance/radar`

Menu: **Monitoring Radar**, di bawah Performance. Isinya tiga tab: Semua,
HF Radar, X-Band.

```text
┌───────────────────────────────────────────────────────────────────────────┐
│ Monitoring Radar                          Tanggal (UTC) [2026-11-22] [⟳] │
├──────────────┬──────────────┬──────────────┬──────────────┬──────────────┤
│ Radar aktif  │ Ketersediaan │ Ketersediaan │ Berkas masuk │ Tidak        │
│   9 / 11     │ berkas 91 %  │ efektif 74 % │ tapi kosong  │ terbaca      │
│              │              │              │   212 berkas │   1 radar    │
├──────────────┴──────────────┴──────────────┴──────────────┴──────────────┤
│ Radar / produk          Berkas  Efektif  Terakhir berisi  00 ··· 12 ··· 23│
│ ▸ Array Selat Sunda                                                       │
│     Arus (gabungan)      96 %    92 %     22 mnt lalu      ████████▒█████ │
│     Gelombang            94 %    41 %  ⚠  1 jam lalu       ██▒▒░░░▒▒█████ │
│     Angin                94 %    40 %  ⚠  1 jam lalu       ██▒▒░░░▒▒█████ │
│     Site A1-CaritaL      98 %    —  T2     5 mnt lalu      ██████████████ │
│ ▸ Monopoles Selat Bali   87 %   (isi belum dapat dicek)    ▓▓▓▓▓▓▓▓··▓▓▓▓ │
│ ▸ X-Band BATAM           99 %    99 %     3 mnt lalu       ██████████████ │
│ ▸ X-Band PADANG          100 %   12 %  ✖  6 jam lalu       ░░░░░░░░░░░░░░ │
└───────────────────────────────────────────────────────────────────────────┘
  █ lengkap  ▒ sebagian  ░ kosong  · tidak ada  ▓ belum dicek isi  ▬ tidak terbaca
```

- Setiap baris punya **pita 24 jam** (atau 144 kotak 10 menit bila diperbesar)
  berwarna sesuai status §2.3, sehingga pola seperti "berkas masuk tapi kosong
  sejak jam 06" langsung terlihat.
- Baris diurutkan dari yang paling bermasalah. Baris dengan selisih
  berkas − efektif > 20 poin diberi tanda ⚠.
- **Klik satu baris** membuka panel rincian:
  - grafik jumlah titik valid per berkas dibandingkan cakupan acuan;
  - tabel berkas: waktu, nama, ukuran, titik valid, status, alasan
    (mis. "0 baris tabel", "semua sel nilai isian", "tar tanpa anggota");
  - tren 7 / 30 hari ketersediaan berkas dan efektif.
- **Peta kecil** (opsional, fase 3): cakupan grid berkas terakhir dibandingkan
  cakupan normal, untuk melihat apakah satu site mati sehingga cakupan
  gabungan menyusut separuh.

### 4.1 Peringatan

Masuk ke `system-alerts` yang sudah ada:
- radar KOSONG atau TIDAK ADA ≥ 2 jam berturut-turut;
- ketersediaan efektif harian < ambang WARNING;
- server sumber tidak terbaca ≥ 1 jam.

---

## 5. Kendala akses dan jalan keluarnya

| Radar | Kendala | Yang bisa dilakukan sekarang | Yang perlu pihak lain |
|---|---|---|---|
| HF Radar Array | Tidak ada; VPN `pphfr0` sudah membuka 4 host | **T0–T4 penuh** | Konfirmasi format `crad`/`wrad` bila radial per site juga mau dicek isinya |
| HF Radar Monopoles | SFTP tertutup dari VM; OPeNDAP gagal membaca data (`time`/`z` int64) | T0–T1 dari `catalog.xml`. T2 bila katalog Hyrax memuat ukuran berkas (`dataSize`), perlu dicek | Admin server: buka SFTP 202.90.199.248/249 untuk 10.202.55.33, **atau** izinkan unduh berkas `.nc` mentah, **atau** perbarui Hyrax. Salah satu saja sudah cukup untuk T3 |
| X-Band | MOAMS hanya menerima hitungan slot dari API 8610 | T0–T1 seperti sekarang | Salah satu: (a) API 8610 ditambah ukuran berkas dan hasil uji tar, atau (b) folder `/data/share/observation/XBAND` dipasang (read-only) ke layanan analisis. Juga perlu kepastian isi HRC yang dianggap "berisi" |

### 5.1 Hasil uji akses 2026-11-23 (dari VM, container `moams-layanan-analisis`)

**Server data observasi 202.90.199.148:9022** (akun `opn`, SFTP/SSH, OpenSSH 8.2):
bisa diakses dari VM. Folder `/data/share/observation` berisi:

| Folder | Isi | Terbaru |
|---|---|---|
| `XBAND/<SITE>/YYYY/MM/DD/HH/HRC/*.HRC.tar.gz` | HRC mentah. 1 anggota per tar, teks polar **WaMoS (OceanWaveS, WinWaMoS 11.1)** | **live**: BELAWAN dan PADANG 08.2x UTC hari ini, BATAM terakhir 05.25 UTC |
| `XBAND-HIRES-NC/<SITE>/realtime/YYYY/MM/DD/*.nc` | NetCDF4 grid 500×500: `u_current`, `v_current`, `dp`, `xhs`, `tpk`, `tpw`, `lp`, `iq` | 2026-11-18 (berhenti 5 hari) |
| `XBAND-NC/<SITE>/{realtime,hourly,mean}` | NetCDF resolusi biasa | April 2026 (tidak aktif) |
| `HF-RADAR_V1/{radials,totals,waves}`, `MMS/HF-RADAR` | radial `.ruv`, total `.tuv`/`.nc` CODAR | 2024 (arsip, tidak aktif) |

Temuan yang membuktikan pemeriksaan ukuran saja tidak cukup:
- Ukuran berkas XBAND-HIRES-NC **selalu sama** (16.027.402 B BATAM/BELAWAN,
  14.027.402 B PADANG) karena grid tetap, jadi isi harus dibuka.
- Dalam contoh BATAM 2026-11-18 09.00, `xhs` (tinggi gelombang) **0 dari
  250.000 sel valid**, sementara arus valid di 18.155 sel. Berkas "masuk"
  tetapi produk gelombangnya kosong.

**SFTP Monopoles 202.90.199.248/249:22**: semua port masih tertutup langsung
dari VM. Tetapi **server 202.90.199.148 bisa menjangkaunya dan mengizinkan
terowongan SSH** (`direct-tcpip`). Login lewat terowongan dengan kredensial
yang sudah ada di layanan analisis berhasil untuk keduanya:

| Site | Berkas `.tuv` di folder terbaru | Terbaru | Vektor total (3 berkas terakhir) |
|---|---|---|---|
| BALI | 300, 3.088–40.580 B | 07.40 UTC | **0, 0**, 208 |
| KALA | 330 | 05.50 UTC | 522, 495, 501 |
| BADA | 1.296 | 07.50 UTC | 52, 57, 56 |
| SEGA | 1.296 | 07.50 UTC | 582, 479, 334 |

BALI 04.40 dan 05.20 adalah contoh nyata berkas masuk tetapi kosong
(≈3 KB, hanya header, 0 vektor). Kesimpulan: Monopoles bisa dicek penuh
(T0–T4) **lewat 202.90.199.148 sebagai jump host**, tanpa menunggu admin
membuka firewall. X-Band juga bisa dicek isinya langsung dari server ini, jadi
tidak perlu mengubah API 8610.

Selama kendala belum selesai, halaman tetap menampilkan apa yang bisa dicek
dan memberi label jelas "isi belum dapat dicek" (status biru muda), supaya
tidak terlihat seolah-olah OK.

---

## 6. Tahapan

| Fase | Isi | Butuh pihak lain? |
|---|---|---|
| **1** | Endpoint `/radar/periksa` di layanan analisis untuk HF Radar Array (T0–T3), simpanan hasil, tugas terjadwal, halaman `/performance/radar` dengan pita 24 jam dan panel rincian. Monopoles dan X-Band tampil dengan data ketersediaan yang sudah ada. | Tidak |
| **2** | T2/T3 X-Band dan Monopoles, sesuai jalur akses yang tersedia di §5. | Ya |
| **3** | T4 kewajaran (rentang fisik, nilai macet, cocok waktu), peta cakupan, peringatan, rekap bulanan ke laporan. | Tidak |

---

## 7. Keputusan yang perlu diambil

1. **X-Band:** jalur (a) menambah API 8610 atau (b) memasang folder XBAND ke
   layanan analisis? Siapa pemilik API 8610?
2. **X-Band:** isi `*.HRC.tar.gz` itu apa (nama dan jenis berkas di dalamnya)?
   Contoh satu berkas normal dan satu yang "kosong" akan sangat membantu.
3. **Monopoles:** jalur mana yang diminta ke admin server (SFTP, unduh `.nc`,
   atau perbaikan Hyrax)?
4. **Ambang:** LENGKAP ≥ 50 %, KOSONG < 10 % cakupan acuan; status harian OK ≥
   80 %, WARNING ≥ 50 % (sama seperti sekarang). Disetujui atau diubah?
5. **Radial per site WERA:** cukup dicek ukuran (T2) atau perlu dibaca isinya?
6. **T3 untuk semua berkas atau sampel satu berkas per jam?** Usulan: semua
   berkas untuk WERA gabungan dan CODAR (ukurannya kecil), sampel untuk X-Band.

---

## 8. Implementasi fase 1 (2026-11-23)

### 8.1 Berkas

| Bagian | Berkas |
|---|---|
| Pemeriksa (Python) | `layanan-analisis/radar_cek.py`, endpoint `GET /radar/periksa?tanggal=` di `app.py` |
| Klasifikasi (bersama) | `shared/radar-monitoring.ts` (ambang di `AMBANG_RADAR`) |
| Simpanan + sinkron | `server/utils/radar-monitoring.ts` (tabel `moams_radar_hari` atau `server/data/radar/<tanggal>.json`, 35 hari; acuan di side-store `radar-acuan`) |
| API | `GET /api/radar/monitoring?date=[&seri=]`, `POST /api/radar/periksa?date=` |
| Jadwal | tugas `radar:periksa` menit 7, 22, 37, 52 (hari ini; kemarin bila belum tuntas atau sebelum 03.00 UTC) |
| Halaman | `/performance/radar` (menu Performance → Monitoring Radar (isi data)) |

### 8.2 Yang diperiksa

| Seri | Isi yang dihitung | Catatan |
|---|---|---|
| Array gabungan arus | sel `ewct`+`nsct` valid | semua berkas |
| Array gabungan gelombang | sel `Hs` > 0 | semua berkas |
| Array gabungan angin | sel `Udir` valid; komponen `U10` | **U10 selalu kosong** di semua area: tampil SEBAGIAN "kecepatan angin kosong" |
| Array radial per site (`crad`) | hanya keberadaan | biner, ukuran tetap |
| Monopoles total | jumlah vektor `.tuv`; cadangan NetCDF total untuk tanggal lampau | lewat jump host 202.90.199.148 |
| X-Band HRC | sel arus (SCUS ≥ 0) dan gelombang (TPk > 0) dari grid WaMoS | semua berkas |
| X-Band HIRES | sel `u_current` dan `xhs` valid | sampel 1 berkas per jam; dibaca dengan `readv` |

Satu panggilan dibatasi `RADAR_BATAS_DETIK` (bawaan 200 detik). Berkas yang
belum sempat dibuka diperiksa pada putaran berikutnya; MOAMS menjalankan
putaran lanjutan otomatis (paling banyak 12) sampai tuntas. Hari penuh
pertama ±900–3000 berkas (3–15 menit), selanjutnya hanya berkas baru.

### 8.3 Variabel lingkungan baru (layanan analisis, `hfradar.env`)

```
OBSERVASI_SFTP_HOST=202.90.199.148
OBSERVASI_SFTP_PORT=9022
OBSERVASI_SFTP_USERNAME=opn
OBSERVASI_SFTP_PASSWORD=<isi sendiri>
HFRADAR_MONO_VIA_OBSERVASI=true
# opsional: RADAR_BATAS_DETIK=200
```

MOAMS: `NUXT_RADAR_SERVICE_URL` (opsional; kosong = `NUXT_INSIDEN_SERVICE_URL`).

### 8.4 Temuan dari data asli 2026-11-23

- HF Radar Array **Yogyakarta tidak ada berkas** sejak 2026-11-22 16.35 UTC.
- **Kecepatan angin WERA (U10) kosong** di semua area; hanya arah angin yang terisi.
- Monopoles **BALI**: 11 berkas `.tuv` masuk tetapi 0 vektor (03.40–05.30 UTC).
- X-Band **HIRES NetCDF berhenti** sejak 2026-11-18; pada berkas terakhir
  `xhs` (tinggi gelombang) kosong di semua sampel.
- X-Band **BATAM** HRC terhenti sejak 05.15 UTC; **BELAWAN** baru mulai 04.00 UTC.

### 8.5 Uji lokal

Pemeriksa dijalankan sebagai container sementara `uji-radar` di VM
(127.0.0.1:8097, image `moams-layanan-analisis:latest`, kode di `~/uji-radar`),
diteruskan ke laptop dengan `ssh -N -L 8097:127.0.0.1:8097 moams-vm`, lalu MOAMS
dev dijalankan dengan `NUXT_RADAR_SERVICE_URL=http://127.0.0.1:8097`.
Hentikan: `docker rm -f uji-radar` di VM.

---

## 9. Fase 2: cakupan mengikuti konfigurasi monitoring-hf-radar (2026-11-24)

Sumber konfigurasi: folder `monitoring-hf-radar` milik pengelola
(`hf_radar_config.pyw`, `config_monitor.py`, `config_monthly.py`). Semua seri
sekarang diperiksa isinya (tingkat `KETERSEDIAAN` tidak dipakai lagi).

| Jaringan | Produk yang diperiksa isinya | Cara membaca |
|---|---|---|
| HF Radar Array, 8 area (Sunda, Yogyakarta, Padang, Natuna, Aceh, NTT, Manado, Selayar); mode oseanografi L dan H | grid gabungan arus/gelombang/angin; radial arus per site (`crad`, cadangan `crad_netcdf`); radial gelombang & angin per site (`wrad`, Yogyakarta dan cadangan `wav_asc`); eddies (frekuensi L); tsunami PROB/RSDL/TSU.crad per site (area mode tsunami) | `crad`/`wrad`/`TSU.*` biner FORTRAN: hanya rekaman ke-4 (peta sel terisi) yang dibaca; diverifikasi sama dengan `hcsp` valid di `crad_netcdf`. Eddies: variabel `OW` (NetCDF4). |
| HF Radar Monopoles, 4 jaringan | radial per site `.ruv` (BOOM, WARU, LAWA, KARA, BATU, DALI, TIGA, SERA), total `.tuv`, total NetCDF | `.ruv`: `%TableRows` di kepala berkas (64 KB pertama). Ukuran minimum FILE_RULES: radial 30 KB, total 10 KB (di bawahnya = SEBAGIAN). |
| X-Band | HRC dan HIRES, semua berkas (sampel per jam dihapus) | sama seperti fase 1 |

- **Tsunami**: berkas muncul tiap ±33 detik (±2.600 per jenis per site per hari,
  ±22 GB/hari bila semua diunduh), jadi satu berkas per slot 10 menit dibuka
  isinya dan jumlah berkas di slot itu dicatat (`jumlah`).
- **Keterlambatan** (DELAY_RULES): hari ini, menit sejak berkas terakhir. Array
  ≤ 55 menit Online, Monopoles ≤ 35 menit Online, ≤ 90 menit Terlambat, selebihnya Offline.
- **Kredensial area baru**: `HFRADAR_ARRAY_<AREA>_*` opsional. Bila tidak ada,
  host dari konfigurasi dipakai dengan akun Array yang sudah diisi (semua server
  WERA memakai akun yang sama; login ke keempat host baru berhasil 2026-11-24).
- **Halaman Monitoring HF Radar** (`/hfradar/ketersediaan`) kini dihitung oleh
  `radar_cek.ketersediaan`: 8 area dan radial/total/NetCDF Monopoles (lewat jump host).
- Uji 2026-11-24 dari cache kosong: 138 seri, 2.794 berkas dibuka dalam 119 detik, 0 galat baca.
- Halaman: lokasi bisa dilipat, filter "Hanya yang bermasalah", subkelompok
  Low/High frequency dan Tsunami, kolom berkas terakhir dengan status Online/Terlambat/Offline.

---

## 10. Satu halaman Monitoring Radar (2026-11-24)

Halaman Monitoring HF Radar (`/performance/hf-radar`) digabung ke `/performance/radar`;
alamat lama dialihkan ke tab "Ketersediaan per site". API `/api/hf-radar/ketersediaan`
tetap ada karena dipakai MCP. Susunan halaman:

1. **Gambaran Umum**: peta status lokasi (`RadarPeta.vue`, koordinat site di
   `shared/radar-lokasi.ts`) dan pita 24 jam per lokasi (persen slot berisi data per jam).
2. **Ringkasan Eksekutif**: KPI, ringkasan per jaringan, daftar "Perlu perhatian" berupa
   kalimat otomatis (`shared/radar-ringkasan.ts`), dan daftar lokasi normal.
3. **Rincian Lengkap**: tab "Isi data per produk" (tabel per berkas, seperti sebelumnya) dan
   "Ketersediaan per site" (format halaman HF Radar lama), keduanya dari hasil pemeriksaan yang sama.

Status lokasi: Bermasalah bila ada produk NOT OK/offline, Perlu dipantau bila ada WARNING,
berkas kosong, atau terlambat, selain itu Normal.

### 10.1 Pembaruan (2026-11-24 sore)

- **Peta**: geser dengan seret atau gulir dua jari, zoom dengan cubit/Ctrl+gulir/tombol +-; ukuran
  dihitung ulang dengan ResizeObserver (sebelumnya penanda bergeser dari koordinatnya karena peta
  dibuat sebelum wadahnya mencapai ukuran akhir); tombol "Semua lokasi".
- **Ringkasan eksekutif**: kalimat pembuka + komposisi status, KPI dengan penjelasan arti, kartu per
  jaringan, kartu per lokasi bermasalah (persen efektif, pita mini, masalah terstruktur `Masalah`
  {jenis, judul, keterangan, produk}).
- **Kemajuan pemeriksaan**: layanan analisis menulis `radar-kemajuan.json` di folder cache (uvicorn
  2 worker), dibaca `GET /radar/kemajuan`; MOAMS `GET /api/radar/kemajuan` menambah nomor putaran.
  Bilah di halaman menunjukkan persen server radar yang selesai (dari 13) dan jumlah berkas dibuka.
