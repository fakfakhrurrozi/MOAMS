# Dokumentasi Lengkap MOAMS

## 1. Ringkasan Project

MOAMS (Maritime Observation Asset Management System) adalah platform untuk mengelola aset observasi maritim BMKG. Sistem ini dipakai untuk:

- melihat sebaran aloptama pada dashboard peta;
- memantau status alat dari API monitoring;
- mengelola data aset dan detail sensor;
- mencatat maintenance dan kalibrasi;
- mengelola dokumen teknis;
- membuat rekap dan report;
- mengatur master data, template maintenance, dan akses pengguna.

Versi aktif saat ini menggunakan **Nuxt 4 full-stack**. Artinya frontend dan backend aplikasi berada dalam satu project yang sama.

## 2. Tujuan Sistem

Tujuan utama MOAMS adalah menyediakan satu tempat kerja untuk:

- registry aset observasi maritim;
- detail teknis alat dan sensor;
- histori gangguan alat;
- histori maintenance dan kalibrasi;
- dokumen pendukung;
- dashboard operasional yang mudah dipantau.

## 3. Stack Teknologi

### Aplikasi

- Framework: `Nuxt 4`
- UI: `Vue 3`
- Server API: `Nitro`
- Runtime: `Node.js`
- Peta: `Leaflet`
- Icon: `lucide-vue-next`

### Database dan Infrastruktur

- Database production: `PostgreSQL`
- Reverse proxy: `Nginx`
- Process manager: `systemd`
- Overlay network / akses internal: `Tailscale`
- Publikasi sementara publik: `Tailscale Funnel`
- Opsi domain publik: `Nginx Proxy Manager`

## 4. Struktur Folder Penting

```text
moams-nuxt\
|- app\                             Halaman, layout, komponen UI
|- public\                          Asset publik seperti logo
|- server\
|  |- api\                          Endpoint API internal
|  |- utils\                        Auth, storage, presenter, monitoring
|  \- tasks\                        Task sinkronisasi monitoring
|- shared\                          Konstanta dan helper bersama
|- scripts\                         Importer dan utilitas
|- deploy\                          File deployment Nginx/systemd/docs
|- DOKUMENTASI_LENGKAP_MOAMS.md     Dokumen ini
|- README.md
|- DEPLOYMENT.md
|- MANUAL_PENGGUNA_MOAMS.docx
|- PETUNJUK_TEKNIS_PENGGUNAAN_MOAMS.docx
|- package.json
\- .env.example
```

## 5. Fitur Utama Sistem

### Dashboard

- landing page publik sebelum login;
- dashboard peta aloptama;
- filter berdasarkan kata kunci, kategori, provinsi, status, dan vendor;
- panel status monitoring; klik OK/WARNING/NOT OK memfilter peta ke status itu;
- ringkasan aloptama per kategori/sistem; klik nama sistem memfilter peta ke sistem
  itu, klik OK/NOT OK pada kartu memfilter sistem + status (NOT OK kartu = WARNING +
  NOT OK, sama dengan hitungan kartu);
- VAWS NOT OK tampil di posisi terakhirnya (cincin merah putus-putus, popup menulis
  waktunya);
- panel `Top Issues`, jumlahnya selalu sama dengan angka `NOT OK` pada panel status;
- alert pop-up dan suara bila sumber data monitoring gagal atau berhenti masuk (ikon lonceng di topbar);
- daftar terpisah untuk stasiun API yang belum terdaftar sebagai aset;
- ekspor CSV.

### Aset

- registry aset;
- identitas aset terdiri dari empat field:
  - **Kode Aset**: kode inventaris Direktorat Meteorologi Maritim (MAWS-001,
    AWSM-001, MMS1_VAWS_26, RADAR-001; aset baru tanpa kode mendapat AST-0001);
- MAWS dan AWS Maritim satu kategori (**MAWS**) sejak November 2026 dan dibedakan dari
  kode asetnya: AWS Maritim berkode `AWSM-###`, MAWS tetap `MAWS-###`
  (`shared/maws-awsm.ts`). Pencocokan ke API monitoring, warna peta, dan sumber Laporan
  Kecelakaan Kapal memakai pembeda kode ini, karena sumber datanya tetap berbeda
  (MAWS dari Elasticsearch, AWS Maritim dari API AWS Center);
  - **Nomor Inventaris**: nomor dari pihak lain (ID AWS Center 3000000001, kode site
    radar WARU/BMKG-BTM), atau IMEI bila tidak ada (VAWS, Ocean Float), atau `-`;
  - **Serial Number**: serial number alat utama (Neptune pada VAWS, DCP pada MAWS),
    `-` bila belum diketahui;
  - **WIGOS ID**: identitas stasiun WMO (WMO-No. 1192 elemen 3-06);
- pencarian aset mencakup keempat field dan mengabaikan tanda baca, sehingga
  `MMS1-VAWS#17` menemukan `MMS1_VAWS_17`;
- tab **Kelengkapan Metadata** pada profil dan formulir aset, mengikuti 10 kategori
  WIGOS
  WMO-No. 1192 beserta indikator kelengkapan elemen wajib (lihat
  `deploy/WMO-1192-METADATA.md`);
- kecamatan, kelurahan/desa, dan sumber dana aset;
- kontak tambahan per aset (misalnya kru kapal dan kantor operator VAWS);
- dokumen PKS dapat dilampirkan langsung dari Edit Aset, berupa berkas atau
  tautan (Google Drive, Google Docs, OneDrive, dan lainnya). Dokumen PKS adalah
  dokumen kategori PKS milik aset, jadi yang dilampirkan dari Edit Aset muncul di
  menu Documents dan sebaliknya; di halaman aset tautannya dapat diklik. Tautan
  yang ditulis di Catatan PKS dipindah otomatis menjadi dokumen PKS;
- ketinggian sensor dari permukaan dicatat dalam cm, sesuai diagram stasiun;
- detail alat bertab;
- detail sensor lengkap, termasuk pabrikan, model, serial number, dan IMEI modem;
- **Katalog Sensor**: spesifikasi baku per jenis sensor (Master Data > Katalog Sensor).
  Di tab Detail Alat, dropdown `Tambah dari Katalog Sensor` menambah sensor yang
  spesifikasinya langsung terisi, dan `Isi dari katalog` pada judul sensor mengisi
  sensor yang sudah ada (katalog dengan pabrikan, model, dan besaran yang sama ditandai
  `★ Sesuai model`). Nama/Label Sensor ikut disamakan dengan nama katalog, dan isian
  katalog diambil ulang dari server tepat saat dipilih (perubahan katalog di tab lain
  langsung terpakai). Nilai **disalin** ke sensor, bukan dirujuk, sehingga perubahan
  katalog tidak mengubah aset kecuali lewat `Terapkan ke aset` (mode timpa juga
  menyamakan nama/label sensor). Field yang berbeda per
  lokasi ditandai `MANUAL` dan tidak pernah diisi katalog: status, serial number, IMEI,
  titik pemasangan, ketinggian, flag kualitas data, observer, dan penjelasan. Sensor
  baru berstatus Operasional dengan flag Belum Dievaluasi;
- perangkat pendukung (DCP, modem, catu daya, papan elektronik) tercatat bersama
  sensor tanpa besaran terukur;
- ringkasan sensor di tab Detail Alat: serial number, tanggal terpasang, dan
  tanggal kalibrasi terakhir per sensor;
- Log Penggantian Sensor di tab Detail Alat;
- metadata stasiun dan metadata WMO;
- tab `Koneksi Monitoring`: penautan aset ke stasiun API, lengkap dengan status tautan,
  saran stasiun, dan pencarian stasiun bila namanya berbeda;
- pencocokan otomatis aset ke stasiun API dari kategori dan nama aset;
- kolom tindak lanjut Top Issues;
- riwayat status tidak aktif.

### Maintenance

- tambah/edit maintenance;
- checklist maintenance dinamis, diringkas: Checklist Umum dalam satu kotak per bagian, dan
  tabel **Sensor dan Aktivitas Sensor** (satu baris per sensor: centang dikerjakan,
  aktivitasnya, tombol Ganti untuk penggantian unit). Aktivitas yang dicentang menandai
  sensornya; sensor yang dilepas melepas aktivitasnya;
- pengurang input berulang: Salin isian dari maintenance terakhir (aset dan jenis sama),
  Susun deskripsi dari checklist, tombol centang/kosongkan semua, serta tim/teknisi dan
  durasi terakhir diingat per peramban (localStorage);
- template maintenance berbasis kategori alat, jenis maintenance, dan sensor;
- deteksi sensor terdampak dari checklist;
- penggantian sensor: unit lama dan unit baru dicatat pada maintenance, lalu
  identitas sensor di Detail Alat ikut diperbarui;
- satu bagian **Lampiran Maintenance** untuk foto, dokumen, dan tautan: satu pemilih
  berkas (gambar jpg/png/webp/heic menjadi foto, berkas lain menjadi dokumen; tetap dikirim
  sebagai field `photos` dan `documents`) dan satu kolom tautan, dengan satu daftar lampiran;
- Catatan Teknisi (temuan/rekomendasi) tepat di bawah Deskripsi Pekerjaan.

### Konfirmasi tindakan penting

Dialog konfirmasi bersama `app/components/ConfirmDialog.vue` (dipasang di `app.vue`),
dipanggil lewat `useConfirmDialog().confirmDialog({ title, message, details, tone })`
(`app/composables/useConfirmDialog.ts`). Tidak ada lagi `confirm()` bawaan peramban.

- Batal/tutup form dan pindah halaman bertanya hanya bila form berubah (pembanding
  `snapshotForm` saat form dibuka). `useUnsavedChangesGuard` memasang
  `onBeforeRouteLeave` dan `beforeunload`; `izinkanKeluar()` dipanggil sesudah Simpan atau
  Batal yang disetujui. Editor maintenance/kalibrasi/dokumen mengekspos
  `mintaBuangPerubahan()` agar halaman tidak mengganti form yang sedang diisi.
- Setiap Simpan meminta konfirmasi berisi ringkasan isian yang berubah (label dari
  `app/utils/label-isian.ts`, pembanding `isianBerubah`/`ringkasSensor` di
  `app/utils/konfirmasi.ts`). Jendela berwarna kuning dan dampaknya dirinci bila berdampak ke
  data lain: sensor dihapus, status/kode/kategori/nama aset berubah, penggantian sensor,
  foto/dokumen tersimpan dihapus, catatan dipindah ke aset lain, role/status akun berubah,
  label master data yang sedang dipakai diubah.
- Dokumen PKS di Edit Aset (`AssetPksDocuments.vue`) tidak lagi tersimpan seketika: lampiran
  baru dan dokumen yang ditandai hapus ditampung, lalu dikirim lewat `commit(assetId)` setelah
  aset tersimpan. Batal membuang semuanya.
- Formulir Edit Aset memegang salinan data aset (bukan objek yang sama dengan tampilan), jadi
  isian yang belum disimpan tidak mengubah tampilan profil.
- Hapus dan nonaktifkan selalu bertanya; isi dampaknya di `app/utils/konfirmasi.ts`
  (`dampakHapusMaintenance`, `dampakHapusDokumen`).

### Kalibrasi

- tambah/edit kalibrasi;
- sensor yang dikalibrasi;
- vendor/laboratorium;
- nomor sertifikat;
- masa berlaku;
- upload dokumen kalibrasi;
- tanggal kalibrasi terakhir tampil per sensor di Detail Alat. Kalibrasi yang
  lebih tua dari tanggal penggantian sensor ditandai milik unit lama.

### Dokumen

- upload dokumen dari komputer, boleh lebih dari satu berkas per dokumen. Bila Google Drive
  dikonfigurasi, berkas dokumen (Documents, PKS, Maintenance, Kalibrasi) dikirim ke Shared
  Drive `MOAMS/<Kategori Aloptama>/<Kode - Nama Aloptama>` (tanpa aset: `Dokumen Umum`) dan
  halaman menampilkan tautan Google Drive; foto maintenance tetap di server. Lihat bagian
  "Google Drive" di Environment Variable;
- kategori dokumen (Master Data `DOCUMENT_CATEGORY`): BAST dan Berita Acara, Dokumen PKS,
  Foto Instalasi, Kalibrasi, Maintenance, Manual Book/SOP/Wiring Diagram, Lainnya. Daftar
  diurutkan abjad dengan pilihan `Lainnya` (nilai `OTHER` atau label berakhiran "Lainnya")
  selalu paling bawah (`catalogItems`). Kategori bawaan memakai id tetap
  `catalog-dokumen-<nilai>`;
- dokumen umum yang tidak terikat aset mana pun, beserta filter pemiliknya;
- tautan Google Docs/Drive sebagai alternatif unggahan;
- edit metadata dokumen, menambah berkas, atau mengganti seluruh berkas lama;
- hapus dokumen sekaligus file-nya (berkas di Google Drive dipindah ke Sampah Shared Drive);
- unduh/buka dokumen dari sistem;
- tautan pada deskripsi otomatis menjadi pranala yang dapat diklik.

### Performance

Lima halaman monitoring pada dropdown menu `Performance`:

- `Aloptama Terdekat`: mencari aloptama tetap dan kapal VAWS terdekat dari titik kejadian;
- `Monitoring VAWS`: status per jam, performance 24 jam, jalur kapal, dan mutu data;
- `Monitoring MAWS`: status stasiun, akurasi, parameter cuaca, dan mutu data;
- `Monitoring AWS Maritim`: status, SLA, parameter cuaca, dan QC AWS Maritim non MMS;
- `Monitoring X-Band`: ketersediaan data HRC per slot 10 menit beserta riwayatnya;
  penjelasan "Cara membaca halaman ini" ada di atas halaman (ikon i, klik untuk
  membuka/menutup).

Tabel Station Status (MAWS, AWS Maritim) dan Status Kapal (VAWS) tampil utuh tanpa
geser ke samping atau gulir di dalam tabel; peta di sebelahnya menempel saat halaman digulir.

Grafik batang Parameter QC Performance menuliskan nilai di ujung tiap batang, menampilkan
nilai 0% sebagai batang tipis, dan memunculkan tooltip di sepanjang baris stasiun
(termasuk stasiun 0%), dengan legenda warna Baik/Sedang/Buruk di bawahnya. Grafik jumlah
station per hari mengikuti cara yang sama.

Seluruh halaman Performance menyimpan dan menampilkan 30 hari terakhir.

### Menu utama

Sejak 19 November 2026 navigasi berisi lima menu, semuanya dropdown (`baseNav` di
`app/layouts/default.vue`):

| Menu | Isi | Klik mouse membuka |
|---|---|---|
| Dashboard | Jaringan Aloptama (`/`), Visualisasi Aset (`/dashboard/aset`) | `/` |
| Performance | Aloptama Terdekat, Monitoring VAWS/MAWS/AWS Maritim/X-Band/HF Radar | `/performance/terdekat` |
| Produk Satelit | Ringkasan Produk dan halaman tiap produk | `/satelit` |
| Aloptama | Assets, Aloptama Portable, Maintenance, Calibration, Suku Cadang, Documents | `/assets` |
| Reports | Laporan Kecelakaan Kapal | `/reports/kecelakaan-kapal` |

Halaman baru cukup ditambahkan ke daftar anak menunya (`dashboardLinks`, `aloptamaLinks`, dan
seterusnya); dropdown desktop dan panel ponsel ikut otomatis. Menu dan sub-halaman yang aktif
ditentukan dari alamat yang paling spesifik (mis. `/assets/ast-1` menandai Aloptama → Assets,
`/satelit/sst` hanya menandai SST). Alamat halaman tidak berubah.

### Suku Cadang (`/suku-cadang`)

- **Barang** (`data.spareParts`): satu baris per jenis barang, kode otomatis `SC-###`, kategori, jenis sensor yang cocok,
  pabrikan/model, part number, satuan, stok minimum, kategori aset pemakai. Barang yang sudah bertransaksi hanya bisa
  diarsipkan (riwayat tetap); barang tanpa transaksi boleh dihapus.
- **Stok dihitung dari buku besar** (`data.sparePartLogs`), per lokasi gudang, tidak pernah disimpan langsung. Jenis transaksi:
  Masuk, Keluar, Mutasi antar gudang (dua baris dengan `transferId` sama), Penyesuaian (stock opname: isi hasil hitung fisik,
  selisih dicatat), dan Pemakaian maintenance. Stok ≤ minimum ditandai menipis.
- **Terhubung ke Maintenance**: pada penggantian sensor, "Unit Baru Diambil dari" memilih barang + gudang (barang dengan jenis sensor
  sama diurutkan di atas, pabrikan/model terisi otomatis); bagian "Suku Cadang Lain yang Dipakai" untuk barang lain. Disimpan di
  `MaintenanceLog.sparePartUsage`; `syncSparePartUsage` (`server/utils/spare-parts.ts`) membuat ulang baris buku besar milik
  maintenance itu setiap simpan/ubah/hapus, menolak pemakaian melebihi stok, dan mengembalikan stok saat maintenance dihapus.
- Master Data baru (bagian Suku Cadang): **Lokasi Gudang** (`WAREHOUSE`, bawaan Gudang Pusat), **Kategori Suku Cadang**, **Satuan**.
  Entri yang masih dipakai transaksi/barang tidak dapat dihapus.
- API: `GET/POST /api/spare-parts`, `PUT/DELETE /api/spare-parts/:id`, `POST /api/spare-parts/:id/transaksi`,
  `GET /api/spare-parts/logs` (filter barang, gudang, jenis, aset, maintenance, tanggal).

### Aloptama Portable (`/portable`, `/portable/:id`)

- **Terpisah dari Asset Registry**: portable tidak tampil di `/assets` (`/api/assets?portable=0`), ditambah dan diubah hanya
  dari halaman Aloptama Portable (`components/portable/PortableForm.vue`). Datanya tetap aset (`Asset.portable`), sehingga
  maintenance, kalibrasi, dan suku cadang memakai modul yang sama. Kode otomatis `PRT-###`. Tautan lama `/assets/:id`
  dialihkan ke `/portable/:id`, dan `/assets/new?portable=1` ke `/portable?baru=1`.
- **Foto alat**: daftar menampilkan foto utama tiap alat; halaman detail punya galeri (tambah, jadikan utama, hapus; maks. 12).
  Foto diperkecil di browser (≤ 1600 px, JPEG 85%), disimpan di server (`uploads/portable-photos`, scope dokumen
  `PORTABLE`, tidak dikirim ke Google Drive dan tidak tampil di Documents).
  API: `POST /api/portable/:id/foto`, `PUT/DELETE /api/portable/:id/foto/:fotoId`.
- **Detail** (`GET /api/portable/:id`): data alat, sensor, penggunaan berjalan, log penggunaan, riwayat maintenance dan kalibrasi.
- Tidak ikut peta Jaringan Aloptama, pencocokan monitoring, maupun Aloptama Terdekat.
- **Ketersediaan**: Tersedia, Sedang digunakan (ada penggunaan tanpa tanggal selesai), Dalam maintenance (status aset), Tidak aktif.
- **Log penggunaan** (`data.portableUsage`): kegiatan, lokasi (opsional provinsi/koordinat), penanggung jawab, kontak, mulai, rencana
  selesai, tanggal kembali, kondisi dan catatan pengembalian. Periode satu portable tidak boleh bertumpang tindih; yang melewati
  rencana kembali ditandai "Terlambat kembali". API: `GET /api/portable`, `GET/POST /api/portable/usage`, `PUT/DELETE /api/portable/usage/:id`.

### HF Radar Array AOI 2, 6, 8 (migrasi `hf-radar-aoi-baru-2026-11`)

- Menambah site Opu Karajeng dan Merpati (AOI 2 Perairan Selayar), Javasindo dan Bancaran (AOI 6 Perairan Jawa Timur), Apiapi dan
  Lamaru (AOI 8 Perairan IKN), dengan koordinat dari sistem WERA/Google Earth (19 Nov 2026).
- Mengisi kabupaten/kota dan provinsi site Array yang masih "Belum Teridentifikasi" (dari koordinat); isian pengguna tidak ditimpa.
- `server/utils/hf-radar-sites.json` dirapikan: label Monopoles Selat Sunda/Lombok yang tertukar, bujur Glagah, kode site CODAR
  (Dali, Batu, Sera, Tiga, Waru, Boom, Kara, Lawa).

### Visualisasi Aset (`/dashboard/aset`)

- Ringkasan angka (aloptama tetap, % aktif, portable, maintenance 30 hari, kalibrasi perlu tindakan, stok menipis) dan grafik:
  komposisi (kategori, status, kondisi, pabrikan 10 teratas), sebaran (provinsi 15 teratas, tabel lengkap) dan umur/tahun pengadaan,
  maintenance per bulan menurut jenis (12 bulan), status kalibrasi, daftar kalibrasi perlu tindakan dan aset > 1 tahun tanpa maintenance,
  pemakaian suku cadang per bulan, stok per gudang, stok menipis, ketersediaan portable.
- Setiap grafik punya tombol **Tabel**; warna kategorikal berurutan tetap (tervalidasi buta warna), warna status hanya untuk status
  dan selalu disertai label. Agregat dari `GET /api/dashboard/aset`; komponen grafik `app/components/aset/GrafikBatang.vue`.
- "Dashboard Utama" kini bernama **Jaringan Aloptama** (peta aloptama tetap).

### Tampilan ponsel dan tablet

- **Navigasi** (≤ 1100 px): menu pindah ke tombol **Menu** di kanan atas; panelnya memuat kelima
  menu sebagai grup yang dibuka dengan ketukan (grup halaman yang sedang dibuka langsung terbuka).
  Panel tertutup saat pindah halaman, ketuk di luar, atau tombol Esc.
- **Layar sentuh lebar** (tablet lanskap > 1100 px): ketukan tombol dropdown membuka/menutup daftar
  halamannya. Hover dan klik-ke-halaman-pertama hanya untuk mouse pada perangkat yang mendukung hover
  (`(hover: hover)`), sehingga perangkat sentuh yang mengirim event bergaya mouse tetap bisa memilih halaman.
- **1101–1599 px**: teks brand dan nama pengguna disembunyikan (logo dan avatar saja) agar kelima
  menu muat satu baris; mulai 1600 px semuanya tampil.
- **Tabel** (`app/plugins/tabel-ponsel.client.ts`): di layar ≤ 720 px, tabel di dalam `.table-wrap`
  dengan ≥ 5 kolom, atau yang tetap lebih lebar dari wadahnya, tampil sebagai kartu "Judul: nilai".
  Label diambil otomatis dari judul kolom. Kecualikan tabel dengan kelas `tanpa-kartu`
  (sudah dikecualikan: matriks slot X-Band, tabel sensor maintenance).
- **Dashboard ponsel**: bilah berisi kolom cari, tombol **Filter** (kategori, provinsi, status, vendor
  di panel), reset, dan ekspor.
- **Lainnya**: kolom isian 16 px (iOS tidak memperbesar halaman saat diketuk), teks panjang
  (URL galat) dipatahkan, judul panel dan deret tombol boleh turun baris, tab aset dan tab produk
  satelit turun baris (tidak perlu digeser).
- Diuji (19 Nov 2026) pada lebar 360 dan 390 px (Chrome, sentuh), iPhone 13 (WebKit), tablet 820 px,
  tablet sentuh 1366 px, dan desktop 1100–1920 px: 26 halaman tanpa geser samping dan tanpa galat.

### Halaman yang Diparkir

Halaman `Reports` dinonaktifkan pada 29 September 2026 karena belum dikembangkan.
Berkasnya disimpan di `parked/reports-page/` beserta cara menghidupkannya kembali.

### Panel Admin

Halaman terpisah di `/admin` dengan layout sendiri (`app/layouts/admin.vue`):
sidebar kiri, header dengan breadcrumb, tombol `Kembali ke Aplikasi` dan `Logout`.
Hanya Superadmin (middleware `app/middleware/superadmin.ts`; API-nya tetap memakai
`requireSuperadmin`). Dibuka dari ikon gear > `Panel Admin`.

| Alamat | Isi |
| --- | --- |
| `/admin` | Ringkasan: jumlah pengguna, master data, template, aset; status sistem (penyimpanan, snapshot monitoring, trajectory VAWS) |
| `/admin/master-data` | Master data; kelompok aktif tersimpan di `?group=`. Kelompok `?group=SENSOR_CATALOG` adalah Katalog Sensor (Detail Alat) |
| `/admin/template-maintenance` | Template checklist maintenance |
| `/admin/pengguna` | Pengguna & Akses: tambah akun, role, aktif/nonaktif, reset password, pencarian |

Alamat lama `/administration?section=users|catalogs|templates` dialihkan ke halaman
yang sesuai.

#### Katalog Sensor

Disimpan di `sensorTemplates` pada `moams_state`. Definisi field ada di
`shared/sensor-template.ts` (`TEMPLATE_SENSOR_FIELDS` diisi katalog,
`MANUAL_SENSOR_FIELDS` diisi per lokasi, `IDENTITY_SENSOR_FIELDS` = nama, pabrikan,
model, besaran). Kunci pencocokan sensor ke katalog: pabrikan + model + besaran;
perangkat tanpa pabrikan dan model (panel surya, baterai, rain gauge MAWS) dicocokkan
lewat nama + besaran (`sensorTemplateKey`).

Aset acuan bawaan adalah MAWS Bajoe (`defaultReferenceAsset`): migrasi membuat katalog
dari ke-18 sensornya, dan tombol `Ambil dari Aset Acuan` menyamakan katalog lagi bila
Detail Alat Bajoe (atau aset lain yang dipilih) diperbarui.

Antarmuka: form edit katalog terbuka di bawah barisnya (`SensorCatalogForm.vue`), baris
ditandai `Sedang diedit`, isian yang berubah ditandai `DIUBAH`, dan setelah disimpan baris
ditandai `Tersimpan` beserta isian yang berubah. Di Detail Alat, memilih katalog
menampilkan kartu konfirmasi (termasuk peringatan sensor sejenis); setelah `Tambahkan
Sensor`, sensor baru digulir ke layar dan disorot.

| API | Akses | Isi |
| --- | --- | --- |
| `GET /api/sensor-templates` | semua pengguna login | katalog aktif; `?includeInactive=1` untuk Superadmin |
| `POST /api/sensor-templates`, `PUT/DELETE /api/sensor-templates/:id` | Superadmin | tambah, ubah, aktif/nonaktif, hapus |
| `POST /api/sensor-templates/:id/apply` | Superadmin | salin spesifikasi ke semua sensor yang cocok; `mode` = `empty` (hanya field kosong) atau `overwrite`; `preview: true` hanya menghitung. Field identitas dan MANUAL tidak diubah. Cadangan `sebelum-terapkan-katalog-<model>` dibuat sebelum menulis |
| `POST /api/sensor-templates/from-asset` | Superadmin | katalog dari aset acuan (`assetId`, bawaan MAWS Bajoe); `mode` = `empty` atau `overwrite` (menyamakan katalog dengan aset); `applyToAssets: true` sekaligus mengisi kolom kosong sensor sejenis di aset lain; `preview: true` hanya menghitung. Cadangan `sebelum-katalog-dari-<kode>` dibuat sebelum menulis |

#### Batas panjang isian

Batas diperlebar agar keterangan panjang tidak terpotong (sebelumnya beberapa isian
MAWS terpotong tepat di 1000 karakter):

| Jenis isian | Batas |
| --- | --- |
| Teks panjang (textarea): prinsip kerja, karakteristik kinerja, siting, catatan, deskripsi, tindak lanjut Top Issue, dan lainnya | 10000 |
| Isian pendek yang sebelumnya ≤ 200 | 500 |
| Isian pendek yang sebelumnya ≤ 300 (program pengukuran, waktu observasi, alasan penggantian) | 1000 |
| Isian pendek yang sebelumnya ≤ 500 (metode averaging, spesifikasi instrumen) | 2000 |
| Nama sensor, nama data master | 200 |
| Tidak diubah: Kode Aset, Nomor Inventaris (60), WIGOS ID, IMEI (40), telepon kontak (60), username | tetap |

Validasi server mengikuti batas yang sama (`server/utils/sensors.ts`,
`server/utils/asset-validation.ts`, `server/api/catalogs/`).

## 6. Role Pengguna

Definisi peran dan hak ada di satu tempat, `shared/peran.ts`, dan dipakai server
(`requireIzin` di `server/utils/auth.ts`) maupun tampilan (`useIzin()`). Server selalu
memeriksa ulang; menyembunyikan tombol hanya untuk kenyamanan. Ringkasan hak juga
tampil di Panel Admin → Pengguna & Akses.

| Hak | Superadmin | Admin | UPT | Teknisi | Public |
|---|:-:|:-:|:-:|:-:|:-:|
| Melihat data dan monitoring | ✓ | ✓ | ✓ | ✓ | ✓ |
| Input & ubah maintenance (ganti sensor, pemakaian suku cadang) | ✓ | ✓ | ✓ | ✓ | – |
| Input & ubah kalibrasi | ✓ | ✓ | ✓ | ✓ | – |
| Catat penggunaan alat portable | ✓ | ✓ | ✓ | ✓ | – |
| Tambah & ubah aset (termasuk foto portable) | ✓ | ✓ | ✓ | – | – |
| Unggah & ubah dokumen | ✓ | ✓ | ✓ | – | – |
| Suku cadang & transaksi stok | ✓ | ✓ | ✓ | – | – |
| Laporan kecelakaan kapal | ✓ | ✓ | ✓ | – | – |
| Hapus data | ✓ | ✓ | – | – | – |
| Panel Admin: pengguna, master data, template, MCP | ✓ | – | – | – | – |

Catatan:

- **Admin** adalah nama baru untuk Member. Akun berperan `MEMBER` otomatis dibaca
  sebagai `ADMIN` (normalisasi saat data dibaca).
- **Hapus aset** (Superadmin/Admin) menghapus aset beserta maintenance, kalibrasi,
  dokumen/foto, log penggunaan portable, dan riwayat status operasionalnya. Pemakaian
  suku cadang lewat maintenance dikembalikan ke stok. Pengguna harus mengetik kode aset,
  dan cadangan data dibuat otomatis (`moams_state_backups`, label
  `sebelum-hapus-aset-<kode>`). Aset yang sudah tidak beroperasi sebaiknya diubah statusnya saja.
- **Hapus pengguna** khusus Superadmin, dengan mengetik username. Superadmin tidak
  dapat menghapus akunnya sendiri dan sistem harus menyisakan minimal satu Superadmin
  aktif. Catatan buatan pengguna tetap ada; akses MCP-nya ikut dicabut.
- Lewat MCP, hapus dan aksi massal tetap khusus Superadmin (tingkat PENUH). Peran lain
  dibatasi hingga TULIS, dan hak per peran di atas tetap berlaku.

## 7. Akun Development Saat Ini

```text
Username: observasi
Password: Observasi@2026
Role: Superadmin
```

Catatan:

- akun ini cocok untuk development dan uji coba;
- untuk production, password sebaiknya diganti secara berkala;
- jangan gunakan akun bersama untuk operasional harian.

## 8. Menjalankan Project di Lokal

Masuk ke folder aplikasi:

```powershell
cd E:\01. TK 1\Proj\Cobalagi\moams-nuxt
```

Install dependency:

```powershell
npm install
```

Jalankan development server:

```powershell
npm run dev
```

Secara default Nuxt dapat berjalan di:

```text
http://127.0.0.1:3000/
```

Namun pada project ini sebelumnya sering dipakai juga:

```text
http://127.0.0.1:3010/
```

Jika port sedang dipakai, Nuxt dapat diarahkan ke port tertentu:

```powershell
npm run dev -- --port 3010
```

## 9. Environment Variable

Contoh environment dari file `moams-nuxt/.env.example`:

```env
NUXT_SESSION_SECRET=change-this-long-random-secret
NUXT_HOST=0.0.0.0
NUXT_PORT=3000
NUXT_MONITORING_API_URL=http://202.90.199.148:8610
DATABASE_URL=postgresql://moams_app:change-this-password@127.0.0.1:5432/moams
NUXT_ES_PERFORMANCE_URL=https://mms.bmkg.go.id/seecharts/api/console/proxy
NUXT_ES_PERFORMANCE_USERNAME=akun-elasticsearch
NUXT_ES_PERFORMANCE_PASSWORD=sandi-elasticsearch
NUXT_DOCUMENT_UPLOAD_DIR=/home/bmkg_obs/apps/shared/uploads
```

Variabel penting:

- `NUXT_SESSION_SECRET`: secret untuk session login;
- `NUXT_HOST`: host aplikasi;
- `NUXT_PORT`: port aplikasi;
- `NUXT_MONITORING_API_URL`: alamat API monitoring (port 8610);
- `DATABASE_URL`: koneksi PostgreSQL;
- `NUXT_ES_PERFORMANCE_URL`, `NUXT_ES_PERFORMANCE_USERNAME`, `NUXT_ES_PERFORMANCE_PASSWORD`:
  kredensial Elasticsearch. **Wajib** untuk Monitoring VAWS, Monitoring MAWS, jalur kapal,
  dan bagian kapal pada Aloptama Terdekat. Tanpa kredensial ini halaman tersebut menolak
  dengan pesan yang menyebutkan penyebabnya;
- `NUXT_DOCUMENT_UPLOAD_DIR`: folder berkas unggahan, diletakkan di luar folder release.
  Bila Google Drive aktif, dokumen hanya singgah di sini sampai terkirim; foto maintenance
  tetap tersimpan di sini;
- `NUXT_GDRIVE_CREDENTIALS_FILE`, `NUXT_GDRIVE_ROOT_FOLDER_ID`: Google Drive untuk dokumen
  unggahan (lihat di bawah). Bila salah satu kosong, dokumen disimpan di server seperti sebelumnya;
- opsional: `NUXT_XBAND_DIR`, `NUXT_AWS_MARITIM_DIR`, `NUXT_VAWS_TRAJECTORY_DIR`
  (hanya dipakai bila `DATABASE_URL` kosong), serta `NUXT_REPORT_SYNC_ON_START`.

### Google Drive (dokumen unggahan)

- Service account `drive-moams@n8n-surat.iam.gserviceaccount.com` (project Google Cloud
  `n8n-surat`, Google Drive API aktif) adalah anggota Shared Drive `tk7.pusmar` dengan peran
  Content manager. Folder induk: `MOAMS` (ID di `NUXT_GDRIVE_ROOT_FOLDER_ID`).
- Kunci JSON service account disimpan di server, di luar folder release, hanya dapat dibaca
  akun layanan, dan path-nya diisi pada `NUXT_GDRIVE_CREDENTIALS_FILE`.
- Alur (`server/utils/drive-sync.ts`): berkas disimpan sementara di server dengan tanda
  `pending`, langsung dikirim saat Simpan, lalu salinan di server dihapus. Bila Drive tidak
  dapat diakses, halaman menampilkan pesan "belum terkirim", berkas tetap di server, dan
  tugas `drive:sync` mengirim ulang tiap 5 menit (juga saat server menyala). Lebih dari 20
  menit tertunda memicu alert sistem "Dokumen belum terkirim ke Google Drive".
- Status Drive (ID/tautan berkas, percobaan gagal) disimpan di penyimpanan terpisah
  `moams_side_state` (nama `drive`), bukan di data utama, agar proses latar tidak menimpa
  perubahan pengguna. Posisi terakhir VAWS memakai mekanisme yang sama (nama `vaws-posisi`).
- Berkas Drive yang dokumennya dihapus di MOAMS dibuang ke Sampah Shared Drive (dapat
  dipulihkan 30 hari). Tautan lama `/api/files/<id>` dialihkan ke Google Drive.
- Berkas lama yang sudah ada di server sebelum fitur ini tidak dipindah otomatis.

Tanpa `DATABASE_URL` (lokal), data disimpan di `server/data/moams-data.json`:

- data contoh (6 aset) hanya dibuat bila berkas itu **belum ada**. Berkas yang ada
  tetapi gagal dibaca dibaca ulang beberapa kali lalu menghasilkan galat 500; berkas
  tidak pernah ditimpa data contoh;
- penulisan diantrikan dan atomik (berkas sementara lalu rename), dengan kunci
  baca/tulis di dalam proses, sehingga pembacaan tidak pernah melihat berkas setengah
  tertulis. Jangan menjalankan dua server pada folder data yang sama.

## 10. Integrasi Monitoring API

Dua API monitoring tersedia:

```text
http://202.90.199.148:8606/   laporan harian VAWS, MAWS, HF Radar, dan X-Band (versi 1.0)
http://202.90.199.148:8610/   laporan harian dan per jam seluruh peralatan (versi 1.1)
```

MOAMS membaca dari port **8610** karena isinya mencakup seluruh peralatan sekaligus
menyediakan laporan per jam. Angka harian VAWS dan MAWS pada kedua port sudah diperiksa
dan hasilnya sama, sehingga port 8606 tidak perlu dikonfigurasi terpisah.

Pemakaian di sistem:

| Sumber | Dipakai oleh | Jadwal |
| --- | --- | --- |
| `/daily/all-equipment/report` | snapshot dashboard, panel Status, Top Issues, log alat tidak aktif | pukul 12.00 WIB, diulang tiap jam sampai 23.00 bila gagal |
| `/hourly/xband/report` dan `/daily/xband/report` | Monitoring X-Band | tiap 10 menit, disimpan 30 hari |
| `/hourly/aws-center/report` dan `/daily/aws-center/report` | Monitoring AWS Maritim | tiap 10 menit, disimpan 30 hari |
| Elasticsearch `mms-vaws-sterela` | Monitoring VAWS, jalur kapal, Aloptama Terdekat | tiap 5 menit, disimpan 30 hari |
| Elasticsearch `mms-maws-ott` | Monitoring MAWS | diambil saat halaman dibuka |

Catatan:

- Dashboard tidak pernah menunggu API monitoring bila snapshot sudah ada. Snapshot
  dianggap perlu diperbarui hanya bila tarikan pukul 12.00 WIB hari ini belum berhasil
  atau snapshot lebih dari 30 jam; pembaruan berjalan di latar belakang, satu per satu,
  dengan jeda 10 menit setelah gagal. Hanya instalasi baru tanpa snapshot yang menunggu
  tarikan pertama;
- HF Radar Monopoles: API melaporkan satu stasiun gabungan per lokasi (BALI, KALA,
  BADA, SEGA) dari dua site radial. Kedua aset site ditautkan ke stasiun yang sama
  sehingga statusnya sama, sedangkan metadata tetap per site;
- HF Radar Array: status memakai laporan arus "Combined" per AOI (Sunda, Natuna,
  Padang, Yogyakarta). Laporan per site High/Low diabaikan pada Dashboard; bila satu
  AOI punya Combined Low dan High, yang dipakai Combined Low;
- posisi VAWS di Dashboard adalah yang terbaru di antara: posisi stasiun pada snapshot
  monitoring, titik terakhir tabel `vaws_positions` (riwayat trajectory 30 hari, cache 5
  menit), dan `lastKnownPosition` pada aset. `lastKnownPosition` diperbarui setiap
  sinkronisasi trajectory selesai, sehingga kapal yang mati lebih dari 30 hari tetap
  punya posisi terakhir. Aset VAWS dengan status bukan NORMAL/WARNING diberi
  `positionIsLastKnown: true`;
- alert sumber data (`GET /api/alerts`, `server/utils/system-alerts.ts`, ambang di
  `shared/system-alerts.ts`): dievaluasi tiap 45 detik (cache), pemeriksaan MAWS ke
  Elasticsearch tiap 5 menit. Per sumber diperiksa: sinkron gagal (X-Band/AWS > 35 menit,
  VAWS > 20 menit tanpa sinkron berhasil), data berhenti (laporan harian belum masuk
  sampai 13.00 WIB atau > 30 jam; laporan per jam > 3 jam; VAWS/MAWS > 2 jam tanpa
  data baru), dan laporan kosong (seluruh stasiun 0 data pada jam terakhir).
  `app/components/SystemAlertWatcher.vue` di topbar memeriksa tiap menit untuk pengguna
  selain Public: pop-up + alarm Web Audio (diulang 30 detik sampai ditandai), pengingat
  1 jam, pemberitahuan pulih, notifikasi desktop, dan alert "server MOAMS tidak dapat
  dihubungi" setelah 2 kali gagal. Tanda "sudah dilihat" disimpan di localStorage per
  komputer;
- bila port API berubah, cukup ubah `NUXT_MONITORING_API_URL`;
- API menunda laporan per jam selama satu jam, sehingga data terbaru wajar berumur satu
  sampai dua jam. Halaman monitoring menuliskan jam yang sedang dinilai;
- jam yang laporannya belum terbit ditandai `Belum ada laporan`, bukan dianggap alat mati;
- pencocokan aset ke stasiun memakai pilihan manual bila ada, lalu kecocokan nama. Satu
  stasiun hanya dicocokkan otomatis ke satu aset.

## 11. Database

### Development

Pada fase development, sistem bisa menggunakan sumber data lokal sebagai fallback.

### Production

Production aktif memakai PostgreSQL. Tabel dibuat otomatis oleh aplikasi saat pertama
dijalankan, sehingga tidak ada langkah migrasi manual:

| Tabel | Isi |
| --- | --- |
| `moams_state` | seluruh data aplikasi (aset, maintenance, kalibrasi, dokumen, pengguna, master data) |
| `vaws_positions`, `vaws_sync_state` | riwayat posisi kapal VAWS 30 hari dan status sinkronisasinya |
| `xband_reports`, `xband_sync_state` | laporan X-Band per jam dan harian, 30 hari |
| `aws_maritim_reports`, `aws_maritim_sync_state` | laporan AWS Maritim per jam dan harian, 30 hari |

Laporan yang lebih tua dari 30 hari dihapus otomatis pada setiap sinkronisasi.

### Migrasi data

Perubahan isi data yang perlu dijalankan sekali (bukan perubahan tabel) ditulis
sebagai migrasi di `server/utils/migrations/`. Migrasi dijalankan otomatis saat
server menyala, lalu namanya dicatat di `appliedMigrations` pada `moams_state`
sehingga tidak diulang dan tidak menimpa perubahan pengguna sesudahnya. Hasilnya
tercatat di log layanan dengan awalan `[migrasi]`.

| Migrasi | Isi |
| --- | --- |
| `mms1-metadata-2026-10` | metadata SN peralatan MMS-1: sensor dan perangkat pendukung diisi pabrikan, model, serial number, dan IMEI; WIGOS-ID MAWS/VAWS dicatat |
| `kode-aset-2026-10` | identitas aset ditata: Kode Aset = kode inventaris Direktorat, Nomor Inventaris = nomor pihak lain/IMEI/`-`, Serial Number = SN alat/`-`, WIGOS ID dipindah ke field `wigosId`; Kode Aset Lama dan BMKG ID tidak disimpan lagi |
| `daftar-aloptama-2026-10` | data dari `Daftar Aloptama (1).xlsx` dan daftar kontak kru VAWS: kecamatan/kelurahan, UPT penanggung jawab, status lahan, sumber dana, tanggal instalasi, operator PKS kapal, kejadian di lokasi, spesifikasi radar, kontak kru; koreksi koordinat AWS Paotere dan Ciwandan |
| `wigos-awal-2026-10` | nilai awal metadata WIGOS yang dapat dipastikan: jenis stasiun, klaster, afiliasi jaringan, strategi sampling, jadwal observasi, format data, acuan waktu UTC |
| `aloptama-baru-2026-10` | mendaftarkan 24 Ocean Float (Kode Aset = ID float, Nomor Inventaris = IMEI) |
| `hf-radar-2026-10` | HF Radar Array mengikuti `List koordinat dan frekuensi_Array.xlsx`: nama AOI resmi, koordinat, frekuensi, 8 site terpasang baru (AOI 3, 7, 9, 10), tautan ke laporan API "Combined" per AOI; HF Radar Monopoles: kedua site radial ditautkan ke satu stasiun gabungan (BALI, KALA, BADA, SEGA) |
| `perbaikan-data-2026-10` | serial number sensor berisi teks pengganti ("Not applicable", "N/A", "-") dikosongkan |
| `hapus-vaws-2026-10` | menghapus VAWS KM Kirana I (terbakar) dan KM Satya Kencana III (tenggelam) beserta catatan yang menempel |
| `katalog-sensor-2026-10` | membuat Katalog Sensor awal. Pertama dari ke-18 sensor MAWS Bajoe (aset acuan) dengan nama dan isian persis seperti saat rilis dipasang; lalu jenis sensor lain yang tercatat di aset lain, dikelompokkan per pabrikan + model + besaran (sensor tanpa pabrikan dan model di luar aset acuan dilewati). Spesifikasi diambil dari sensor yang paling lengkap, nama dari nama yang paling sering dipakai. Aset tidak diubah |
| `kategori-dokumen-2026-10` | penataan kategori dokumen: dokumen `BERITA_ACARA` → `BAST`, `LAND_DOCUMENT` → `PKS`, `SOP`/`WIRING_DIAGRAM` → `MANUAL_BOOK`; label baru (BAST dan Berita Acara, Dokumen PKS, Manual Book, SOP, dan Wiring Diagram, Kalibrasi); kategori baru `MAINTENANCE`; entri kategori lama ditandai terhapus |
| `pks-tautan-2026-10` | tautan (Google Drive, Docs, dll.) di Catatan PKS dipindah menjadi dokumen PKS aset; teks catatan lainnya dipertahankan. Penyimpanan aset berikutnya melakukan hal yang sama secara otomatis |
| `gabung-maws-awsm-2026-11` | kategori `AWS_MARITIM` digabung ke `MAWS`: kode aset `AWS-###` menjadi `AWSM-###` (id aset tetap, jadi maintenance/kalibrasi/dokumen tetap tertaut); kategori AWS Maritim di Master Data ditandai terhapus, jenis alat "AWS Maritim" pindah ke MAWS; template maintenance AWS Maritim yang isinya sama dengan MAWS dibuang. Unggahan dokumen berikutnya masuk folder Drive `MAWS/AWSM-### - …`; berkas lama tetap di folder lamanya |

Sumber migrasi metadata MMS-1 adalah `server/utils/mms1-metadata.json`, hasil konversi
`Metadata SN Peralatan MMS-1 MAWS.xlsx` dan `Metadata SN Peralatan MMS-1 VAWS.xlsx`:

```bash
python scripts/konversi_metadata_mms1.py \
  --maws "../Metadata SN Peralatan MMS-1 MAWS.xlsx" \
  --vaws "../Metadata SN Peralatan MMS-1 VAWS.xlsx"
```

Pemetaan baris lembar kerja ke jenis sensor dan besaran MOAMS ada di skrip tersebut.
Sensor yang sudah ada dipertahankan ID-nya (dicocokkan lewat besaran terukur) karena
catatan maintenance dan kalibrasi merujuk ID itu. Serial number yang sudah diisi
pengguna dan berbeda dari metadata tidak ditimpa.

Sumber migrasi `daftar-aloptama-2026-10` adalah `server/utils/daftar-aloptama.json`:

```bash
python scripts/konversi_daftar_aloptama.py \
  --aloptama "../Daftar Aloptama (1).xlsx" \
  --kontak "../Daftar Kontak Crew Kapal Project VAWS-1-23042026.xlsx"
```

Bila lembar kerja metadata diperbarui dan ingin diterapkan lagi, buat migrasi baru
dengan nama berbeda; migrasi yang sudah tercatat tidak dijalankan ulang.

### Cadangan otomatis sebelum migrasi

Sebelum menulis hasil migrasi, aplikasi menyimpan salinan utuh data lama:

- PostgreSQL: tabel `moams_state_backups` (kolom `label`, `data`, `created_at`);
- penyimpanan berkas: `server/data/backups/`.

Memulihkan dari cadangan PostgreSQL (hentikan layanan lebih dulu):

```sql
UPDATE moams_state SET data = (SELECT data FROM moams_state_backups WHERE id = <id>), updated_at = NOW() WHERE id = 1;
```

Contoh koneksi:

```env
DATABASE_URL=postgresql://moams_app:<password>@127.0.0.1:5432/moams
```

Keterangan:

- database name: `moams`
- host: `127.0.0.1`
- port: `5432`
- aplikasi Nuxt/Nitro menyimpan data ke PostgreSQL

## 12. Dokumentasi Manual Pengguna

Manual pengguna tersedia dalam format Word:

- `PETUNJUK_TEKNIS_PENGGUNAAN_MOAMS.docx` (versi 4.0, 29 September 2026) - rujukan utama,
  menjelaskan seluruh halaman sampai tingkat field;
- `MANUAL_PENGGUNA_MOAMS.docx` - versi ringkas yang lebih lama.

Manual ini ditujukan untuk sosialisasi user aplikasi, bukan untuk deployment teknis.

Perkakas pembangun dokumen ada di `_build_manual/`:

```powershell
# 1. jalankan aplikasi lebih dulu, lalu ambil tangkapan layar
node _build_manual/capture_screens_v2.js          # BASE=http://127.0.0.1:3001
# 2. sunting isi dokumen bila ada perubahan fitur
python _build_manual/patch_petunjuk_teknis_v4.py  # struktur bab dan tabel
python _build_manual/patch_gambar_v4.py           # mengganti tangkapan layar lama
```

Cadangan versi sebelumnya disimpan sebagai
`_build_manual/PETUNJUK_TEKNIS_PENGGUNAAN_MOAMS-v3.docx`.

## 13. Akses VM Ubuntu

Berikut akses VM yang pernah digunakan untuk deployment MOAMS:

```text
Hostname      : vm-observasi
IP VM         : 10.202.55.33
IP Tailscale  : 100.81.60.113
Port SSH      : 22
Username      : bmkg_obs
Password      : Bmkg@123
OS            : Ubuntu Server 24.04 LTS
CPU           : 16 vCPU
RAM           : 16 GB
Storage       : 100 GB
```

Penting:

- karena kredensial ini sensitif, sebaiknya password diganti setelah deployment stabil;
- akses dilakukan melalui jaringan Tailscale;
- device lokal harus sudah login ke Tailnet yang sama.

## 14. Cara Akses VM Melalui SSH

### Langkah

1. Install Tailscale di komputer lokal.
2. Login ke akun Tailscale yang sudah terdaftar.
3. Pastikan status device sudah masuk Tailnet.
4. Buka PowerShell atau terminal.
5. Jalankan:

```powershell
ssh bmkg_obs@100.81.60.113
```

Alternatif:

```powershell
ssh bmkg_obs@10.202.55.33
```

Gunakan IP internal itu bila masih satu jaringan internal yang sesuai.

## 15. Arsitektur Deployment Saat Ini

Arsitektur aktif:

```text
Internet / Internal User
  -> Tailscale Funnel atau Domain Publik
  -> Nginx
  -> Nuxt/Nitro (Node.js)
  -> PostgreSQL
```

Detail origin:

- Nginx listen di port `80`
- Node/Nitro listen di `127.0.0.1:3000`
- PostgreSQL listen di `127.0.0.1:5432`

## 16. Struktur Deployment di VM

Direktori penting pada VM:

```text
/home/bmkg_obs/apps/
  .env.moams
  moams -> releases/moams-<timestamp>
  shared/uploads/
  releases/
    moams-<timestamp>/

/home/bmkg_obs/backups/
  moams-<timestamp>.dump

/etc/systemd/system/moams.service
/etc/nginx/sites-available/moams
/etc/nginx/sites-enabled/moams
```

Keterangan:

- release memakai model folder timestamp;
- `moams` adalah symlink ke release aktif;
- upload dokumen diletakkan di folder shared agar tidak hilang saat release diganti.

## 17. Konfigurasi Service systemd

File service:

```text
moams-nuxt/deploy/moams.service
```

Isi penting:

- app dijalankan oleh user `bmkg_obs`;
- working directory: `/home/bmkg_obs/apps/moams`;
- environment file: `/home/bmkg_obs/apps/.env.moams`;
- runtime: Node.js;
- port aplikasi: `3000`.

Command umum:

```bash
sudo systemctl daemon-reload
sudo systemctl enable moams
sudo systemctl start moams
sudo systemctl restart moams
sudo systemctl status moams
sudo journalctl -u moams -n 100 --no-pager
```

### Ketahanan saat database belum siap

Kejadian 13 November 2026: pembaruan keamanan otomatis Ubuntu (`unattended-upgrade`,
libc6) menyalakan ulang PostgreSQL dan MOAMS bersamaan. MOAMS menyala lebih dulu,
koneksi database ditolak, dan kegagalan itu tersimpan sehingga MOAMS membalas error 500
sampai dinyalakan ulang manual enam hari kemudian. Pengamannya sekarang:

- **systemd** menunggu cluster `postgresql@16-main.service` (drop-in
  `/etc/systemd/system/moams.service.d/tunggu-postgres.conf` di VM, juga di `deploy/moams.service`).
- **Kode**: cek skema database tidak lagi menyimpan kegagalan (`server/utils/store.ts`),
  dan migrasi data saat menyala dicoba ulang tiap 15 detik selama ±10 menit
  (`server/plugins/data-migrations.ts`).
- **Pengawas** (`server/plugins/pengawas-database.ts`, produksi + PostgreSQL saja): tiap menit
  dicek `SELECT 1` dan pembacaan data MOAMS. Bila database sehat tetapi pembacaan MOAMS gagal
  3 menit berturut-turut, proses keluar dan systemd (`Restart=always`) menyalakannya kembali.
  Bila databasenya yang mati, proses dibiarkan karena akan pulih sendiri.
- **`/api/health`** membalas **503** dengan penyebabnya (mis. `ECONNREFUSED`) bila penyimpanan
  bermasalah, bukan error 500 yang samar.

Diuji lokal: MOAMS dinyalakan saat database mati (health 503, migrasi dicoba ulang), lalu
database dinyalakan 25 detik kemudian; MOAMS pulih sendiri tanpa restart.

## 18. Konfigurasi Nginx

File origin Nginx:

```text
moams-nuxt/deploy/nginx-moams.conf
```

Fungsi:

- menerima request HTTP;
- meneruskan request ke Nuxt/Nitro di `127.0.0.1:3000`;
- mengaktifkan gzip;
- memberi cache header untuk `/_nuxt/`;
- menambahkan header keamanan dasar.

Command umum:

```bash
sudo cp /path/nginx-moams.conf /etc/nginx/sites-available/moams
sudo ln -s /etc/nginx/sites-available/moams /etc/nginx/sites-enabled/moams
sudo nginx -t
sudo systemctl reload nginx
sudo systemctl status nginx
```

## 19. File Environment Production di VM

File:

```text
/home/bmkg_obs/apps/.env.moams
```

Contoh isi:

```env
DATABASE_URL=postgresql://<user>:<password>@127.0.0.1:5432/moams
NUXT_SESSION_SECRET=<secret-random-panjang>
NUXT_MONITORING_API_URL=http://202.90.199.148:8610
NUXT_MONITORING_REPORT_MODE=daily
NUXT_DOCUMENT_UPLOAD_DIR=/home/bmkg_obs/apps/shared/uploads
```

Catatan:

- jangan commit file ini ke repository;
- secret dan password wajib disimpan aman;
- upload folder harus ikut dibackup.

## 20. Langkah Deployment ke VM

Berikut alur deploy yang paling aman untuk project ini.

### 20.1. Siapkan source di lokal

Masuk ke folder aplikasi:

```powershell
cd E:\01. TK 1\Proj\Cobalagi\moams-nuxt
```

Pastikan dependency terpasang:

```powershell
npm install
```

Build lokal bila ingin sanity check:

```powershell
npm run build
```

### 20.2. Buat arsip release

Biasanya source dibungkus menjadi arsip `.tar.gz` untuk dikirim ke VM.

Contoh artefak yang pernah dibuat:

- `moams-deploy-20260806-131835.tar.gz`
- `moams-deploy-20260805-153758.tar.gz`

### 20.3. Upload ke VM

Contoh dengan `scp`:

```powershell
scp .\moams-deploy-YYYYMMDD-HHMMSS.tar.gz bmkg_obs@100.81.60.113:/home/bmkg_obs/apps/
```

### 20.4. SSH ke VM

```powershell
ssh bmkg_obs@100.81.60.113
```

### 20.5. Backup database sebelum release

```bash
mkdir -p /home/bmkg_obs/backups
sudo -u postgres pg_dump -Fc moams > /home/bmkg_obs/backups/moams-$(date +%Y%m%d-%H%M%S).dump
```

### 20.6. Ekstrak release

```bash
mkdir -p /home/bmkg_obs/apps/releases
tar -xzf /home/bmkg_obs/apps/moams-deploy-YYYYMMDD-HHMMSS.tar.gz -C /home/bmkg_obs/apps/releases/
```

Lalu arahkan symlink:

```bash
ln -sfn /home/bmkg_obs/apps/releases/moams-YYYYMMDD-HHMMSS /home/bmkg_obs/apps/moams
```

### 20.7. Install dependency dan build di VM

Masuk ke release aktif:

```bash
cd /home/bmkg_obs/apps/moams
npm ci
npm run build
```

### 20.8. Restart service

```bash
sudo systemctl restart moams
sudo systemctl status moams
```

### 20.9. Reload Nginx

```bash
sudo nginx -t
sudo systemctl reload nginx
```

### 20.10. Uji health check

```bash
curl http://127.0.0.1:3000/api/health
curl http://127.0.0.1/api/health
curl http://100.81.60.113/api/health
```

Respons sehat seharusnya menunjukkan:

- `status: ok`
- `storage: postgresql`

## 21. Status Deployment yang Pernah Berhasil

Deployment yang sudah pernah berhasil menggunakan:

- PostgreSQL aktif;
- Nginx aktif;
- systemd service `moams.service`;
- health check berhasil;
- Tailscale Funnel aktif;
- storage aplikasi menunjukkan `postgresql`.

Rilis terakhir: `moams-20261027-104832` (27 Oktober 2026). Isi: alert monitoring, Google
Drive (aktif setelah dua baris `NUXT_GDRIVE_*` dipasang di `.env.moams`), side store,
batas karakter, Katalog Sensor (aset acuan MAWS Bajoe), dialog konfirmasi, lampiran
maintenance, dan kategori dokumen. Migrasi `katalog-sensor-2026-10` dan
`kategori-dokumen-2026-10` berjalan saat rilis dipasang, dengan cadangan di
`moams_state_backups`. Kunci Drive ada di `/home/bmkg_obs/apps/secrets/drive-moams.json`
(mode 600). Struktur folder Drive (`<Kategori>/<Kode - Nama>` untuk 162 aset dan
`Dokumen Umum`) sudah dibuat. Rilis sebelumnya (`moams-20261019-142349`) masih ada di
`releases/` untuk rollback: arahkan ulang symlink `moams` lalu hentikan proses lama.

URL yang pernah aktif:

```text
https://moams.tail1cbf2e.ts.net
http://100.81.60.113
http://10.202.55.33
```

## 22. Domain Publik

Domain yang diinginkan:

```text
moams.pusmar.id
```

Supaya domain ini aktif, yang perlu disiapkan:

1. DNS `moams.pusmar.id` mengarah ke IP publik reverse proxy atau Nginx Proxy Manager.
2. Nginx Proxy Manager membuat proxy host ke origin MOAMS.
3. HTTPS certificate diterbitkan.
4. Forward diarahkan ke:

```text
http://10.202.55.33:80
```

atau:

```text
http://100.81.60.113:80
```

tergantung topologi jaringan NPM terhadap VM.

## 23. Contoh Konfigurasi Nginx Proxy Manager

```text
Domain Names           : moams.pusmar.id
Scheme                 : http
Forward Hostname / IP  : 10.202.55.33
Forward Port           : 80
Websockets Support     : aktif
Block Common Exploits  : aktif
Access List            : Publicly Accessible atau daftar internal sesuai kebijakan
```

Pada tab SSL:

```text
SSL Certificate : Let's Encrypt
Force SSL       : aktif
HTTP/2          : aktif
HSTS            : aktif setelah testing selesai
```

## 24. Backup dan Restore

### Backup database

```bash
sudo -u postgres pg_dump -Fc moams > /home/bmkg_obs/backups/moams-$(date +%Y%m%d-%H%M%S).dump
```

### Restore database

```bash
sudo systemctl stop moams
sudo -u postgres pg_restore --clean --if-exists -d moams /path/to/backup.dump
sudo systemctl start moams
```

### Backup file upload

Pastikan folder ini juga dibackup:

```text
/home/bmkg_obs/apps/shared/uploads
```

Tanpa backup folder ini, dokumen yang sudah diunggah user dapat hilang saat terjadi kerusakan storage.

## 25. Operasional Harian di VM

### Cek status service

```bash
sudo systemctl status moams
sudo systemctl status nginx
sudo systemctl status postgresql
```

### Restart aplikasi

```bash
sudo systemctl restart moams
```

### Lihat log aplikasi

```bash
sudo journalctl -u moams -n 200 --no-pager
```

### Lihat log Nginx

```bash
sudo tail -n 200 /var/log/nginx/access.log
sudo tail -n 200 /var/log/nginx/error.log
```

## 26. Troubleshooting

### Aplikasi tidak bisa dibuka

Periksa:

```bash
sudo systemctl status moams
sudo systemctl status nginx
curl http://127.0.0.1:3000/api/health
```

### Domain belum aktif

Periksa:

- record DNS;
- Nginx Proxy Manager;
- sertifikat SSL;
- apakah origin `10.202.55.33:80` atau `100.81.60.113:80` bisa dijangkau.

### Login gagal

Periksa:

- `NUXT_SESSION_SECRET`;
- koneksi database;
- data user di storage aktif.

### Dashboard monitoring kosong

Periksa:

- `NUXT_MONITORING_API_URL`, harus mengarah ke port 8610;
- apakah API monitoring sedang merespons;
- apakah snapshot monitoring terakhir masih tersedia.

### Halaman Monitoring VAWS atau MAWS menyebut kredensial Elasticsearch

`NUXT_ES_PERFORMANCE_USERNAME` dan `NUXT_ES_PERFORMANCE_PASSWORD` belum terisi pada
`/home/bmkg_obs/apps/.env.moams`. Isi keduanya, lalu `sudo systemctl restart moams`.
Setelah restart, riwayat jalur kapal 30 hari terisi otomatis.

### Monitoring X-Band atau AWS Maritim kosong pada jam tertentu

Laporan jam tersebut belum terbit dari API. Kotak kosong pada kisi slot berarti belum ada
laporan, bukan berarti alat mati. Periksa `/api/xband/performance` atau
`/api/aws-maritim/performance` untuk melihat jam terakhir yang tersimpan.

### Seluruh stasiun MAWS tampak OFF

Status hari berjalan dinilai dari umur data terakhir, maksimal 30 menit. Bila sumber data
sedang mengejar ketertinggalan, seluruh stasiun tampak OFF sampai pengiriman normal kembali.

### Dokumen tidak bisa diunduh

Periksa:

- folder upload;
- hak akses file;
- path upload pada `.env.moams`.

## 27. Checklist Go Live

- [ ] source code terbaru sudah dibuild;
- [ ] `.env.moams` valid;
- [ ] PostgreSQL aktif;
- [ ] Nginx aktif;
- [ ] service `moams` aktif;
- [ ] health endpoint `ok`;
- [ ] backup database tersedia;
- [ ] folder upload dibackup;
- [ ] DNS domain aktif bila memakai domain publik;
- [ ] HTTPS aktif;
- [ ] akun Superadmin final sudah diverifikasi;
- [ ] password sensitif sudah diganti.

## 28. File Dokumen Pendukung

- `README.md`
- `DEPLOYMENT.md`
- `deploy/README.md`
- `MANUAL_PENGGUNA_MOAMS.docx`
- `PETUNJUK_TEKNIS_PENGGUNAAN_MOAMS.docx`

## 29. Masa Simpan Data Monitoring dan Kapasitas VM

### Kebijakan masa simpan

Monitoring MAWS dan VAWS yang dapat diakses MOAMS adalah **30 hari terakhir**.
Data yang lebih tua dihapus otomatis dan digantikan data terbaru. Angka ini
ditetapkan di satu tempat, `shared/monitoring-window.ts`, dan dipakai oleh
seluruh endpoint serta batas tanggal di antarmuka.

| Bagian | Perilaku di luar 30 hari |
|---|---|
| Performance VAWS, trajectory, QC | Ditolak dengan pesan yang menyebut batas 30 hari |
| Station status & QC MAWS | Ditolak dengan pesan yang sama |
| Input tanggal di halaman Performance | Tidak dapat dipilih (atribut `min`) |
| Portal Cari Terdekat | Tetap dilayani langsung dari Elasticsearch, karena kecelakaan kapal sering dilaporkan terlambat. Hanya trajectory yang tidak tersedia |

Elasticsearch sumber menyimpan lebih dari empat tahun data, jadi batas 30 hari
adalah kebijakan penyimpanan MOAMS, bukan keterbatasan sumber.

### Pertumbuhan penyimpanan (terukur)

Satu baris `vaws_positions` berukuran 200,4 byte di PostgreSQL 16 (diukur dengan
32.000 baris contoh, termasuk indeks). VAWS menghasilkan ±863 laporan/hari dan
MAWS ±5.472 laporan/hari dari masing-masing 40 unit.

| Data | Per bulan | Per tahun |
|---|---|---|
| Trajectory VAWS (retensi 30 hari) | ±5 MB tetap | tidak bertambah |
| Bila record MAWS ringkas ikut disimpan | 41 MB | 495 MB |
| Bila record MAWS lengkap (82 kolom) ikut disimpan | 141 MB | 1,7 GB |
| Arsip berkas unggahan, 5 berkas/hari @2 MB | 300 MB | 3,6 GB |

Data monitoring bukan penyebab disk penuh. Yang perlu diawasi adalah folder
rilis lama dan arsip berkas unggahan.

### Skrip operasional

| Skrip | Dijalankan di | Fungsi |
|---|---|---|
| `deploy/kemas-rilis.sh` | Komputer pengembang | Membuat tarball rilis tanpa `node_modules`, `uploads`, `vaws-trajectory`, dan `.env` |
| `deploy/bersihkan-rilis.sh` | VM | Menyisakan rilis aktif + 2 cadangan, menghapus sisanya. Tanpa `--hapus` hanya simulasi |
| `deploy/cek-disk.sh` | VM (cron 07.00) | Menulis peringatan ke `~/cek-disk.log` bila sisa disk di bawah 8 GB |

### Batas ukuran unggahan

Aplikasi menolak berkas di atas **20 MB**, disamakan dengan
`client_max_body_size` pada Nginx. Bila batas ini hendak dinaikkan, keduanya
harus diubah bersama, dan Nginx sebaiknya diberi nilai sedikit lebih besar
daripada aplikasi supaya pesan penolakan yang sampai ke pengguna berasal dari
aplikasi, bukan galat mentah 413 dari Nginx.

## 30. Rekomendasi Lanjutan

- ganti password VM setelah deployment final;
- pisahkan akun admin harian dan akun deployment;
- tambahkan backup terjadwal untuk PostgreSQL dan upload;
- aktifkan domain final `moams.pusmar.id`;
- rapikan monitoring health check berkala;
- tambahkan SOP release supaya proses deploy konsisten.

## Tema Terang / Gelap (2026-11-20)

- Pengguna mengganti tema lewat tombol bulan/matahari di header (aplikasi, panel admin, dan
  halaman publik): **Terang** (bawaan) atau **Gelap**. Pilihan disimpan di cookie
  `moams-tema` per browser selama satu tahun.
- Skrip kecil di `<head>` (nuxt.config.ts → app.head.script) memasang
  `html[data-theme]` sebelum halaman digambar, sehingga tidak ada kilatan putih.
- Warna di `app/assets/css/main.css` dan blok `<style>` komponen ditulis sebagai
  `var(--th-..., <warna terang>)`. Variabel `--th-*` hanya diisi di blok
  `html[data-theme='dark']` (akhir main.css), jadi tampilan terang identik dengan sebelumnya.
  Warna baru di CSS sebaiknya mengikuti pola yang sama.
- `app/plugins/tema.client.ts` menyesuaikan teks/grid grafik Chart.js di tema gelap dan
  memulihkannya di tema terang; peta Leaflet diredupkan dan kontrol/popup mengikuti tema;
  daratan peta Produk Satelit memakai abu tua.
- Komponen: `app/components/TemaPilih.vue`, composable `app/composables/useTema.ts`.
