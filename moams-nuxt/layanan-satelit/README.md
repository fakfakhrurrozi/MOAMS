# layanan-satelit

Pipeline otomatis produk satelit maritim (SST, SSH, SLA, Klorofil-a, OLR) untuk modul **Satelit** di MOAMS.
Spesifikasi lengkap ada di [`../prd/00-INDEKS.md`](../prd/00-INDEKS.md). ID seperti `PL-19` merujuk ke PRD.

Layanan ini mengunduh data dari Copernicus Marine / CDS, menghitung produk, lalu menulis berkas ke
folder bersama. MOAMS hanya membaca berkas itu, sehingga pengunjung tidak memicu komputasi.

```
satelit/
  konfigurasi.py      registry produk (dataset, variabel, colormap) — dok. 03
  hitung.py           konversi, rata-rata wilayah, bulanan, anomali, tren (fungsi murni)
  unduh/              cmems.py, cds.py, sintetis.py (data uji tanpa kredensial)
  render/             peta_resmi (cartopy), overlay (Leaflet), grid (biner MSG1), vektor, grafik
  job/                harian, bulanan, tahunan, retensi, portal_lama (Fase 0)
  manifest.py         manifest.json dibangun ulang dari isi folder
app.py                FastAPI 127.0.0.1:8096 (/kesehatan, /jalankan, /status, /run/{id})
tests/                pytest: unit + integrasi dengan sumber sintetis
```

## Menjalankan lokal

```bash
python -m venv --system-site-packages .venv
.venv/Scripts/python -m pip install -r requirements.txt pytest httpx   # Linux: .venv/bin/python

# Data uji tanpa kredensial (diberi label DATA SINTETIS di setiap keluaran)
export SATELIT_DATA_DIR=./data SATELIT_SUMBER=sintetis
python -m satelit sintetis-klimatologi
python -m satelit isi-mundur --dari 2026-10-01
python -m satelit cek
uvicorn app:app --host 127.0.0.1 --port 8096 --workers 1
```

## Perintah

| Perintah | Kegunaan |
|---|---|
| `python -m satelit harian [--produk sst,sla] [--tanggal YYYY-MM-DD] [--paksa]` | Hari terbaru (maks `SATELIT_HARI_MUNDUR_MAKS` hari ke belakang) |
| `python -m satelit isi-mundur --dari YYYY-MM-DD [--sampai ...]` | Backfill |
| `python -m satelit bulanan [--bulan YYYY-MM] [--paksa]` | Finalisasi bulan (default bulan lalu) |
| `python -m satelit tahunan [--tahun YYYY]` | Rata-rata tahunan dan tren SST |
| `python -m satelit retensi` | Hapus data lama sesuai kebijakan |
| `python -m satelit manifest` | Bangun ulang `manifest.json` |
| `python -m satelit cek` | Kredensial, folder data, klimatologi |
| `python -m satelit portal-lama --keluaran <modis_portal>` | Fase 0: tulis PNG ke struktur portal lama |

Kode keluar: `0` sukses, `1` ada produk gagal, `2` konfigurasi/kredensial, `3` lock dipakai.

## Uji

```bash
.venv/Scripts/python -m pytest -q
```

Uji memakai sumber sintetis resolusi 1° dan garis pantai 110m, jadi tidak butuh jaringan atau kredensial.
Pengunduh asli (`unduh/cmems.py`, `unduh/cds.py`) **belum diuji terhadap server sungguhan**. Uji itu
dilakukan setelah akun layanan unit tersedia (PRD 11 K8), bersama uji kesetaraan MG-20..MG-25.

## Klimatologi

Klimatologi tidak dihitung di VM (PR-13). Salin hasil notebook ke `<SATELIT_DATA_DIR>/klimatologi/`:

| Berkas | Variabel | Dimensi |
|---|---|---|
| `sst_climatology.nc` | `sst` (°C) | month, lat, lon |
| `chl_climatology.nc` | `CHL` (mg/m³) | month, lat, lon |
| `olr_climatology.nc` | `olr` (W/m²) | month, lat, lon |
| `sst_trend.nc` | `trend` (°C/dekade) | lat, lon |
| `sst_tahunan.nc` (opsional) | `nilai` (°C) | tahun, lat, lon |

Nama koordinat `latitude/longitude` juga diterima. Lalu jalankan `python -m satelit cek`.

## Deploy

Lihat PRD 09 §3. Ringkasnya:

```bash
cp .env.example .env && chmod 600 .env       # isi kredensial akun layanan unit
docker compose build && docker compose up -d
curl -s http://127.0.0.1:8096/kesehatan
```

Di MOAMS, isi `NUXT_SATELIT_*` di `.env.moams` (lihat `moams-nuxt/.env.example`) dan aktifkan blok
`/satelit-berkas/` di `deploy/nginx-moams.conf`.
