# Deployment MOAMS

Dokumen ini menjelaskan deployment Maritime Observation Asset Management System
(MOAMS), aplikasi pengelolaan aset observasi maritim berbasis Nuxt.

## Ringkasan Sistem

- Frontend dan backend: Nuxt/Nitro
- Runtime: Node.js
- Database production: PostgreSQL
- Reverse proxy origin: Nginx
- Process manager: systemd
- Target domain: `moams.pusmar.id`
- URL publik aktif: `https://moams.tail1cbf2e.ts.net`
- Origin VM: `10.202.55.33`
- Origin Tailscale: `100.81.60.113`

MOAMS mengelola aset, detail sensor, maintenance, kalibrasi, dokumen,
monitoring, master data, dan pengguna berbasis role.

## Arsitektur Saat Ini

```text
Internet
  -> Tailscale Funnel HTTPS
  -> Nginx 127.0.0.1:80
  -> Nuxt/Nitro 127.0.0.1:3000
  -> PostgreSQL 127.0.0.1:5432
```

Port Node.js dan PostgreSQL hanya mendengarkan pada localhost. Nginx menjadi
satu-satunya pintu masuk HTTP ke aplikasi.

## Arsitektur Domain Tanpa Cloudflare

```text
Internet
  -> DNS moams.pusmar.id
  -> IP publik Nginx Proxy Manager
  -> Nginx Proxy Manager TCP 443
  -> http://10.202.55.33:80 atau http://100.81.60.113:80
  -> Nginx origin
  -> Nuxt/Nitro
  -> PostgreSQL
```

Gunakan alamat `10.202.55.33` bila NPM berada pada jaringan internal yang sama.
Gunakan `100.81.60.113` bila NPM terhubung ke Tailnet VM.

## Status Deployment

Deployment production pada VM sudah memiliki:

- service `moams.service` aktif dan enabled;
- Nginx aktif dan enabled;
- PostgreSQL aktif dan enabled;
- database `moams`;
- role database aplikasi yang terpisah;
- backup database sebelum release;
- release aplikasi berbasis timestamp;
- health endpoint di `/api/health`;
- hostname origin `moams.pusmar.id` pada konfigurasi Nginx.

Aplikasi sudah dapat diakses publik melalui Tailscale Funnel pada
`https://moams.tail1cbf2e.ts.net`. Domain kustom opsional `moams.pusmar.id`
belum aktif karena subdomain tersebut belum memiliki record DNS publik dan
lokasi/akses Nginx Proxy Manager belum tersedia.

Funnel dijalankan sebagai konfigurasi background milik `tailscaled`, sehingga
tetap aktif setelah sesi SSH berakhir dan setelah VM dinyalakan ulang.

Pemeriksaan dan penghentian Funnel:

```bash
sudo tailscale funnel status
sudo tailscale funnel --https=443 off
```

## Struktur Deployment VM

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

File `.env.moams` harus dimiliki pihak administrator dan tidak boleh dimasukkan
ke repository atau dokumentasi.

## Environment Production

Variabel berikut wajib tersedia pada `/home/bmkg_obs/apps/.env.moams`:

```env
DATABASE_URL=postgresql://<user>:<password>@127.0.0.1:5432/moams
NUXT_SESSION_SECRET=<random-secret-panjang>
NUXT_MONITORING_API_URL=http://202.90.199.148:8610
NUXT_MONITORING_REPORT_MODE=daily
NUXT_DOCUMENT_UPLOAD_DIR=/home/bmkg_obs/apps/shared/uploads
NUXT_ES_PERFORMANCE_URL=https://mms.bmkg.go.id/seecharts/api/console/proxy
NUXT_ES_PERFORMANCE_USERNAME=<akun-elasticsearch>
NUXT_ES_PERFORMANCE_PASSWORD=<sandi-elasticsearch>
# Google Drive untuk dokumen unggahan (opsional; kosongkan agar dokumen tetap di server)
NUXT_GDRIVE_CREDENTIALS_FILE=/home/bmkg_obs/apps/secrets/drive-moams.json
NUXT_GDRIVE_ROOT_FOLDER_ID=<ID folder MOAMS di Shared Drive>
```

Memasang kunci Google Drive (sekali, oleh admin dengan sudo):

```bash
mkdir -p /home/bmkg_obs/apps/secrets && chmod 700 /home/bmkg_obs/apps/secrets
# salin berkas kunci JSON service account dari komputer pengelola, mis. dengan scp, lalu:
chmod 600 /home/bmkg_obs/apps/secrets/drive-moams.json
sudo nano /home/bmkg_obs/apps/.env.moams   # tambahkan dua baris NUXT_GDRIVE_* di atas
sudo systemctl restart moams
journalctl -u moams -n 30 | grep drive     # tidak boleh ada "[drive] ... gagal"
```

Kredensial Elasticsearch wajib untuk Monitoring VAWS, Monitoring MAWS, jalur
kapal VAWS, dan Aloptama Terdekat. Tanpa kredensial itu halaman tersebut tidak
dapat mengambil data dan penyimpanan jalur kapal tidak berjalan.

Sumber data monitoring:

- `NUXT_MONITORING_API_URL` (port 8610) memuat laporan harian dan per jam
  seluruh peralatan. MOAMS memakainya untuk snapshot Dashboard (harian,
  ditarik pukul 12.00 WIB dan dicoba ulang tiap jam bila gagal), Monitoring
  X-Band, dan Monitoring AWS Maritim (per jam, disimpan 30 hari).
- API port 8606 menyajikan laporan harian VAWS dan MAWS dengan angka yang sama
  dengan laporan harian port 8610, sehingga tidak perlu dikonfigurasi terpisah.

Gunakan nilai `daily` untuk Dashboard berbasis laporan H-1. Nilai
`near_realtime` dapat digunakan kemudian untuk jendela monitoring satu jam
terakhir tanpa mengubah implementasi aplikasi.

Jangan memasukkan nilai password atau secret sebenarnya ke source control.
Direktori upload berada di luar folder release agar dokumen tidak hilang saat
versi aplikasi diganti. Sertakan direktori tersebut dalam backup rutin selain
backup PostgreSQL.

## Konfigurasi Nginx Proxy Manager

Buat Proxy Host dengan nilai berikut:

```text
Domain Names: moams.pusmar.id
Scheme: http
Forward Hostname/IP: 10.202.55.33
Forward Port: 80
Websockets Support: aktif
Block Common Exploits: aktif
```

Pada tab SSL:

```text
SSL Certificate: Let's Encrypt
Force SSL: aktif
HTTP/2 Support: aktif
HSTS: aktif setelah HTTPS teruji
```

Untuk akses internal, pasang Access List yang hanya mengizinkan IP publik
kantor. Pengguna dari luar kantor sebaiknya menggunakan Tailscale atau VPN.

## DNS

Setelah domain aktif, buat record berikut pada pengelola DNS:

```text
Type: A
Name: moams
Value: 202.90.198.216
TTL: 300
```

Jangan mengarahkan DNS publik ke `10.202.55.33` atau `100.81.60.113` karena
keduanya bukan alamat internet publik.

## Firewall

Port yang boleh dibuka:

- `443/tcp` pada Nginx Proxy Manager untuk HTTPS;
- `80/tcp` pada NPM bila dibutuhkan untuk HTTP challenge dan redirect;
- `80/tcp` pada VM hanya dari alamat internal NPM;
- `22/tcp` hanya melalui jaringan internal atau Tailscale.

Port berikut tidak boleh diteruskan ke internet:

- `81` panel administrasi NPM;
- `3000` Nuxt/Nitro;
- `5432` PostgreSQL;
- `22` SSH VM.

## Build dan Service

Build release di VM:

```bash
npm ci
npm run build
sudo systemctl restart moams
```

Pemeriksaan service:

```bash
sudo systemctl status moams
sudo systemctl status nginx
sudo systemctl status postgresql
sudo journalctl -u moams -n 100 --no-pager
```

Pemeriksaan kesehatan aplikasi:

```bash
curl http://127.0.0.1:3000/api/health
curl http://10.202.55.33/api/health
```

Respons sehat harus menunjukkan `status` bernilai `ok` dan `storage` bernilai
`postgresql`. Bila penyimpanan bermasalah, health membalas HTTP 503 dengan
`status: "error"` dan penyebabnya (mis. `ECONNREFUSED`).

MOAMS harus menunggu cluster PostgreSQL, bukan hanya unit payung
`postgresql.service`. Pasang sekali (sudah terpasang 19 Nov 2026):

```bash
sudo mkdir -p /etc/systemd/system/moams.service.d
printf '[Unit]
After=postgresql@16-main.service
Wants=postgresql@16-main.service
' | sudo tee /etc/systemd/system/moams.service.d/tunggu-postgres.conf
sudo systemctl daemon-reload && sudo systemctl restart moams
```

Latar belakang dan pengaman di kode: DOKUMENTASI_LENGKAP_MOAMS.md bagian 17.

## Backup dan Pemulihan Database

Membuat backup:

```bash
sudo -u postgres pg_dump -Fc moams > /home/bmkg_obs/backups/moams-$(date +%Y%m%d-%H%M%S).dump
```

Pemulihan harus dilakukan pada maintenance window setelah backup kondisi
terakhir dibuat:

```bash
sudo systemctl stop moams
sudo -u postgres pg_restore --clean --if-exists -d moams /path/backup.dump
sudo systemctl start moams
```

## Checklist Aktivasi Domain

- [x] Domain `pusmar.id` aktif dan dapat di-resolve.
- [ ] Record DNS `moams.pusmar.id` mengarah ke IP publik NPM.
- [ ] NPM dapat mengakses endpoint health VM.
- [ ] Proxy Host NPM sudah dibuat.
- [ ] Sertifikat SSL berhasil diterbitkan.
- [ ] Force SSL sudah aktif.
- [ ] Access List atau VPN sudah diuji.
- [ ] Port administrasi dan database tidak terbuka ke internet.
- [ ] Login superadmin dan member berhasil melalui domain.
- [ ] Backup PostgreSQL terbaru tersedia.

## File Deployment

- `moams.service`: unit systemd untuk aplikasi Nuxt.
- `nginx-moams.conf`: konfigurasi Nginx origin.
- `README.md`: dokumentasi deployment ini.
