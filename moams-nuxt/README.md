# MOAMS Nuxt

Ini adalah aplikasi utama MOAMS yang aktif digunakan saat ini. Project memakai Nuxt full-stack, dengan UI pada Vue/Nuxt dan backend API pada Nitro.

## Referensi Dokumentasi

- Dokumentasi lengkap project: `DOKUMENTASI_LENGKAP_MOAMS.md`
- Petunjuk teknis pengguna: `PETUNJUK_TEKNIS_PENGGUNAAN_MOAMS.docx` (versi 4.0)
- Deployment detail: `DEPLOYMENT.md`
- Deployment infra files: `deploy/README.md`
- Halaman yang diparkir: `parked/reports-page/README.md`

## Fitur Inti

- login berbasis session;
- role `Public`, `Member`, dan `Superadmin`;
- dashboard publik dan dashboard internal;
- dashboard GIS dengan filter;
- Top Issues berbasis API monitoring;
- asset registry dan asset profile bertab;
- detail sensor dan metadata WMO;
- riwayat status tidak aktif;
- maintenance dengan template checklist dinamis;
- kalibrasi dengan lampiran dokumen;
- dokumen dengan banyak berkas per dokumen, dokumen umum tanpa aset, dan tautan Google;
- tab `Koneksi Monitoring` untuk menautkan aset ke stasiun API;
- halaman `Performance`: Aloptama Terdekat, Monitoring VAWS, Monitoring MAWS,
  Monitoring AWS Maritim, dan Monitoring X-Band, masing-masing menyimpan 30 hari terakhir;
- panel `Kontrol Sistem` untuk master data, template maintenance, dan manajemen akses.

## Menjalankan Lokal

```powershell
npm install
npm run dev
```

Contoh akses:

```text
http://127.0.0.1:3000/
http://127.0.0.1:3010/
```

## Login Development

- Username: `observasi`
- Password: `Observasi@2026`
- Role: `Superadmin`

## Import Daftar Aloptama

```powershell
python -m pip install -r scripts/requirements.txt
npm run import:aloptama
```

Dry run:

```powershell
python scripts/import_aloptama.py --dry-run
```

## Struktur Penting

```text
app/            halaman, layout, komponen UI
public/         logo dan asset publik
server/api/     endpoint backend
server/utils/   auth, monitoring, storage, presenter
shared/         helper dan konstanta bersama
deploy/         file deployment ke VM
scripts/        importer dan utilitas
parked/         halaman yang dinonaktifkan sementara
```

## Catatan Production

Production aktif memakai:

- Node.js
- Nuxt/Nitro
- PostgreSQL
- Nginx
- systemd

Detail production ada pada `DOKUMENTASI_LENGKAP_MOAMS.md`.

## Layanan Python

Dua layanan pendukung berada di folder ini dan dijalankan terpisah dengan Docker.
Keduanya hanya mendengarkan di localhost VM dan dipanggil oleh server MOAMS.

| Folder | Fungsi | Port | Di VM |
|---|---|---|---|
| `layanan-analisis/` | Laporan Kecelakaan Kapal (grafik dan DOCX), pemeriksaan Monitoring Radar HF dan X-Band | 127.0.0.1:8095 | `/home/bmkg_obs/apps/layanan-analisis` |
| `layanan-satelit/` | Produk Satelit (SST, SSH, SLA, klorofil, OLR) | 127.0.0.1:8096 | `/home/bmkg_obs/apps/layanan-satelit` |

Menjalankan: isi `.env` (dan `hfradar.env` untuk layanan analisis) lalu `docker compose up -d --build`
di folder layanan tersebut. Berkas rahasia tidak disimpan di repositori. Paket rilis web
(`deploy/kemas-rilis.sh`) tidak menyertakan kedua folder ini karena dideploy terpisah.
