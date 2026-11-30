# Rancangan MCP Connector MOAMS

Status: **tahap 1 (trial) sudah diimplementasikan dan diuji lokal, 2026-11-19**.
Bagian 10 berisi apa yang dibangun dan cara mengaktifkannya. Bagian 1–9 adalah
rancangan awal. Untuk trial ada beberapa penyederhanaan (bagian 10.2).
Tujuan: semua pekerjaan MOAMS (lihat, tambah, ubah, hapus data) bisa dilakukan
dari chat Claude di desktop maupun HP, secara bertahap, hanya untuk pemakaian
pribadi pemilik akun.

---

## 1. Kondisi server saat ini (dicek 2026-11-19 via `ssh moams-vm`)

| Hal | Nilai |
|---|---|
| URL publik | `https://moams.tail1cbf2e.ts.net` (Tailscale Funnel, port 443) |
| Alur | Funnel → Nginx `:80` → Nuxt/Nitro `127.0.0.1:3000` → PostgreSQL `127.0.0.1:5432` |
| Port Funnel | **443, 8443, dan 10000 sudah terpakai semua** (10000 = layanan lain `:8088`, `/aloptama` `:8090`) |
| Node.js | v22.23.2 |
| Tailscale | 1.104.6 |
| Release aktif | `moams-20261105-111545` (kode lokal sudah jauh lebih baru) |
| Disk | 7,8 GB bebas (84 % terpakai) |
| Service | `moams`, `nginx`, `postgresql`: aktif |

Kesimpulan:
- Funnel tidak punya port sisa, dan memang tidak perlu. **MCP dipasang di
  domain dan port yang sama** dengan path baru `/mcp`. Funnel dan Nginx tidak
  perlu diubah karena `location /` sudah meneruskan semua path ke Nuxt.
- **Tidak ada service atau proses baru.** MCP menjadi bagian dari aplikasi Nuxt
  MOAMS, jadi ikut release, systemd, dan backup yang sudah ada.

## 2. Arsitektur

```text
Claude (desktop / HP / web)
   │  HTTPS, OAuth Bearer token
   ▼
Server Anthropic  ──►  https://moams.tail1cbf2e.ts.net/mcp
                          │ Tailscale Funnel → Nginx → Nuxt/Nitro
                          ▼
                     server/routes/mcp.ts         (protokol MCP, Streamable HTTP, stateless)
                          │ validasi token → user MOAMS
                          ▼
                     server/utils/mcp/tools/*.ts  (definisi tool)
                          │ panggilan internal ke API yang SUDAH ADA,
                          │ dengan sesi milik user tersebut
                          ▼
                     server/api/assets, maintenance, calibration, ...
                          ▼
                     PostgreSQL (moams_state)
```

Prinsip utama: **tool MCP tidak menulis data sendiri.** Setiap tool memanggil
endpoint `/api/...` yang sudah dipakai halaman web, dengan cookie sesi yang
dibuat khusus untuk user pemilik token. Akibatnya:
- validasi, aturan role (`requireEditor`, `requireSuperadmin`), sinkronisasi
  sensor dan spare part, serta upload ke Google Drive **persis sama** dengan
  input lewat web;
- tidak ada logika bisnis ganda yang bisa berbeda perilaku.

Perubahan kecil di `server/utils/auth.ts`: ekspor fungsi
`sessionCookieFor(event, username)` (memakai `sessionToken` yang sudah ada)
agar tool bisa memanggil API internal sebagai user tersebut.

Pustaka: `@modelcontextprotocol/sdk` (transport Streamable HTTP, mode stateless)
dan `zod` untuk skema input tool.

## 3. Autentikasi (OAuth 2.1, dibangun di dalam MOAMS)

Custom connector Claude memakai OAuth 2.1 dengan PKCE dan Dynamic Client
Registration. Login tetap memakai **username dan password MOAMS yang sudah
ada**, jadi tidak perlu akun baru atau layanan pihak ketiga.

### Endpoint baru

| Endpoint | Fungsi |
|---|---|
| `GET /.well-known/oauth-protected-resource` (+ `/mcp`) | Memberi tahu Claude bahwa `/mcp` dilindungi oleh server otorisasi MOAMS |
| `GET /.well-known/oauth-authorization-server` | Metadata OAuth (alamat authorize, token, register; metode `S256`) |
| `POST /oauth/register` | Pendaftaran client dinamis oleh Claude |
| `GET/POST /oauth/authorize` | Halaman login MOAMS → layar persetujuan "Izinkan Claude mengakses MOAMS sebagai *username*?" |
| `POST /oauth/token` | Tukar kode → access token, dan perpanjangan dengan refresh token |
| `POST /oauth/revoke` | Mencabut token |
| `POST /mcp` | Endpoint MCP; tanpa token valid → `401` + header `WWW-Authenticate` |

### Pengamanan (karena endpoint terbuka ke internet lewat Funnel)

1. **Daftar putih user:** `NUXT_MCP_ALLOWED_USERS=<username-anda>` di
   `.env.moams`. User lain tidak bisa memberi izin walaupun password-nya benar.
2. **Daftar putih redirect:** client hanya boleh mendaftar dengan
   `redirect_uri` milik Claude (`https://claude.ai/api/mcp/auth_callback`,
   `https://claude.com/api/mcp/auth_callback`). Pihak lain tidak bisa membuat
   client yang mengarah ke situs mereka.
3. **PKCE S256 wajib.** Kode otorisasi sekali pakai dan berlaku 5 menit.
4. **Access token** ditandatangani HMAC dan berlaku 1 jam. **Refresh token**
   berlaku 30 hari, disimpan sebagai hash, dirotasi setiap kali dipakai, dan
   bisa dicabut.
5. **Pembatasan percobaan login** di `/oauth/authorize` (misalnya 5 kali per
   15 menit per IP dan per username).
6. **Saklar utama:** `NUXT_MCP_AKTIF=false` mematikan semua endpoint di atas
   (respons 404) tanpa perlu deploy ulang, cukup restart service.
7. Secret token terpisah dari sesi web: `NUXT_MCP_TOKEN_SECRET`.

### Penyimpanan

Tabel PostgreSQL baru, **terpisah dari `moams_state`**, supaya token dan log
tidak ikut menulis ulang seluruh data MOAMS:

```sql
moams_mcp_client  (client_id, nama, redirect_uris, dibuat)
moams_mcp_token   (hash_refresh, client_id, username, kedaluwarsa, dicabut)
moams_mcp_audit   (waktu, username, tool, ringkasan_argumen, hasil, id_terkait)
```

Saat pengembangan lokal (tanpa `DATABASE_URL`), data ini disimpan di
`server/data/mcp-*.json`, mengikuti pola `store.ts`.

### Log audit dan halaman admin

Setiap pemanggilan tool tercatat di `moams_mcp_audit`. Halaman admin baru
`/admin/mcp` (hanya SUPERADMIN) berisi:
- daftar koneksi aktif, dengan tombol **Cabut**;
- riwayat aksi Claude, misalnya "10:21 tambah_maintenance MAWS-0123 ✓".

## 4. Desain tool (hemat token)

Aturan desain:
- **Sedikit tool, tapi generik per modul.** Setiap definisi tool ikut terkirim
  di setiap pesan, jadi jumlahnya ditekan.
- **Hasil ringkas:** daftar hanya mengembalikan kolom penting, maksimal 20
  baris per halaman, dengan `cursor`. Detail lengkap hanya lewat tool `detail`.
- **Deskripsi singkat dalam bahasa Indonesia.**
- Tool tulis dan hapus diberi anotasi MCP (`readOnlyHint` / `destructiveHint`),
  sehingga Claude meminta persetujuan Anda sebelum menjalankannya.
- Tool hapus mewajibkan `konfirmasi: "<kode aset/ID>"` yang cocok dengan
  data yang akan dihapus.

### Tahap 1: Aset, Maintenance, Referensi (target pertama)

| Tool | Jenis | Memanggil |
|---|---|---|
| `moams_referensi(jenis)` | baca | catalogs, maintenance-templates, sensor-templates: nilai sah untuk kategori, status, jenis maintenance, dan sebagainya, agar Claude memetakan isi PDF dengan benar |
| `moams_cari_aset(q?, kategori?, provinsi?, status?, cursor?)` | baca | `GET /api/assets` (difilter dan diringkas di sisi MCP) |
| `moams_detail_aset(id_atau_kode, bagian?)` | baca | `GET /api/assets/[id]`; `bagian` = `ringkas`/`sensor`/`maintenance`/`kalibrasi`/`dokumen` |
| `moams_simpan_aset(id?, data)` | tulis | tanpa `id` → `POST /api/assets`; dengan `id` → `PUT /api/assets/[id]` (PUT sudah bersifat merge, jadi cukup kirim field yang berubah) |
| `moams_hapus_aset(id, konfirmasi)` | hapus | **endpoint belum ada**, lihat §6 |
| `moams_cari_maintenance(aset?, dari?, sampai?, jenis?, cursor?)` | baca | `GET /api/maintenance` |
| `moams_simpan_maintenance(id?, data)` | tulis | `POST` / `PUT /api/maintenance` (JSON; lampiran berupa `documentLinks`) |
| `moams_hapus_maintenance(id, konfirmasi)` | hapus | `DELETE /api/maintenance/[id]` |
| `moams_ringkasan()` | baca | `GET /api/dashboard` + `GET /api/alerts` (ringkas) |

Total 9 tool, kira-kira 2–3 ribu token definisi per pesan.

### Tahap 2: Kalibrasi, Dokumen, Spare Part, Portable, Monitoring

`moams_cari/simpan/hapus_kalibrasi`, `moams_cari/simpan_dokumen` (link),
`moams_spare_part(aksi, ...)` (termasuk transaksi masuk/keluar),
`moams_portable(aksi, ...)`, dan `moams_monitoring(jenis, aset?, periode?)`
untuk VAWS, MAWS, X-Band, AWS Maritim, dan Terdekat (baca saja).

### Tahap 3: Administrasi dan Laporan

`moams_pengguna(aksi, ...)` dan `moams_master_data(aksi, ...)` (SUPERADMIN),
`moams_template(aksi, ...)`, serta `moams_insiden(aksi, ...)` untuk Laporan
Kecelakaan Kapal.

Agar jumlah tool tidak membengkak, tahap 2 dan 3 memakai pola
`modul(aksi, ...)`.

## 5. Alur "tambah maintenance dari PDF"

1. Anda melampirkan PDF di chat Claude (HP/desktop): "Tambahkan maintenance
   dari laporan ini."
2. Claude membaca PDF, lalu memanggil `moams_cari_aset` untuk mencocokkan
   stasiun/kode aset dan `moams_referensi("maintenance")` untuk jenis dan
   checklist yang sah.
3. Claude menampilkan ringkasan isian: aset, tanggal, jenis, teknisi, uraian,
   checklist, dan penggantian sensor bila ada. Anda menjawab "ok" atau
   mengoreksi.
4. Claude memanggil `moams_simpan_maintenance`. Hasilnya berupa ID dan tautan
   ke halaman maintenance di MOAMS.

**Keterbatasan lampiran berkas:** Claude dapat membaca isi PDF, tetapi tidak
dapat meneruskan berkas aslinya ke tool MCP. Cara melampirkan dokumen asli:
- **Rekomendasi:** simpan PDF di Google Drive (connector Drive sudah aktif di
  akun Anda). Claude akan menyertakan tautannya sebagai `documentLinks`, yang
  sudah didukung oleh endpoint maintenance.
- Atau unggah manual lewat halaman MOAMS setelah data dibuat.

## 6. Keputusan yang perlu Anda ambil

| # | Pertanyaan | Usulan |
|---|---|---|
| M1 | **Hapus aset:** saat ini MOAMS **tidak punya endpoint hapus aset**, termasuk dari web. Hapus permanen juga harus menangani maintenance, kalibrasi, dokumen, dan foto yang terkait. | Tahap 1 cukup **nonaktifkan** (ubah status, misalnya `DECOMMISSIONED`). Hapus permanen dibuat sebagai endpoint baru yang menolak bila aset masih punya riwayat, kecuali Anda minta cascade. |
| M2 | Akun yang dipakai Claude | Akun SUPERADMIN Anda sendiri, satu-satunya di `NUXT_MCP_ALLOWED_USERS`. |
| M3 | Masa berlaku koneksi | Refresh token 30 hari. Setelah itu login ulang sekali lewat Claude. |
| M4 | Persetujuan sebelum menulis | Tetap aktif untuk tool tulis/hapus (pengaturan di Claude). Tool baca boleh "selalu izinkan". |

## 7. Langkah implementasi dan deploy

1. **Kode (lokal):** `server/routes/mcp.ts`, `server/routes/oauth/*`,
   `server/routes/.well-known/*`, `server/utils/mcp/*`, halaman
   `app/pages/oauth/authorize.vue` dan `app/pages/admin/mcp.vue`, ekspor
   `sessionCookieFor` di `auth.ts`, serta dependensi `@modelcontextprotocol/sdk`
   dan `zod`. Middleware `auth.global.ts` harus mengecualikan `/oauth/*`.
2. **Uji lokal:** MOAMS dev `:3001` + MCP Inspector (`npx
   @modelcontextprotocol/inspector`) untuk alur OAuth dan semua tool, serta
   tes otomatis untuk token, PKCE, daftar putih, dan role.
3. **Siapkan `.env.moams` di VM** (oleh Anda, dengan sudo):
   ```env
   NUXT_MCP_AKTIF=true
   NUXT_MCP_ALLOWED_USERS=<username-anda>
   NUXT_MCP_TOKEN_SECRET=<openssl rand -base64 48>
   ```
4. **Deploy release baru** dengan `kemas-rilis.sh` seperti biasa.
   Perhatian: release aktif masih `moams-20261105`, jadi release ini juga
   membawa semua perubahan lokal sejak itu (Produk Satelit default OFF di
   production). Backup database dibuat otomatis sebelum release.
5. **Cek:** `curl https://moams.tail1cbf2e.ts.net/.well-known/oauth-authorization-server`
   dan `curl -i -X POST .../mcp` (harus `401` + `WWW-Authenticate`).
6. **Hubungkan di Claude:** Settings → Connectors → Add custom connector →
   URL `https://moams.tail1cbf2e.ts.net/mcp` → login MOAMS → Izinkan.
   Connector otomatis tersedia juga di aplikasi HP dengan akun yang sama.
7. **Uji nyata:** cari aset, lalu tambah satu maintenance uji dan hapus lagi,
   lalu periksa log di `/admin/mcp`.

Rollback: set `NUXT_MCP_AKTIF=false` lalu `sudo systemctl restart moams`, atau
kembalikan symlink release sebelumnya.

## 8. Catatan pemakaian kuota

- Biaya tetap per pesan: definisi tool (±2–3 ribu token pada tahap 1).
  Matikan connector di chat yang tidak membutuhkan MOAMS.
- Biaya per aksi: kecil, karena hasil tool ringkas dan dipaginasi.
- PDF: dihitung per halaman. Laporan maintenance biasa (1–5 halaman) masih
  wajar.
- Mulai chat baru untuk setiap tugas. Riwayat chat panjang diproses ulang di
  setiap pesan.

## 9. Risiko yang sudah diketahui

- **Penulisan bersamaan:** `writeData` menulis ulang seluruh `moams_state`.
  Bila Claude dan pengguna web menyimpan pada detik yang sama, salah satu
  perubahan bisa tertimpa. Risiko ini sudah ada sebelumnya dan tidak
  bertambah besar karena MCP. Bisa ditangani nanti dengan pengecekan
  `updated_at` (optimistic lock).
- **Endpoint publik:** `/mcp` dan `/oauth/*` bisa dijangkau dari internet.
  Mitigasinya ada di §3: daftar putih user dan redirect, PKCE, pembatasan
  login, saklar utama, dan log audit.

---

## 10. Implementasi tahap 1 (trial), 2026-11-19

### 10.1 Berkas

| Berkas | Isi |
|---|---|
| `server/routes/mcp.ts` | Endpoint MCP (JSON-RPC, Streamable HTTP stateless, respons JSON) |
| `server/routes/oauth/register.ts` | Dynamic Client Registration |
| `server/routes/oauth/authorize.ts` | Halaman login/izin (HTML langsung, bukan halaman Vue) |
| `server/routes/oauth/token.ts` | Token: authorization_code + PKCE, refresh_token |
| `server/routes/.well-known/oauth-*.ts` | Metadata OAuth untuk discovery |
| `server/utils/mcp/config.ts` | Saklar, daftar izin, URL publik, CORS |
| `server/utils/mcp/tokens.ts` | Token bertanda tangan HMAC |
| `server/utils/mcp/oauth.ts` | Metadata, validasi Bearer, pembatasan login |
| `server/utils/mcp/tools.ts` | 9 tool |
| `server/utils/auth.ts` | **Satu-satunya berkas lama yang berubah**: tambahan fungsi `sessionCookieHeader()` |

Tidak ada dependensi, tabel database, atau perubahan Nginx/Funnel/nuxt.config.

### 10.2 Penyederhanaan untuk trial (dibanding bagian 3)

- **Token stateless.** Tidak ada tabel `moams_mcp_*`. Token adalah payload
  bertanda tangan HMAC: access 1 jam, refresh 30 hari, kode otorisasi 5 menit
  dan sekali pakai. Pencabutan akses:
  - satu user: hapus dari `NUXT_MCP_ALLOWED_USERS`, lalu restart. Dicek di
    setiap pemanggilan dan setiap perpanjangan token;
  - semua user: ganti `NUXT_MCP_TOKEN_SECRET`, lalu restart.
- **Log audit = log service.** `journalctl -u moams | grep '\[mcp\]'` mencatat
  izin, token, setiap tool (user, nama tool, OK/GAGAL, argumen ringkas), serta
  login gagal. Belum ada halaman `/admin/mcp`.
- **Hapus aset = `moams_nonaktifkan_aset`** (status INACTIVE/DECOMMISSIONED).
- **Penggantian sensor dan suku cadang** pada maintenance belum didukung lewat
  chat. Maintenance yang memuatnya ditolak untuk diubah lewat MCP, supaya data
  itu tidak terhapus.

### 10.3 Tool

`moams_referensi`, `moams_cari_aset`, `moams_detail_aset`, `moams_simpan_aset`
(bisa `salin_sensor_dari` aset sejenis), `moams_nonaktifkan_aset`,
`moams_cari_maintenance`, `moams_simpan_maintenance`, `moams_hapus_maintenance`,
`moams_ringkasan`. Definisi semua tool ±7.000 karakter (±2.000 token per pesan).

### 10.4 Hasil uji lokal

- **OAuth + protokol, 21/21 lulus:**
  - 401 + `WWW-Authenticate` tanpa token;
  - discovery metadata;
  - redirect asing ditolak saat register dan saat authorize;
  - password salah dan user di luar daftar ditolak;
  - PKCE salah ditolak;
  - kode tidak bisa dipakai ulang;
  - refresh token berfungsi dan tidak bisa dipakai client lain;
  - token palsu ditolak.
- **Tool:** semua dicoba pada data lokal: tambah/ubah/hapus maintenance (dengan
  tautan Drive), tambah aset dengan salin sensor, ubah aset, nonaktifkan aset,
  serta validasi master data dan konfirmasi salah. Data lokal dikembalikan dari
  backup sesudah uji.
- **Build production:**
  - tanpa env MCP → semua endpoint 404 dan `/api/health` 200;
  - `AKTIF=true` tanpa secret → tetap 404;
  - lengkap → berfungsi, redirect localhost ditolak.

### 10.5 Aktivasi di VM

1. Tambahkan ke `/home/bmkg_obs/apps/.env.moams` (oleh pemilik VM, dengan sudo):
   ```env
   NUXT_MCP_AKTIF=true
   NUXT_MCP_ALLOWED_USERS=<username-MOAMS-anda>
   NUXT_MCP_PUBLIC_URL=https://moams.tail1cbf2e.ts.net
   NUXT_MCP_TOKEN_SECRET=<hasil: openssl rand -base64 48>
   ```
2. Deploy release baru seperti biasa (`bash deploy/kemas-rilis.sh` → scp →
   `npm ci && npm run build` → ganti symlink → `sudo systemctl restart moams`).
3. Cek dari luar:
   `curl -i -X POST https://moams.tail1cbf2e.ts.net/mcp` → harus `401`.
4. Di Claude: **Settings → Connectors → Add custom connector**, URL
   `https://moams.tail1cbf2e.ts.net/mcp` → Connect → login MOAMS. Connector
   langsung muncul juga di aplikasi HP.
5. Mematikan: hapus atau ganti `NUXT_MCP_AKTIF=false`, lalu
   `sudo systemctl restart moams`.

## 11. Implementasi tahap 2, 2026-11-20

Laporan Kecelakaan Kapal dipindah dari tahap 3 ke tahap 2. Tahap 3 tersisa:
pengguna, master data, template maintenance.

### 11.1 Yang ditambahkan

| Fitur | Isi |
|---|---|
| Halaman **Admin → MCP Connector** (`/admin/mcp`, Superadmin) | Saklar aktif, daftar user + tingkat akses, klien (Claude, ChatGPT, redirect tambahan), batas aksi massal, masa simpan log, cabut koneksi per user/semua, koneksi 30 hari, log aktivitas dengan filter |
| Pengaturan di database | `moams_side_state` nama `mcp-pengaturan`. Env tinggal infrastruktur: `NUXT_MCP_AKTIF`, `NUXT_MCP_TOKEN_SECRET`, `NUXT_MCP_PUBLIC_URL`. `NUXT_MCP_ALLOWED_USERS` hanya isian awal sampai pengaturan pertama kali disimpan |
| Log aktivitas | Tabel `moams_mcp_log` (login, izin, token, registrasi klien, setiap tool, unggah, unduh, aksi admin). Dipangkas otomatis sesuai masa simpan |
| Tingkat akses | BACA / TULIS / PENUH, dibatasi role: Public ≤ BACA, Admin/UPT/Teknisi ≤ TULIS (hak per peran tetap berlaku, lihat `shared/peran.ts`), PENUH (hapus + massal) hanya Superadmin. Tool yang tidak boleh dipakai tidak ditampilkan ke klien |
| Pencabutan | Token membawa versi `<global>.<user>`; "cabut" menaikkan versi sehingga token dan tautan unggah/unduh lama langsung batal |
| ChatGPT | Redirect `https://chatgpt.com/connector_platform_oauth_redirect` dan `https://chatgpt.com/connector/oauth/{id}`; `iss` (RFC 9207) disertakan pada redirect otorisasi dan diumumkan di metadata |
| Unggah berkas | `moams_unggah` membuat tautan `/mcp-unggah/<token>` (60 menit, ≤ 10 berkas) ke tujuan DOKUMEN, MAINTENANCE_DOKUMEN, MAINTENANCE_FOTO, KALIBRASI_DOKUMEN, PORTABLE_FOTO. Dipakai lewat `curl -F` dari sandbox AI, atau dibuka pengguna di browser (pilih berkas, tanpa login). Berkas diteruskan ke API MOAMS yang sama dengan web (Drive, validasi) |
| Unduh berkas | `/mcp-berkas/<token>` (60 menit, tanpa login): berkas dokumen dan DOCX Laporan Kecelakaan Kapal |
| Penggantian sensor & suku cadang | `moams_simpan_maintenance` mendukung `penggantian_sensor` (unit dari gudang opsional) dan `suku_cadang`. Saat mengubah, data lama dipertahankan bila argumennya tidak dikirim |
| Aksi massal | `moams_massal`: ubah field yang sama pada banyak aset; pratinjau → token 10 menit → konfirmasi `UBAH <n> ASET` diketik pengguna; cadangan data otomatis sebelum dijalankan; dibatasi jumlah dari admin. Penghapusan massal tidak tersedia lewat MCP |
| Ekstraksi data | `moams_ekspor`: tabel ringkas `{kolom, baris}` sampai 500 baris per halaman untuk aset, sensor, maintenance, kalibrasi, dokumen, suku cadang, penggunaan portable |

Tool baru: `moams_kalibrasi`, `moams_dokumen`, `moams_suku_cadang`,
`moams_portable`, `moams_monitoring`, `moams_laporan_kapal`, `moams_unggah`,
`moams_ekspor`, `moams_massal` (total 18; definisi ±24.600 karakter ≈ 7.000
token per pesan untuk akses PENUH).

Penghapusan lewat MCP (maintenance, dokumen umum, barang suku cadang tanpa
transaksi, log penggunaan portable, kasus kapal) hanya untuk akses PENUH dan
wajib konfirmasi ketik ulang kode/nomor/judul. Penghapusan lewat web tidak
berubah.

### 11.2 Berkas

`server/utils/mcp/{bantu,pengaturan,log,tautan,registry,tools,tools-catatan,tools-gudang,tools-pantau,tools-data}.ts`,
`server/routes/mcp-unggah/[token].ts`, `server/routes/mcp-berkas/[token].ts`,
`server/api/admin/mcp/{index.get,index.put,cabut.post,log.get}.ts`,
`app/pages/admin/mcp.vue`, menu di `app/layouts/admin.vue`.
Endpoint API lama tidak diubah.

### 11.3 Hasil uji lokal (server produksi terisolasi, salinan data)

51 dari 54 pemeriksaan lulus; 3 sisanya kesalahan skrip uji (jumlah tool 18,
judul lampiran, berkas DOCX belum disalin) dan lulus setelah diperbaiki:
OAuth + `iss`, ekspor, kalibrasi, dokumen, suku cadang (stok masuk, terpakai,
kembali saat maintenance dihapus), penggantian sensor (SN aset berubah dan
kembali), ubah maintenance tanpa menghapus penggantian, unggah PDF ke
maintenance dan dokumen baru, unduh dokumen dan DOCX laporan lewat tautan,
aksi massal (konfirmasi salah ditolak, token sekali pakai, cadangan dibuat),
tingkat BACA menyembunyikan tool tulis, registrasi ChatGPT diterima dan
redirect asing ditolak, cabut koneksi (token dan tautan lama ditolak),
nonaktif dari admin → 404. Halaman admin tanpa galat di 1440 px dan 390 px.

### 11.4 Setelah deploy

1. Buka **Admin → MCP Connector**. Daftar user awal diambil dari
   `NUXT_MCP_ALLOWED_USERS`; atur tingkatnya lalu **Simpan Pengaturan**.
2. Untuk ChatGPT: centang **ChatGPT**, simpan, lalu di ChatGPT tambahkan
   connector dengan URL `https://moams.tail1cbf2e.ts.net/mcp`.
3. Agar Claude bisa mengunggah langsung dari sandbox-nya, tambahkan domain
   `moams.tail1cbf2e.ts.net` ke daftar domain yang diizinkan pada pengaturan
   eksekusi kode Claude. Tanpa itu, Claude memberikan tautan unggah untuk
   dibuka pengguna.
