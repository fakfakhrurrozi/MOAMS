# Deployment MOAMS Nuxt

Dokumen ini berisi bentuk umum deployment. Untuk prosedur yang benar-benar dipakai pada VM
BMKG (struktur folder, systemd, backup, dan langkah rilis), rujukan utamanya adalah
`deploy/README.md` dan `DOKUMENTASI_LENGKAP_MOAMS.md`.

Arsitektur production:

```text
User Browser
  -> HTTPS
  -> Nginx
  -> Nuxt/Nitro Node Server
  -> PostgreSQL / Storage
```

## Build

```bash
npm ci
npm run build
node .output/server/index.mjs
```

## Environment

```env
NUXT_SESSION_SECRET=change-this-long-random-secret
NUXT_HOST=127.0.0.1
NUXT_PORT=3000
DATABASE_URL=postgresql://moams_app:sandi@127.0.0.1:5432/moams
NUXT_MONITORING_API_URL=http://202.90.199.148:8610
NUXT_MONITORING_REPORT_MODE=daily
NUXT_DOCUMENT_UPLOAD_DIR=/home/bmkg_obs/apps/shared/uploads
NUXT_ES_PERFORMANCE_URL=https://mms.bmkg.go.id/seecharts/api/console/proxy
NUXT_ES_PERFORMANCE_USERNAME=akun-elasticsearch
NUXT_ES_PERFORMANCE_PASSWORD=sandi-elasticsearch
```

Kredensial Elasticsearch wajib diisi. Tanpa kredensial itu Monitoring VAWS, Monitoring MAWS,
jalur kapal VAWS, dan bagian kapal pada Aloptama Terdekat menolak permintaan dengan pesan
yang menyebutkan penyebabnya.

Tabel PostgreSQL dibuat otomatis saat aplikasi pertama dijalankan, termasuk tabel penyimpanan
monitoring 30 hari (`vaws_positions`, `xband_reports`, `aws_maritim_reports`, beserta tabel
status sinkronisasinya). Tidak ada langkah migrasi manual.

## Systemd Contoh

```ini
[Unit]
Description=MOAMS Nuxt
After=network.target

[Service]
WorkingDirectory=/opt/moams-nuxt
ExecStart=/usr/bin/node .output/server/index.mjs
Restart=always
Environment=NUXT_HOST=127.0.0.1
Environment=NUXT_PORT=3000
Environment=NUXT_SESSION_SECRET=change-this

[Install]
WantedBy=multi-user.target
```

## Nginx Contoh

```nginx
server {
    listen 80;
    server_name moams.example.go.id;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

## Publik Melalui Nginx Proxy Manager

Arsitektur tanpa Cloudflare:

```text
Internet
  -> DNS moams.pusmar.id
  -> IP publik/router (TCP 443)
  -> Nginx Proxy Manager
  -> http://10.202.55.33:80
  -> Nginx origin
  -> Nuxt/Nitro 127.0.0.1:3000
  -> PostgreSQL 127.0.0.1:5432
```

Konfigurasi Proxy Host di Nginx Proxy Manager:

```text
Domain Names: moams.pusmar.id
Scheme: http
Forward Hostname/IP: 10.202.55.33
Forward Port: 80
Websockets Support: aktif
Block Common Exploits: aktif
SSL Certificate: Let's Encrypt
Force SSL: aktif
HTTP/2 Support: aktif
HSTS: aktif setelah HTTPS teruji
```

DNS publik harus memiliki record `A` untuk `moams.pusmar.id` yang menunjuk
ke Nginx Proxy Manager pada `202.90.198.216`. Router hanya meneruskan
TCP 443 ke NPM. TCP 80 dapat diteruskan jika diperlukan untuk penerbitan atau
pembaruan sertifikat HTTP challenge.

Untuk membatasi sistem bagi pengguna internal, gunakan Access List NPM yang
mengizinkan IP publik kantor dan menolak alamat lain. Jika IP pengguna berubah-ubah,
gunakan VPN seperti Tailscale/WireGuard atau identity proxy seperti Authelia/Authentik;
Basic Authentication NPM tidak menggantikan autentikasi pengguna MOAMS.

Setelah alamat internal NPM diketahui, firewall VM harus membatasi TCP 80 agar
hanya dapat diakses dari IP NPM. Jangan meneruskan port 22, 3000, 5432, atau port
panel administrasi NPM ke internet. Akses SSH tetap melalui jaringan internal atau
Tailscale.

## Keputusan Production yang Sudah Berjalan

- Database: PostgreSQL 16 pada VM, database `moams`, role aplikasi `moams_app`.
- Penyimpanan berkas: disk lokal VM pada `/home/bmkg_obs/apps/shared/uploads`, di luar folder
  release agar tidak hilang saat versi diganti.
- Proses: systemd `moams.service` dengan `Restart=always`, dijalankan sebagai `bmkg_obs`.
- Akses publik: Tailscale Funnel pada `https://moams.tail1cbf2e.ts.net`.
- Autentikasi: tabel pengguna internal MOAMS dengan role Public, Member, dan Superadmin.

## Masih Terbuka

- Domain kustom `moams.pusmar.id` melalui Nginx Proxy Manager, menunggu record DNS publik.
- Integrasi SSO/LDAP kantor bila nanti diperlukan.
