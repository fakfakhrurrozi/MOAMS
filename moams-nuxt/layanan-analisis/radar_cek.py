"""Pemeriksaan ketersediaan dan isi berkas radar untuk halaman Monitoring Radar MOAMS.

Cakupan mengikuti konfigurasi monitoring HF Radar pengelola (folder
monitoring-hf-radar: hf_radar_config.pyw, config_monitor.py, config_monthly.py):

- HF Radar Array (WERA), 8 area. Mode tsunami memakai frekuensi rendah (L) saja,
  mode oseanografi L dan H. Per area dan frekuensi:
  * radial arus per site (crad; cadangan crad_netcdf) dan radial gelombang/angin
    per site (wrad; Yogyakarta dan cadangan wav_asc);
  * grid gabungan arus, gelombang, angin (cur/wav/win_asc_netcdf);
  * eddies (eddie_out_nc/netcdf, frekuensi L);
  * tsunami PROB, RSDL, TSU.crad per site (area mode tsunami).
- HF Radar Monopoles (CODAR), 4 jaringan: radial per site (.ruv), total (.tuv),
  dan total NetCDF. Server Monopoles tidak terbuka langsung dari VM, sehingga
  bisa disambungkan lewat server data observasi (direct-tcpip).
- X-Band: HRC WaMoS (.HRC.tar.gz) dan NetCDF HIRES.

Isi SEMUA berkas dibuka, kecuali produk tsunami: berkasnya muncul tiap +-33 detik
(+-2.600 per jenis per site per hari), jadi satu berkas per slot 10 menit yang
dibuka isinya dan jumlah berkas di slot itu dilaporkan. Berkas biner WERA dibaca
sebagian (hanya rekaman yang perlu), radial CODAR hanya bagian kepalanya.

Hasil per berkas disimpan di cache (kunci: path, ukuran, mtime), jadi panggilan
berikutnya hanya membuka berkas baru. Satu panggilan dibatasi waktunya; berkas
yang belum sempat dibuka dikembalikan dengan `dicek: false` dan diperiksa pada
panggilan berikutnya. Klasifikasi (LENGKAP/SEBAGIAN/KOSONG) dilakukan MOAMS.
"""
from __future__ import annotations

import io
import json
import logging
import os
import re
import struct
import tarfile
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import date, datetime, timedelta, timezone

import numpy as np

import hfradar

log = logging.getLogger("layanan-analisis.radar")

OBS_ROOT = "/data/share/observation"
XBAND_SITE = ["BATAM", "BELAWAN", "PADANG"]
NAMA_XBAND = {"BATAM": "Batam", "BELAWAN": "Belawan", "PADANG": "Padang"}

# ---------------------------------------------------------------- konfigurasi Array
# Sama dengan AREAS / SFTP_SERVERS di hf_radar_config.pyw. Kredensial: HFRADAR_ARRAY_<AREA>_*;
# bila area belum punya entri sendiri, host di bawah dipakai dengan akun Array lain yang sudah diisi
# (semua server WERA memakai akun yang sama).
AREA_ARRAY = {
    "SUNDA": {"host": "10.20.220.73", "base": "SundaStrait", "mode": "TSUNAMI", "lokasi": "Selat Sunda",
              "situs": ["A1-Carita", "A1-Tanjung"]},
    "YOGYAKARTA": {"host": "10.20.220.81", "base": "Yogyakarta", "mode": "TSUNAMI", "lokasi": "Yogyakarta",
                   "situs": ["A5-Pandan", "A5-Glagah"]},
    "PADANG": {"host": "10.20.220.79", "base": "Padang", "mode": "TSUNAMI", "lokasi": "Padang",
               "situs": ["A4-Anas", "A4-AlHakim"]},
    "NATUNA": {"host": "10.20.220.77", "base": "Natuna", "mode": "OCEANOGRAPHY", "lokasi": "Natuna",
               "situs": ["A3-Tanjung", "A3-Teluk"]},
    "ACEH": {"host": "10.20.220.89", "base": "Aceh", "mode": "OCEANOGRAPHY", "lokasi": "Aceh",
             "situs": ["A9-Bateh", "A9-Lamteun"]},
    "NTT": {"host": "10.20.220.85", "base": "EastNusa", "mode": "OCEANOGRAPHY", "lokasi": "Nusa Tenggara Timur",
            "situs": ["A7-Hauben", "A7-Teres"]},
    "MANADO": {"host": "10.20.220.91", "base": "Manado", "mode": "TSUNAMI", "lokasi": "Manado",
               "situs": ["A10-DLolak", "A10-Poigar"]},
    "SELAYAR": {"host": "10.20.220.75", "base": "Selayar", "mode": "OCEANOGRAPHY", "lokasi": "Selayar",
                "situs": ["A2-Merpati", "A2-OpuK"]},
}
FREKUENSI = {"TSUNAMI": ["L"], "OCEANOGRAPHY": ["L", "H"]}
LABEL_FREKUENSI = {"L": "Low", "H": "High"}
# Berkas per hari per frekuensi (DEFAULT_ / OCEANOGRAPHY_AVAILABILITY_EXPECTED).
HARAPAN_ARRAY = {"TSUNAMI": {"arus": 96, "gelombang": 72, "angin": 72},
                 "OCEANOGRAPHY": {"arus": 48, "gelombang": 48, "angin": 48}}
# AVAILABILITY_SITE_FOLDERS: radial gelombang/angin Yogyakarta dari wav_asc.
FOLDER_GELOMBANG_SITE = {"YOGYAKARTA": "wav_asc"}
PRODUK_GABUNGAN = {  # kunci: (folder gabungan, akhiran berkas, label)
    "arus": ("cur_asc_netcdf", "CurrentVectors", "Arus (grid gabungan)"),
    "gelombang": ("wav_asc_netcdf", "WaveField", "Gelombang (grid gabungan)"),
    "angin": ("win_asc_netcdf", "WindField", "Angin (grid gabungan)"),
}
PRODUK_TSUNAMI = {"prob": ("TSU.PROB", "Tsunami PROB"), "rsdl": ("TSU.RSDL", "Tsunami RSDL"),
                  "crad": ("TSU.crad", "Tsunami CRAD")}
TUNDA_ARRAY = {"normal": 55, "kritis": 90}      # DELAY_RULES hf_radar_config.pyw (menit)

# ---------------------------------------------------------------- konfigurasi Monopoles
# Sama dengan STATIONS di config_monitor.py / config_monthly.py.
STASIUN_MONO = {
    "BALI": {"profil": "FTP_EXISTING", "lokasi": "Selat Bali", "radial": ["BOOM", "WARU"],
             "arsip_radial": "/Volumes/OWC Aura Pro X2/Codar/SeaSonde/Archives/RadialSites"},
    "KALA": {"profil": "FTP_EXISTING", "lokasi": "Labuan Bajo", "radial": ["LAWA", "KARA"],
             "arsip_radial": "/Volumes/OWC Aura Pro X2/Codar/SeaSonde/Archives/RadialSites"},
    "BADA": {"profil": "FTP_MMS", "lokasi": "Selat Sunda", "radial": ["BATU", "DALI"],
             "arsip_radial": "/Codar/SeaSonde/Archives/RadialSites"},
    "SEGA": {"profil": "FTP_MMS", "lokasi": "Selat Lombok", "radial": ["TIGA", "SERA"],
             "arsip_radial": "/Codar/SeaSonde/Archives/RadialSites"},
}
DIR_RADIAL_MONO = "/Codar/SeaSonde/Data/RadialSites"
HARAPAN_MONO = 144
TUNDA_MONO = {"normal": 35, "kritis": 90}       # DELAY_RULES config_monitor.py (menit)
MIN_UKURAN = {"ruv": 30 * 1024, "tuv": 10 * 1024}  # FILE_RULES (ruv_min_kb, tuv_min_kb)
SLOT_TSUNAMI = 10

BATAS_DETIK = float(os.environ.get("RADAR_BATAS_DETIK") or 200)
BERKAS_CACHE = hfradar.DIR_CACHE / "radar-hasil.json"
SIMPAN_HARI = 3          # hasil per berkas di cache cukup beberapa hari; riwayat disimpan MOAMS
_kunci = threading.Lock()
_cache: dict | None = None


# ---------------------------------------------------------------- cache hasil
def _muat_cache() -> dict:
    global _cache
    if _cache is None:
        try:
            _cache = json.loads(BERKAS_CACHE.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            _cache = {}
    return _cache


def _simpan_cache():
    with _kunci:
        isi = _muat_cache()
        batas = (datetime.now(timezone.utc) - timedelta(days=SIMPAN_HARI)).strftime("%Y-%m-%d")
        for k in [k for k, v in isi.items() if v.get("tanggal", "") < batas]:
            del isi[k]
        try:
            BERKAS_CACHE.parent.mkdir(parents=True, exist_ok=True)
            sementara = BERKAS_CACHE.with_suffix(".tmp")
            sementara.write_text(json.dumps(isi), encoding="utf-8")
            sementara.replace(BERKAS_CACHE)
        except OSError:
            pass


def _ambil_cache(kunci: str) -> dict | None:
    with _kunci:
        return _muat_cache().get(kunci)


def _taruh_cache(kunci: str, tanggal: str, hasil: dict):
    with _kunci:
        _muat_cache()[kunci] = {**hasil, "tanggal": tanggal}


# ---------------------------------------------------------------- koneksi
def profil_observasi() -> dict | None:
    return hfradar._profil("OBSERVASI_SFTP_")


def mono_lewat_observasi() -> bool:
    return str(os.environ.get("HFRADAR_MONO_VIA_OBSERVASI") or "").lower() in ("1", "true", "ya", "yes")


def profil_array(area: str) -> dict | None:
    """Profil SFTP satu area Array: entri sendiri bila ada, selain itu host bawaan + akun Array lain."""
    sendiri = hfradar._profil(f"HFRADAR_ARRAY_{area}_")
    if sendiri:
        return sendiri
    for lain in AREA_ARRAY:
        p = hfradar._profil(f"HFRADAR_ARRAY_{lain}_")
        if p and p.get("username") and p.get("password"):
            return {**p, "host": AREA_ARRAY[area]["host"], "port": 22}
    return None


class Sesi:
    """Satu sesi SFTP, langsung atau lewat terowongan SSH server lain."""

    def __init__(self, profil: dict, lewat: "Sesi | None" = None):
        import paramiko
        galat = None
        for percobaan in range(3):  # server radar kadang menolak sambungan (banner reset)
            try:
                sock = None
                if lewat:
                    sock = lewat.client.get_transport().open_channel(
                        "direct-tcpip", (profil["host"], profil["port"]), ("127.0.0.1", 0), timeout=20)
                self.client = paramiko.SSHClient()
                self.client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
                self.client.connect(profil["host"], port=profil["port"], username=profil["username"],
                                    password=profil["password"], sock=sock, timeout=20, banner_timeout=30,
                                    auth_timeout=20, look_for_keys=False, allow_agent=False)
                self.sftp = self.client.open_sftp()
                self.sftp.get_channel().settimeout(90)
                return
            except Exception as e:  # noqa: BLE001
                galat = e
                time.sleep(3 + percobaan * 5)
        raise galat

    def daftar(self, path: str):
        try:
            return self.sftp.listdir_attr(path)
        except FileNotFoundError:
            return []

    def stat(self, path: str):
        try:
            a = self.sftp.stat(path)
            a.filename = path.rsplit("/", 1)[-1]
            return a
        except FileNotFoundError:
            return None

    def baca(self, path: str) -> bytes:
        with self.sftp.open(path, "rb") as f:
            f.prefetch()
            return f.read()

    def baca_awal(self, path: str, n: int) -> bytes:
        with self.sftp.open(path, "rb") as f:
            return f.read(n)

    def rekaman_fortran(self, path: str, indeks: int) -> tuple[bytes, int]:
        """Satu rekaman berkas biner FORTRAN (penanda panjang 4 byte di awal dan akhir) tanpa
        mengunduh seluruh berkas. Mengembalikan (isi rekaman, jumlah rekaman yang dilewati)."""
        with self.sftp.open(path, "rb") as f:
            pos = 0
            for i in range(indeks + 1):
                f.seek(pos)
                kepala = f.read(4)
                if len(kepala) < 4:
                    raise ValueError(f"rekaman ke-{indeks} tidak ada (berkas hanya {i} rekaman)")
                n = struct.unpack("<i", kepala)[0]
                if n <= 0 or n > 64 << 20:
                    raise ValueError("penanda rekaman tidak valid")
                if i == indeks:
                    isi = f.read(n)
                    if len(isi) < n:
                        raise ValueError("rekaman terpotong")
                    return isi, i
                pos += 8 + n
        raise ValueError("rekaman tidak ditemukan")

    def tutup(self):
        try:
            self.sftp.close()
        finally:
            self.client.close()


# ---------------------------------------------------------------- pembaca isi
def isi_wera(isi: bytes, produk: str) -> dict:
    ds = hfradar.baca_netcdf(isi)
    if produk == "arus":
        ok = hfradar._valid(ds["ewct"].isel(time=0).values) & hfradar._valid(ds["nsct"].isel(time=0).values)
    elif produk == "gelombang":
        hs = ds["Hs"].isel(time=0).values
        ok = hfradar._valid(hs) & (np.nan_to_num(hs) > 0)
    else:
        # WERA sering hanya mengisi arah angin (Udir); kecepatan (U10) seluruhnya nilai isian
        # bila belum dikalibrasi. Titik dihitung dari arah, kecepatan dilaporkan sebagai komponen.
        ws = ds["U10"].isel(time=0).values
        cepat = hfradar._valid(ws) & (np.nan_to_num(ws, nan=-1) >= 0)
        ok = hfradar._valid(ds["Udir"].isel(time=0).values) if "Udir" in ds else cepat
        return {"titik": int(ok.sum()), "total": int(ok.size),
                "komponen": {"arah angin": int(ok.sum()), "kecepatan angin": int(cepat.sum())}}
    return {"titik": int(ok.sum()), "total": int(ok.size)}


def isi_radial_wera(sesi: Sesi, path: str) -> dict:
    """crad / wrad / TSU.*: rekaman ke-4 adalah peta sel yang berisi pengukuran (nol = tanpa data).
    Diverifikasi 2026-11-24: jumlahnya sama persis dengan sel hcsp valid di crad_netcdf."""
    rek, _ = sesi.rekaman_fortran(path, 4)
    a = np.frombuffer(rek[: len(rek) // 4 * 4], dtype="<i4")
    return {"titik": int((a != 0).sum()), "total": int(a.size)}


def isi_crad_nc(isi: bytes) -> dict:
    ds = hfradar.baca_netcdf(isi)
    v = np.asarray(ds["hcsp"].values, dtype=float)
    return {"titik": int(np.isfinite(v).sum()), "total": int(v.size)}


def isi_wav_asc(isi: bytes) -> dict:
    """wav_asc per site: kepala, jumlah sel, lalu per sel 'ix iy nf', nf baris spektrum, dan baris Hs."""
    baris = isi.decode("latin-1").splitlines()
    k = next((j for j, b in enumerate(baris) if "NX" in b and "NY" in b), None)
    if k is None:
        return {"titik": 0, "total": None, "galat": "kepala wav_asc tidak dikenali"}
    k += 3
    while k < len(baris) and not baris[k].strip():
        k += 1
    if k >= len(baris):
        return {"titik": 0, "total": 0}
    jumlah = int(baris[k].split()[0])
    i, terisi = k + 1, 0
    while i < len(baris):
        p = baris[i].split()
        if len(p) == 3 and all(x.lstrip("-").isdigit() for x in p):
            nf = int(p[2])
            try:
                if float(baris[i + 1 + nf].split()[0]) > 0:
                    terisi += 1
            except (IndexError, ValueError):
                pass
            i += 2 + nf
        else:
            i += 1
    return {"titik": terisi, "total": jumlah}


def isi_eddies(isi: bytes) -> dict:
    import h5py
    with h5py.File(io.BytesIO(isi), "r") as h:
        if "OW" not in h:
            return {"titik": 0, "total": None, "galat": "variabel OW tidak ada"}
        d = h["OW"]
        a = np.asarray(d[()], dtype=float)
        isian = d.attrs.get("_FillValue")
        if isian is not None:
            a = np.where(a == float(np.ravel(isian)[0]), np.nan, a)
        a = np.where(np.abs(a) > 1e20, np.nan, a)
        return {"titik": int(np.isfinite(a).sum()), "total": int(a.size)}


def isi_nc_codar(isi: bytes) -> dict:
    nc = hfradar.baca_nc_codar(isi)
    ok = np.isfinite(nc["u"]) & np.isfinite(nc["v"])
    return {"titik": int(ok.sum()), "total": None}


def isi_tuv(isi: bytes) -> dict:
    tuv = hfradar.baca_tuv(isi.decode("latin-1"))
    return {"titik": int(len(tuv["data"])), "total": None}


_BARIS_TABEL = re.compile(r"^%TableRows:\s*(\d+)", re.M)


def isi_ruv(sesi: Sesi, path: str) -> dict:
    """Radial CODAR (LLUV): jumlah vektor = %TableRows tabel pertama, ada di kepala berkas."""
    awal = sesi.baca_awal(path, 64 * 1024).decode("latin-1", "replace")
    m = _BARIS_TABEL.search(awal)
    if not m:
        teks = sesi.baca(path).decode("latin-1", "replace")
        m = _BARIS_TABEL.search(teks)
        if not m:
            return {"titik": 0, "total": None, "galat": "%TableRows tidak ditemukan"}
    return {"titik": int(m.group(1)), "total": None}


_BLOK = re.compile(r"^(\S+).*\bSTART\b")
_ANGKA = re.compile(r"^\s*-?\d")


def isi_hrc(isi: bytes) -> dict:
    """HRC WaMoS: blok grid (SCUS arus, TPk periode gelombang, ...) di antara baris START dan END."""
    with tarfile.open(fileobj=io.BytesIO(isi), mode="r:gz") as tf:
        anggota = [m for m in tf.getmembers() if m.isfile()]
        if not anggota:
            return {"titik": 0, "total": None, "galat": "arsip tanpa isi"}
        teks = tf.extractfile(anggota[0]).read().decode("latin-1")
    blok: dict[str, list[float]] = {}
    nama = None
    for b in teks.splitlines():
        angka = bool(_ANGKA.match(b))
        if nama and not angka and "END" in b:
            nama = None
            continue
        m = None if angka else _BLOK.match(b)
        if m:
            nama = m.group(1)
            blok.setdefault(nama, [])
            continue
        if nama:
            try:
                blok[nama] += [float(x) for x in b.split()]
            except ValueError:
                pass
    arus = np.asarray(blok.get("SCUS", []))
    gel = np.asarray(blok.get("TPk", []))
    if not arus.size:
        return {"titik": 0, "total": None, "galat": "blok arus (SCUS) tidak ditemukan"}
    n_arus = int((arus >= 0).sum())
    n_gel = int((gel > 0).sum()) if gel.size else 0
    return {"titik": n_arus, "total": int(arus.size), "komponen": {"arus": n_arus, "gelombang": n_gel}}


def isi_hires(f) -> dict:
    """NetCDF4 HIRES: hanya u_current dan xhs yang dibaca. Dataset kontigu tanpa kompresi diambil
    langsung dengan readv (permintaan SFTP berantai), jauh lebih cepat daripada baca kecil-kecil h5py."""
    import h5py
    rencana, langsung = {}, {}
    with h5py.File(f, "r") as h:
        for nama in ("u_current", "xhs"):
            if nama not in h:
                continue
            d = h[nama]
            isian = d.attrs.get("_FillValue")
            isian = float(np.ravel(isian)[0]) if isian is not None else None
            off = d.id.get_offset()
            if off is not None and d.compression is None and d.chunks is None:
                rencana[nama] = (int(off), int(d.id.get_storage_size()), d.dtype, d.shape, isian)
            else:
                langsung[nama] = (np.asarray(d[...], dtype=float), isian)
    for nama, (off, ukuran, dtype, bentuk, isian) in rencana.items():
        potong = 1 << 20
        bagian = [(o, min(potong, off + ukuran - o)) for o in range(off, off + ukuran, potong)]
        isi = b"".join(f.readv(bagian))
        langsung[nama] = (np.frombuffer(isi, dtype=dtype).reshape(bentuk).astype(float), isian)

    def valid(nama):
        if nama not in langsung:
            return None
        a, isian = langsung[nama]
        if isian is not None:
            a = np.where(a == isian, np.nan, a)
        a = np.where(np.abs(a) > 1e5, np.nan, a)
        return int(np.isfinite(a).sum()), int(a.size)
    u, hs = valid("u_current"), valid("xhs")
    if u is None:
        return {"titik": 0, "total": None, "galat": "variabel u_current tidak ada"}
    return {"titik": u[0], "total": u[1], "komponen": {"arus": u[0], "gelombang": hs[0] if hs else 0}}


# ---------------------------------------------------------------- satu seri
class Pemeriksa:
    def __init__(self, tanggal: date, tenggat: float):
        self.tanggal = tanggal
        self.tgl_iso = tanggal.isoformat()
        self.tenggat = tenggat
        self.dibuka = 0
        self.antre = 0
        self._kunci = threading.Lock()

    def periksa(self, sesi: Sesi, path: str, attr, waktu: datetime, pembaca, tambahan: dict | None = None) -> dict:
        dasar = {"waktu": waktu.strftime("%H:%M:%S"), "nama": path.rsplit("/", 1)[-1], "ukuran": int(attr.st_size),
                 **(tambahan or {})}
        if attr.st_size == 0:
            return {**dasar, "dicek": True, "titik": 0, "galat": "berkas 0 byte"}
        kunci = f"{path}|{attr.st_size}|{int(attr.st_mtime or 0)}"
        lama = _ambil_cache(kunci)
        if lama:
            return {**dasar, **{k: v for k, v in lama.items() if k != "tanggal"}}
        if time.monotonic() > self.tenggat:
            with self._kunci:
                self.antre += 1
            return {**dasar, "dicek": False, "titik": None, "antre": True}
        try:
            hasil = {"dicek": True, **pembaca(sesi, path)}
        except Exception as e:  # noqa: BLE001 - berkas rusak dicatat, bukan menggagalkan seri
            hasil = {"dicek": True, "titik": 0, "galat": f"berkas tidak dapat dibaca ({type(e).__name__})"}
        with self._kunci:
            self.dibuka += 1
            KEMAJUAN["dibuka"] = self.dibuka
            if self.dibuka % 20 == 0:
                _tulis_kemajuan()
        _taruh_cache(kunci, self.tgl_iso, hasil)
        return {**dasar, **hasil}


def _seri(id_, jaringan, radar, lokasi, produk, harapan, slot, *, kelompok="", tunda=None, min_ukuran=None,
          sampel_slot=False):
    return {"id": id_, "jaringan": jaringan, "radar": radar, "lokasi": lokasi, "produk": produk, "kelompok": kelompok,
            "tingkat": "ISI", "harapan": harapan, "slotMenit": slot, "sampel": sampel_slot, "ok": True, "pesan": "",
            "tunda": tunda, "minUkuran": min_ukuran, "berkas": []}


def _gagal(daftar: list[dict], pesan: str):
    for s in daftar:
        s["ok"], s["pesan"] = False, pesan
    return daftar


_WERA = re.compile(r"^(\d{4})(\d{3})(\d{2})(\d{2})(\d{2})_")


def _waktu_wera(nama: str) -> datetime | None:
    m = _WERA.match(nama)
    if not m:
        return None
    return datetime(int(m[1]), 1, 1, int(m[3]), int(m[4]), int(m[5]), tzinfo=timezone.utc) + timedelta(days=int(m[2]) - 1)


# ---------------------------------------------------------------- daftar berkas (dipakai cek isi dan ketersediaan)
def daftar_array(area: str, sesi: Sesi, tanggal: date) -> list[dict]:
    """Semua target Array satu area dan hari: definisi seri + berkas yang ada + pembaca isinya."""
    k = AREA_ARRAY[area]
    mode = k["mode"]
    frek = FREKUENSI[mode]
    harap = HARAPAN_ARRAY[mode]
    tahun, doy = tanggal.year, f"{tanggal.timetuple().tm_yday:03d}"
    nas = hfradar.NAS_ARRAY.get(area, [])
    target = []

    def tambah(id_, kelompok, produk, harapan, folder, pola, pembaca, slot=None, tsunami=False):
        target.append({"id": id_, "kelompok": kelompok, "produk": produk, "harapan": harapan,
                       "slot": slot or max(1, 1440 // harapan), "folder": folder, "pola": pola,
                       "pembaca": pembaca, "tsunami": tsunami})

    for suf in frek:
        dua = len(frek) > 1
        ids = "" if suf == "L" else "-H"
        kel = f"{LABEL_FREKUENSI[suf]} frequency" if dua else ""
        base = f"{hfradar.ROOT_ARRAY}/{k['base']}{suf}"
        akar = [base, *(nas if suf == "L" else [])]
        for kode, (folder, akhiran, label) in PRODUK_GABUNGAN.items():
            tambah(f"ARRAY-{area}{ids}-{kode}", kel, label, harap[kode],
                   [f"{a}/combined/{folder}/{tahun}/{doy}" for a in akar], re.compile(rf"_{akhiran}\.nc$"),
                   lambda ss, pp, kd=kode: isi_wera(ss.baca(pp), kd))
        for situs in k["situs"]:
            d = f"{base}/{situs}{suf}"
            tambah(f"ARRAY-{area}{ids}-{situs}-crad", kel, f"Radial arus {situs}", harap["arus"],
                   [f"{d}/crad/{tahun}/{doy}"], re.compile(r"_[A-Za-z]+\.crad$"), isi_radial_wera)
            # Cadangan: beberapa site hanya menulis crad_netcdf.
            target[-1]["cadangan"] = ([f"{d}/crad_netcdf/{tahun}/{doy}"], re.compile(r"_RadialCurrents\.nc$"),
                                      lambda ss, pp: isi_crad_nc(ss.baca(pp)))
            wav = ([f"{d}/wav_asc/{tahun}/{doy}"], re.compile(r"\.wav_asc$"), lambda ss, pp: isi_wav_asc(ss.baca(pp)))
            if FOLDER_GELOMBANG_SITE.get(area) == "wav_asc":
                tambah(f"ARRAY-{area}{ids}-{situs}-wrad", kel, f"Radial gelombang & angin {situs} (wav_asc)",
                       harap["gelombang"], *wav)
            else:
                tambah(f"ARRAY-{area}{ids}-{situs}-wrad", kel, f"Radial gelombang & angin {situs}", harap["gelombang"],
                       [f"{d}/wrad/{tahun}/{doy}"], re.compile(r"_[A-Za-z]+\.wrad$"), isi_radial_wera)
                target[-1]["cadangan"] = wav
        if suf == "L":
            # Eddies hanya dihasilkan dari frekuensi rendah (folder H selalu kosong).
            tambah(f"ARRAY-{area}-eddies", kel, "Eddies (NetCDF)", harap["arus"],
                   [f"{base}/eddie_out_nc/netcdf/{tahun}/{doy}"], re.compile(r"_EddyDetected\.nc$"),
                   lambda ss, pp: isi_eddies(ss.baca(pp)))
        if mode == "TSUNAMI" and suf == "L":
            for situs in k["situs"]:
                for kode, (akhiran, label) in PRODUK_TSUNAMI.items():
                    tambah(f"ARRAY-{area}-{situs}-tsu-{kode}", "Tsunami", f"{label} {situs}", 1440 // SLOT_TSUNAMI,
                           [f"{base}/{situs}{suf}/tsunami/{tahun}{doy}"], re.compile(rf"_[A-Za-z]+\.{re.escape(akhiran)}$"),
                           isi_radial_wera, slot=SLOT_TSUNAMI, tsunami=True)
    # Folder yang sama (tsunami: satu folder untuk tiga jenis) cukup didaftar sekali.
    memo: dict[str, list] = {}

    def daftar_folder(path):
        if path not in memo:
            try:
                memo[path] = sesi.daftar(path)
            except OSError:
                memo[path] = []
        return memo[path]

    for t in target:
        t["berkas"], t["path"] = [], t["folder"][0]
        for folder, pola, pembaca in [(t["folder"], t["pola"], t["pembaca"]), t.get("cadangan") or (None, None, None)]:
            if not folder:
                continue
            for path in folder:
                isi = [(a, w) for a in daftar_folder(path) if pola.search(a.filename)
                       and (w := _waktu_wera(a.filename)) and w.date() == tanggal]
                if isi:
                    t["berkas"], t["path"], t["pembaca"] = sorted(isi, key=lambda x: x[0].filename), path, pembaca
                    break
            if t["berkas"]:
                break
    return target


def cek_array(area: str, p: Pemeriksa) -> list[dict]:
    k = AREA_ARRAY[area]
    radar = "HF Radar Array"
    profil = profil_array(area)
    if not profil:
        return _gagal(_kerangka_array(area), "Kredensial radar belum diisi")
    try:
        sesi = Sesi(profil)
    except Exception as e:  # noqa: BLE001
        log.warning("Radar Array %s tidak dapat dihubungi: %s", area, type(e).__name__)
        # Definisi seri tetap dikirim (tanpa daftar berkas) supaya baris tidak hilang dari halaman.
        return _gagal(_kerangka_array(area), "Server radar tidak dapat dihubungi")
    seri = []
    try:
        for t in daftar_array(area, sesi, p.tanggal):
            s = _seri(t["id"], "ARRAY", radar, k["lokasi"], t["produk"], t["harapan"], t["slot"],
                      kelompok=t["kelompok"], tunda=TUNDA_ARRAY, sampel_slot=t["tsunami"])
            if t["tsunami"]:
                # Satu berkas per slot 10 menit dibuka; jumlah berkas di slot dicatat.
                per_slot: dict[int, list] = {}
                for a, w in t["berkas"]:
                    per_slot.setdefault((w.hour * 60 + w.minute) // SLOT_TSUNAMI, []).append((a, w))
                for _, isi in sorted(per_slot.items()):
                    a, w = isi[0]
                    s["berkas"].append(p.periksa(sesi, f"{t['path']}/{a.filename}", a, w, t["pembaca"],
                                                 {"jumlah": len(isi)}))
            else:
                for a, w in t["berkas"]:
                    s["berkas"].append(p.periksa(sesi, f"{t['path']}/{a.filename}", a, w, t["pembaca"]))
            seri.append(s)
    except Exception as e:  # noqa: BLE001
        log.warning("Radar Array %s gagal: %s", area, type(e).__name__)
        ada = {s["id"] for s in seri}
        seri += _gagal([s for s in _kerangka_array(area) if s["id"] not in ada], "Pembacaan folder radar gagal")
    finally:
        sesi.tutup()
    return seri


class _SesiKosong:
    def daftar(self, path):
        return []


def _kerangka_array(area: str) -> list[dict]:
    """Definisi seri satu area tanpa berkas (server tidak terbaca)."""
    k = AREA_ARRAY[area]
    return [_seri(t["id"], "ARRAY", "HF Radar Array", k["lokasi"], t["produk"], t["harapan"], t["slot"],
                  kelompok=t["kelompok"], tunda=TUNDA_ARRAY, sampel_slot=t["tsunami"])
            for t in daftar_array(area, _SesiKosong(), datetime.now(timezone.utc).date())]


# ---------------------------------------------------------------- Monopoles
_slot_nc_kosong: dict[str, float] = {}   # path NetCDF yang belum ada -> waktu terakhir dicek


def _pola_mono(prefix: str, kode: str, tanggal: date, ekst: str) -> re.Pattern:
    return re.compile(rf"^{prefix}_{kode}_{tanggal.strftime('%Y_%m_%d')}_(\d{{2}})(\d{{2}})\.{ekst}$")


def _waktu_slot(tanggal: date, m: re.Match) -> datetime:
    return datetime(tanggal.year, tanggal.month, tanggal.day, int(m[1]), int(m[2]), tzinfo=timezone.utc)


def _bulan(tanggal: date) -> str:
    return f"{tanggal.year}_{tanggal.month:02d}_{hfradar.NAMA_BULAN[tanggal.month - 1]}"


def daftar_mono(stasiun: str, sesi: Sesi, tanggal: date, cek_nc: bool = True) -> list[dict]:
    """Target satu jaringan Monopoles: radial per site, total .tuv, total NetCDF."""
    k = STASIUN_MONO[stasiun]
    target = []
    # Radial: folder terbaru Site_<X>_meas / _Meas (+-7 hari), selain itu arsip bulanan.
    arsip = None
    for situs in k["radial"]:
        pola = _pola_mono("RDLm", situs, tanggal, "ruv")
        ada: dict[str, tuple] = {}
        for folder in (f"{DIR_RADIAL_MONO}/Site_{situs}_meas", f"{DIR_RADIAL_MONO}/Site_{situs}_Meas"):
            for a in sesi.daftar(folder):
                if pola.match(a.filename) and a.filename not in ada:
                    ada[a.filename] = (folder, a)
        if not ada:
            if arsip is None:
                arsip = [a.filename for a in sesi.daftar(k["arsip_radial"])]
            cocok = re.compile(rf"(^|_){situs}_(RDLm_)?{_bulan(tanggal)}$")
            for nama in arsip:
                if cocok.search(nama):
                    folder = f"{k['arsip_radial']}/{nama}"
                    for a in sesi.daftar(folder):
                        if pola.match(a.filename) and a.filename not in ada:
                            ada[a.filename] = (folder, a)
        target.append({"id": f"MONO-{stasiun}-{situs}", "produk": f"Radial {situs} (.ruv)", "min": MIN_UKURAN["ruv"],
                       "berkas": [(f, a, _waktu_slot(tanggal, pola.match(n))) for n, (f, a) in sorted(ada.items())],
                       "pembaca": isi_ruv})
    # Total .tuv: folder terbaru (+-2 hari) dan arsip bulanan.
    pola = _pola_mono("TOTL", stasiun, tanggal, "tuv")
    ada = {}
    for folder in (f"{hfradar.DIR_MONO}/Totals_{stasiun}", hfradar.ARSIP_MONO_TUV.format(site=stasiun, bulan=_bulan(tanggal))):
        for a in sesi.daftar(folder):
            if pola.match(a.filename) and a.filename not in ada:
                ada[a.filename] = (folder, a)
    target.append({"id": f"MONO-{stasiun}", "produk": f"Total arus {stasiun} (.tuv)", "min": MIN_UKURAN["tuv"],
                   "berkas": [(f, a, _waktu_slot(tanggal, pola.match(n))) for n, (f, a) in sorted(ada.items())],
                   "pembaca": lambda ss, pp: isi_tuv(ss.baca(pp))})
    # Total NetCDF: arsip bulanan bisa didaftar; folder terbaru terlalu besar, jadi tiap slot dicoba.
    pola = _pola_mono("TOTL", stasiun, tanggal, "nc")
    ada = {}
    folder_arsip = hfradar.ARSIP_MONO_NC.format(site=stasiun, bulan=_bulan(tanggal))
    for a in sesi.daftar(folder_arsip):
        if pola.match(a.filename):
            ada[a.filename] = (folder_arsip, a)
    if cek_nc:
        folder = hfradar.DIR_MONO_NC.format(site=stasiun)
        sekarang = datetime.now(timezone.utc)
        for jam in range(24):
            for mnt in range(0, 60, 10):
                waktu = datetime(tanggal.year, tanggal.month, tanggal.day, jam, mnt, tzinfo=timezone.utc)
                nama = f"TOTL_{stasiun}_{tanggal.strftime('%Y_%m_%d')}_{jam:02d}{mnt:02d}.nc"
                if nama in ada or waktu > sekarang:
                    continue
                path = f"{folder}/{nama}"
                # Slot yang sudah lewat 6 jam dan sudah dicek kosong setelahnya tidak dicoba lagi.
                cek_terakhir = _slot_nc_kosong.get(path)
                if cek_terakhir and cek_terakhir > waktu.timestamp() + 6 * 3600:
                    continue
                a = sesi.stat(path)
                if a:
                    ada[nama] = (folder, a)
                    _slot_nc_kosong.pop(path, None)
                else:
                    _slot_nc_kosong[path] = time.time()
    target.append({"id": f"MONO-{stasiun}-nc", "produk": f"Total arus {stasiun} (NetCDF)", "min": None,
                   "berkas": [(f, a, _waktu_slot(tanggal, pola.match(n))) for n, (f, a) in sorted(ada.items())],
                   "pembaca": lambda ss, pp: isi_nc_codar(ss.baca(pp))})
    return target


def _sesi_mono(profil_kode: str) -> tuple[Sesi, Sesi | None]:
    profil = hfradar._profil(f"HFRADAR_MONO_{profil_kode}_")
    if not profil:
        raise LookupError("Kredensial radar belum diisi")
    lewat = None
    if mono_lewat_observasi():
        po = profil_observasi()
        if not po:
            raise LookupError("Kredensial server observasi (jalur ke Monopoles) belum diisi")
        lewat = Sesi(po)
    try:
        return Sesi(profil, lewat), lewat
    except Exception:
        if lewat:
            lewat.tutup()
        raise


def _kerangka_mono(stasiun: str) -> list[dict]:
    k = STASIUN_MONO[stasiun]
    ids = [(f"MONO-{stasiun}-{s}", f"Radial {s} (.ruv)", MIN_UKURAN["ruv"]) for s in k["radial"]]
    ids += [(f"MONO-{stasiun}", f"Total arus {stasiun} (.tuv)", MIN_UKURAN["tuv"]),
            (f"MONO-{stasiun}-nc", f"Total arus {stasiun} (NetCDF)", None)]
    return [_seri(i, "MONO", "HF Radar Monopoles", k["lokasi"], prod, HARAPAN_MONO, 10, tunda=TUNDA_MONO, min_ukuran=mu)
            for i, prod, mu in ids]


def cek_mono(profil_kode: str, p: Pemeriksa) -> list[dict]:
    stasiun = [s for s, k in STASIUN_MONO.items() if k["profil"] == profil_kode]
    try:
        sesi, lewat = _sesi_mono(profil_kode)
    except LookupError as e:
        return _gagal([x for s in stasiun for x in _kerangka_mono(s)], str(e))
    except Exception as e:  # noqa: BLE001
        log.warning("Radar Monopoles %s tidak dapat dihubungi: %s", profil_kode, type(e).__name__)
        return _gagal([x for s in stasiun for x in _kerangka_mono(s)], "Server radar tidak dapat dihubungi")
    seri = []
    try:
        for st in stasiun:
            k = STASIUN_MONO[st]
            for t in daftar_mono(st, sesi, p.tanggal):
                s = _seri(t["id"], "MONO", "HF Radar Monopoles", k["lokasi"], t["produk"], HARAPAN_MONO, 10,
                          tunda=TUNDA_MONO, min_ukuran=t["min"])
                for folder, a, w in t["berkas"]:
                    s["berkas"].append(p.periksa(sesi, f"{folder}/{a.filename}", a, w, t["pembaca"]))
                seri.append(s)
    except Exception as e:  # noqa: BLE001
        log.warning("Radar Monopoles %s gagal: %s", profil_kode, type(e).__name__)
        ada = {s["id"] for s in seri}
        seri += _gagal([x for s in stasiun for x in _kerangka_mono(s) if x["id"] not in ada], "Pembacaan folder radar gagal")
    finally:
        sesi.tutup()
        if lewat:
            lewat.tutup()
    return seri


# ---------------------------------------------------------------- X-Band
def cek_xband(site: str, p: Pemeriksa) -> list[dict]:
    hrc = _seri(f"XBAND-{site}-hrc", "XBAND", "X-Band", NAMA_XBAND[site], "HRC WaMoS (arus & gelombang)", 144, 10)
    hires = _seri(f"XBAND-{site}-hires", "XBAND", "X-Band", NAMA_XBAND[site], "NetCDF HIRES (arus & gelombang)", 144, 10)
    seri = [hrc, hires]
    profil = profil_observasi()
    if not profil:
        return _gagal(seri, "Kredensial server data observasi belum diisi")
    try:
        sesi = Sesi(profil)
    except Exception as e:  # noqa: BLE001
        log.warning("Server observasi tidak dapat dihubungi: %s", type(e).__name__)
        return _gagal(seri, "Server data observasi tidak dapat dihubungi")
    try:
        y, mo, d = p.tanggal.year, f"{p.tanggal.month:02d}", f"{p.tanggal.day:02d}"
        pola = re.compile(r"^S(\d{14})[A-Za-z]*\.HRC\.tar\.gz$")
        for jam in range(24):
            path = f"{OBS_ROOT}/XBAND/{site}/{y}/{mo}/{d}/{jam:02d}/HRC"
            for a in sorted(sesi.daftar(path), key=lambda x: x.filename):
                m = pola.match(a.filename)
                if not m:
                    continue
                t = datetime.strptime(m[1], "%Y%m%d%H%M%S").replace(tzinfo=timezone.utc)
                if t.date() != p.tanggal:
                    continue
                hrc["berkas"].append(p.periksa(sesi, f"{path}/{a.filename}", a, t, lambda ss, pp: isi_hrc(ss.baca(pp))))

        def baca_hires(ss, pp):
            with ss.sftp.open(pp, "rb") as f:
                return isi_hires(f)
        path = f"{OBS_ROOT}/XBAND-HIRES-NC/{site}/realtime/{y}/{mo}/{d}"
        pola = re.compile(rf"^{site}_(\d{{12}})\.nc$")
        for a in sorted(sesi.daftar(path), key=lambda x: x.filename):
            m = pola.match(a.filename)
            if not m:
                continue
            t = datetime.strptime(m[1], "%Y%m%d%H%M").replace(tzinfo=timezone.utc)
            hires["berkas"].append(p.periksa(sesi, f"{path}/{a.filename}", a, t, baca_hires))
    except Exception as e:  # noqa: BLE001
        log.warning("X-Band %s gagal: %s", site, type(e).__name__)
        for s in seri:
            if not s["berkas"]:
                s["ok"], s["pesan"] = False, "Pembacaan folder X-Band gagal"
    finally:
        sesi.tutup()
    return seri


# ---------------------------------------------------------------- titik masuk
# Kemajuan pemeriksaan yang sedang berjalan, dibaca halaman MOAMS untuk bilah persentase.
# Disimpan ke berkas karena uvicorn berjalan dengan beberapa worker (proses terpisah).
KEMAJUAN: dict = {"berjalan": False}
BERKAS_KEMAJUAN = hfradar.DIR_CACHE / "radar-kemajuan.json"


def _tulis_kemajuan():
    try:
        BERKAS_KEMAJUAN.parent.mkdir(parents=True, exist_ok=True)
        sementara = BERKAS_KEMAJUAN.with_suffix(f".{os.getpid()}.tmp")
        sementara.write_text(json.dumps(KEMAJUAN), encoding="utf-8")
        sementara.replace(BERKAS_KEMAJUAN)
    except OSError:
        pass


def kemajuan() -> dict:
    try:
        k = json.loads(BERKAS_KEMAJUAN.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {"berjalan": False}
    # Pemeriksaan yang terputus (proses mati) tidak boleh terlihat berjalan selamanya.
    if k.get("berjalan") and time.time() - k.get("mulai", 0) > BATAS_DETIK + 120:
        k["berjalan"] = False
    if k.get("tugasTotal"):
        k["persen"] = round(k["tugasSelesai"] / k["tugasTotal"] * 100)
        k["detik"] = round(time.time() - k.get("mulai", time.time()), 1)
    return k


def periksa(tanggal_iso: str | None = None) -> dict:
    """Pemeriksaan satu hari UTC (bawaan: hari ini) untuk semua radar."""
    tanggal = date.fromisoformat(tanggal_iso) if tanggal_iso else datetime.now(timezone.utc).date()
    p = Pemeriksa(tanggal, time.monotonic() + BATAS_DETIK)
    tugas = [lambda a=a: cek_array(a, p) for a in AREA_ARRAY]
    tugas += [lambda: cek_mono("FTP_EXISTING", p), lambda: cek_mono("FTP_MMS", p),
              *[lambda st=st: cek_xband(st, p) for st in XBAND_SITE]]
    mulai = time.monotonic()
    KEMAJUAN.clear()
    KEMAJUAN.update({"berjalan": True, "tanggal": tanggal.isoformat(), "tugasTotal": len(tugas), "tugasSelesai": 0,
                     "dibuka": 0, "mulai": time.time()})
    _tulis_kemajuan()
    hasil_tugas: dict[int, list] = {}
    try:
        with ThreadPoolExecutor(len(tugas)) as ex:
            masa = {ex.submit(f): i for i, f in enumerate(tugas)}
            for m in as_completed(masa):
                hasil_tugas[masa[m]] = m.result()
                KEMAJUAN["tugasSelesai"] += 1
                _tulis_kemajuan()
    finally:
        KEMAJUAN["berjalan"] = False
        _tulis_kemajuan()
    seri = [s for i in sorted(hasil_tugas) for s in hasil_tugas[i]]
    _simpan_cache()
    return {
        "tanggal": tanggal.isoformat(),
        "dibuat": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "selesai": p.antre == 0,
        "statistik": {"dibuka": p.dibuka, "antre": p.antre, "detik": round(time.monotonic() - mulai, 1)},
        "seri": seri,
    }


_kunci_periksa = threading.Lock()


def periksa_berurutan(tanggal_iso: str | None = None) -> dict:
    """Satu pemeriksaan pada satu waktu, supaya berkas yang sama tidak diunduh dua kali."""
    with _kunci_periksa:
        return periksa(tanggal_iso)


def terkonfigurasi() -> bool:
    return hfradar.terkonfigurasi() or bool(profil_observasi())


# ---------------------------------------------------------------- ketersediaan (halaman Monitoring HF Radar)
def _ketersediaan_area(area: str, tanggal: date) -> list[dict]:
    """Jumlah berkas per site/produk (tanpa membuka isi), bentuk baris sama dengan hfradar.ketersediaan."""
    k = AREA_ARRAY[area]
    mode = k["mode"]
    profil = profil_array(area)
    galat, target = "", []
    sesi = None
    if not profil:
        galat = "Kredensial radar belum diisi"
    else:
        try:
            sesi = Sesi(profil)
            target = daftar_array(area, sesi, tanggal)
        except Exception as e:  # noqa: BLE001
            galat = "Server radar tidak dapat dihubungi"
            log.warning("Ketersediaan HF Radar %s: %s", area, type(e).__name__)
        finally:
            if sesi:
                sesi.tutup()
    if not target:
        target = daftar_array(area, _SesiKosong(), tanggal)
    jumlah = {t["id"]: (len(t["berkas"]) if not galat else None, t) for t in target}
    baris = []
    for suf in FREKUENSI[mode]:
        ids = "" if suf == "L" else "-H"
        grup = [(f"{s}{suf}", "SITE", {"Current": f"ARRAY-{area}{ids}-{s}-crad", "Wave": f"ARRAY-{area}{ids}-{s}-wrad",
                                         "Wind": f"ARRAY-{area}{ids}-{s}-wrad"}) for s in k["situs"]]
        grup.append((f"Combined {LABEL_FREKUENSI[suf]}", "COMBINED",
                     {"Current": f"ARRAY-{area}{ids}-arus", "Wave": f"ARRAY-{area}{ids}-gelombang",
                      "Wind": f"ARRAY-{area}{ids}-angin"}))
        for nama, jenis, peta in grup:
            entri = {"jaringan": "ARRAY", "area": area, "nama": f"HF Radar Array {k['lokasi']}", "site": nama,
                     "jenis": jenis, "mode": mode, "produk": {}, "pesan": galat}
            for produk, id_ in peta.items():
                n, t = jumlah.get(id_, (None, None))
                harapan = HARAPAN_ARRAY[mode]["arus" if produk == "Current" else "gelombang"]
                entri["produk"][produk] = {"jumlah": n, "harapan": harapan,
                                           "persen": round(min(n, harapan) / harapan * 100, 2) if n is not None else None}
            nilai = [x["persen"] for x in entri["produk"].values() if x["persen"] is not None]
            entri["persen"] = round(sum(nilai) / len(nilai), 2) if nilai else None
            entri["status"] = hfradar.status_ketersediaan(entri["persen"])
            baris.append(entri)
    return baris


def _ketersediaan_mono(profil_kode: str, tanggal: date) -> list[dict]:
    stasiun = [s for s, k in STASIUN_MONO.items() if k["profil"] == profil_kode]
    baris, galat, sesi, lewat = [], "", None, None
    try:
        sesi, lewat = _sesi_mono(profil_kode)
    except LookupError as e:
        galat = str(e)
    except Exception as e:  # noqa: BLE001
        galat = "Server radar tidak dapat dihubungi"
        log.warning("Ketersediaan HF Radar Monopoles %s: %s", profil_kode, type(e).__name__)
    try:
        for st in stasiun:
            k = STASIUN_MONO[st]
            target = daftar_mono(st, sesi, tanggal) if sesi else []
            if not target:
                target = [{"id": s["id"], "produk": s["produk"], "berkas": None} for s in _kerangka_mono(st)]
            for t in target:
                n = None if t["berkas"] is None or galat else len({w for _, _, w in t["berkas"]})
                persen = round(min(n, HARAPAN_MONO) / HARAPAN_MONO * 100, 2) if n is not None else None
                jenis = "RADIAL" if t["id"].count("-") == 2 and not t["id"].endswith("-nc") else "TOTAL"
                baris.append({"jaringan": "MONO", "area": st, "nama": f"HF Radar Monopoles {k['lokasi']}",
                              "site": t["produk"], "jenis": jenis, "mode": "",
                              "produk": {"Current": {"jumlah": n, "harapan": HARAPAN_MONO, "persen": persen}},
                              "persen": persen, "status": hfradar.status_ketersediaan(persen), "pesan": galat})
    finally:
        if sesi:
            sesi.tutup()
        if lewat:
            lewat.tutup()
    return baris


def ketersediaan(tanggal_iso: str | None = None) -> dict:
    """Ketersediaan data satu hari UTC (bawaan: kemarin) untuk semua site HF Radar, dari jumlah berkas."""
    tanggal = date.fromisoformat(tanggal_iso) if tanggal_iso else (datetime.now(timezone.utc).date() - timedelta(days=1))
    tugas = [lambda a=a: _ketersediaan_area(a, tanggal) for a in AREA_ARRAY]
    tugas += [lambda: _ketersediaan_mono("FTP_EXISTING", tanggal), lambda: _ketersediaan_mono("FTP_MMS", tanggal)]
    with ThreadPoolExecutor(len(tugas)) as ex:
        baris = [b for hasil in ex.map(lambda f: f(), tugas) for b in hasil]
    terbaca = [b for b in baris if b["persen"] is not None]
    return {
        "tanggal": tanggal.isoformat(),
        "dibuat": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "ambang": {"ok": hfradar.AMBANG_OK, "warning": hfradar.AMBANG_WARNING},
        "ringkasan": {
            "total": len(baris), "terbaca": len(terbaca),
            "ok": sum(b["status"] == "OK" for b in baris), "warning": sum(b["status"] == "WARNING" for b in baris),
            "notOk": sum(b["status"] == "NOT OK" for b in baris), "tidakTerbaca": sum(b["persen"] is None for b in baris),
            "rataRata": round(sum(b["persen"] for b in terbaca) / len(terbaca), 2) if terbaca else None,
        },
        "baris": baris,
    }
