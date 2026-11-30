# Nginx Proxy Manager untuk MOAMS

Paket ini dipasang pada VPS yang memiliki IP publik dan port TCP 80/443.
Jangan menjalankannya pada VM MOAMS saat ini karena port 80 sudah dipakai
Nginx origin dan jalur publik jaringan dipakai gateway SSL VPN.

## Arsitektur

```text
Internet
  -> moams.pusmar.id
  -> 202.90.198.216 TCP 80/443
  -> Nginx Proxy Manager
  -> Tailscale
  -> http://100.81.60.113:80
  -> MOAMS
```

## Prasyarat VPS

- Ubuntu Server 24.04 LTS;
- public IPv4 statis;
- akses SSH dengan hak sudo;
- TCP 80 dan 443 belum digunakan;
- domain `pusmar.id` sudah aktif;
- VPS dapat dimasukkan ke Tailnet yang sama dengan VM MOAMS.

## Instalasi

Pasang Docker menggunakan dokumentasi resmi Docker, lalu jalankan dari folder
ini:

```bash
docker compose pull
docker compose up -d
docker compose ps
```

Panel administrasi sengaja hanya mendengarkan pada localhost. Buka SSH tunnel
dari komputer administrator:

```bash
ssh -L 8181:127.0.0.1:81 <user>@<ip-publik-vps>
```

Kemudian buka `http://127.0.0.1:8181` pada browser administrator.

## Tailscale

Pasang Tailscale pada host VPS dan gabungkan ke Tailnet VM. Uji koneksi origin:

```bash
tailscale ping 100.81.60.113
curl http://100.81.60.113/api/health
```

Jangan lanjut membuat Proxy Host sebelum endpoint health menghasilkan status
`ok` dan storage `postgresql`.

## DNS

Buat record pada pengelola DNS:

```text
Type: A
Name: moams
Value: 202.90.198.216
TTL: 300
```

Pastikan `moams.pusmar.id` sudah mengarah ke IP VPS sebelum meminta sertifikat.

## Proxy Host MOAMS

Pada Nginx Proxy Manager, buat Proxy Host:

```text
Domain Names: moams.pusmar.id
Scheme: http
Forward Hostname/IP: 100.81.60.113
Forward Port: 80
Cache Assets: nonaktif
Block Common Exploits: aktif
Websockets Support: aktif
```

Pada tab SSL:

```text
Request a new SSL Certificate: aktif
Force SSL: aktif
HTTP/2 Support: aktif
HSTS: aktif setelah HTTPS berhasil diuji
```

## Firewall VPS

Buka hanya layanan publik dan administrasi yang diperlukan:

```bash
sudo ufw allow 22/tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
```

Port 81 tidak perlu dibuka karena panel diakses melalui SSH tunnel. Batasi SSH
ke IP administrator atau Tailscale setelah koneksi tersebut teruji.

## Verifikasi

```bash
curl -I http://moams.pusmar.id
curl -I https://moams.pusmar.id
```

Periksa juga dari jaringan seluler. HTTP harus berpindah ke HTTPS, sertifikat
harus valid untuk `moams.pusmar.id`, dan halaman login MOAMS harus tampil.

## Infrastruktur yang Ditemukan

- Nginx Proxy Manager: `202.90.198.216`;
- panel administrasi: `http://202.90.198.216:81`;
- DNS `pusmar.id`: nameserver Qwords;
- origin MOAMS: `100.81.60.113:80` melalui Tailscale.

Panel port 81 saat ini dapat dijangkau dari internet. Setelah akses administrator
tersedia, batasi panel ke jaringan internal, VPN, atau alamat administrator.

## Informasi yang Belum Tersedia

Deployment publik belum dapat dijalankan sampai tersedia:

- akun administrator Nginx Proxy Manager;
- akses pengelolaan DNS Qwords;
- konfirmasi bahwa host NPM dapat mengakses Tailnet VM atau origin internal.
