"""Adapter HF Radar untuk Laporan Kecelakaan Kapal.

Dua jaringan, keduanya dibaca lewat SFTP:
- HF Radar Array (WERA): NetCDF3 gabungan per area di
  /home/wera/data/<Area>L/combined/{cur,wav,win}_asc_netcdf/<YYYY>/<DOY>/<YYYYDOYHHMMSS>_*.nc
  (arus ewct/nsct m/s, gelombang Hs/Wdir, angin U10/Udir). Folder itu hanya menyimpan
  sekitar 4 bulan terakhir; riwayat lengkap ada di NAS server yang sama, dua salinan,
  /mnt/NASJKTxx/<Area>L/combined/... dengan susunan <YYYY>/<DOY> yang sama.
- HF Radar Monopoles (CODAR SeaSonde): berkas total per 10 menit, dicari berurutan di
  1. /Codar/SeaSonde/Data/Totals/Totals_<SITE>/TOTL_<SITE>_<yyyy_mm_dd>_<HHMM>.tuv  (beberapa hari terakhir)
  2. /Codar/SeaSonde/Archives/Totals/Totals_<SITE>/<SITE>_TOTALS_<YYYY>_<MM>_<Mon>/*.tuv  (arsip bulanan)
  3. /Codar/SeaSonde/Data/NetCDF/Totals/Totals_<SITE>/TOTL_<SITE>_<...>.nc  (seluruh riwayat; Bali, Labuan Bajo)
  4. /Codar/SeaSonde/Archives/NetCDF/Totals/<SITE>_NetCDF_TOTALS_<YYYY>_<MM>_<Mon>/*.nc
  TUV: arus VELU/VELV cm/s, VFLG 0 = vektor baik. NetCDF4: u/v cm/s pada grid lat/lon
  2-D tanpa flag vektor (status QC UNKNOWN). Folder NetCDF tunggal berisi >100 ribu
  berkas, jadi tidak didaftar; nama berkas tiap jam dicoba langsung (stat).

Setiap jam di dalam jendela diambil satu berkas terdekat (maks. ±30 menit), lalu
dari berkas itu diambil titik grid valid terdekat dengan lokasi kejadian yang
masih di dalam radius. Hasilnya rekaman per jam per radar, sama bentuknya
dengan rekaman sumber lain.

Kredensial hanya dibaca dari environment (HFRADAR_ARRAY_<AREA>_* dan
HFRADAR_MONO_<PROFIL>_*), tidak pernah dicatat atau dikembalikan. Array: 8 area
(Aceh, NTT, Manado, Selayar memakai akun Array yang sama bila tidak punya entri
sendiri). Monopoles disambungkan lewat server data observasi (OBSERVASI_SFTP_*)
bila HFRADAR_MONO_VIA_OBSERVASI=true, karena 202.90.199.248/249 tertutup dari VM.
"""
from __future__ import annotations

import io
import json
import logging
import math
import os
import re
import stat
import threading
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path

import numpy as np

log = logging.getLogger("layanan-analisis.hfradar")

# ---------------------------------------------------------------- registry radar
# Array: satu "platform" per area (grid gabungan antarsite, frekuensi rendah).
ARRAY = {
    "SUNDA": {"nama": "HF Radar Array Selat Sunda", "base": "SundaStraitL", "host": "10.20.220.73"},
    "YOGYAKARTA": {"nama": "HF Radar Array Yogyakarta", "base": "YogyakartaL", "host": "10.20.220.81"},
    "PADANG": {"nama": "HF Radar Array Padang", "base": "PadangL", "host": "10.20.220.79"},
    "NATUNA": {"nama": "HF Radar Array Natuna", "base": "NatunaL", "host": "10.20.220.77"},
    # Empat area berikut mengikuti hf_radar_config.pyw (monitoring-hf-radar), ditambahkan 2026-11-24.
    "ACEH": {"nama": "HF Radar Array Aceh", "base": "AcehL", "host": "10.20.220.89"},
    "NTT": {"nama": "HF Radar Array Nusa Tenggara Timur", "base": "EastNusaL", "host": "10.20.220.85"},
    "MANADO": {"nama": "HF Radar Array Manado", "base": "ManadoL", "host": "10.20.220.91"},
    "SELAYAR": {"nama": "HF Radar Array Selayar", "base": "SelayarL", "host": "10.20.220.75"},
}
PRODUK_ARRAY = {
    "arus": ("cur_asc_netcdf", "CurrentVectors"),
    "gelombang": ("wav_asc_netcdf", "WaveField"),
    "angin": ("win_asc_netcdf", "WindField"),
}
# Monopoles: satu "platform" per total site.
MONO = {
    "BALI": {"nama": "HF Radar Monopoles Selat Bali", "profil": "FTP_EXISTING"},
    "KALA": {"nama": "HF Radar Monopoles Labuan Bajo", "profil": "FTP_EXISTING"},
    "BADA": {"nama": "HF Radar Monopoles Selat Sunda", "profil": "FTP_MMS"},
    "SEGA": {"nama": "HF Radar Monopoles Selat Lombok", "profil": "FTP_MMS"},
}
DIR_MONO = "/Codar/SeaSonde/Data/Totals"
ARSIP_MONO_TUV = "/Codar/SeaSonde/Archives/Totals/Totals_{site}/{site}_TOTALS_{bulan}"
DIR_MONO_NC = "/Codar/SeaSonde/Data/NetCDF/Totals/Totals_{site}"
ARSIP_MONO_NC = "/Codar/SeaSonde/Archives/NetCDF/Totals/{site}_NetCDF_TOTALS_{bulan}"
NAMA_BULAN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
GESER_PROBE_MENIT = (0, 10, -10, 20, -20, 30, -30)
ROOT_ARRAY = "/home/wera/data"
# Arsip NAS per area (dicek 2026-11-05): dipakai bila folder DOY di ROOT_ARRAY kosong.
# Selat Sunda sejak 2025-11-14, Padang sejak 2026-03-30, Yogyakarta sejak 2026-04-07, Natuna sejak 2026-06-17.
NAS_ARRAY = {
    "SUNDA": ["/mnt/NASJKT11/SundaStraitL", "/mnt/NASJKT12/SundaStraitL"],
    "YOGYAKARTA": ["/mnt/NASJKT31/YogyakartaL", "/mnt/NASJKT32/YogyakartaL"],
    "PADANG": ["/mnt/NASJKT23/PadangL", "/mnt/NASJKT24/PadangL"],
    "NATUNA": ["/mnt/NASJKT21/NatunaL", "/mnt/NASJKT22/NatunaL"],
}

BATAS_JENDELA = timedelta(hours=24)       # dibatasi ±24 jam dari kejadian
TOLERANSI_JAM = timedelta(minutes=30)     # berkas terdekat ke tiap jam
NILAI_ISIAN = 1e30                        # fill value WERA (9.97e36) tanpa _FillValue
MAKS_THREAD = 6
DIR_CACHE = Path(os.environ.get("HFRADAR_CACHE_DIR", "/tmp/hfradar-cache"))
BERKAS_CAKUPAN = DIR_CACHE / "cakupan.json"
_kunci_cakupan = threading.Lock()


# ---------------------------------------------------------------- kredensial
def _profil(prefix: str) -> dict | None:
    host = os.environ.get(prefix + "HOST")
    if not host:
        return None
    return {
        "host": host, "port": int(os.environ.get(prefix + "PORT") or 22),
        "username": os.environ.get(prefix + "USERNAME"), "password": os.environ.get(prefix + "PASSWORD"),
    }


def profil_radar(jaringan: str, kode: str) -> dict | None:
    if jaringan == "ARRAY":
        sendiri = _profil(f"HFRADAR_ARRAY_{kode}_")
        if sendiri:
            return sendiri
        # Area tanpa entri sendiri: host dari ARRAY dengan akun Array lain (semua server WERA memakai akun yang sama).
        for lain in ARRAY:
            p = _profil(f"HFRADAR_ARRAY_{lain}_")
            if p and p.get("username") and p.get("password"):
                return {**p, "host": ARRAY[kode]["host"], "port": 22}
        return None
    return _profil(f"HFRADAR_MONO_{MONO[kode]['profil']}_")


def mono_lewat_observasi() -> bool:
    """Server Monopoles tidak terbuka langsung dari VM; disambungkan lewat server data observasi (direct-tcpip)."""
    return str(os.environ.get("HFRADAR_MONO_VIA_OBSERVASI") or "").lower() in ("1", "true", "ya", "yes")


def profil_observasi() -> dict | None:
    return _profil("OBSERVASI_SFTP_")


def terkonfigurasi() -> bool:
    """True bila kredensial minimal satu radar tersedia (nilainya tidak pernah dikembalikan)."""
    return any(profil_radar("ARRAY", k) for k in ARRAY) or any(profil_radar("MONO", k) for k in MONO)


class Sftp:
    """Satu sesi SFTP; dipakai bersama oleh semua produk satu radar dalam satu permintaan."""

    def __init__(self, profil: dict, lewat: "Sftp | None" = None):
        import paramiko
        import time
        galat = None
        self.lewat = lewat
        for percobaan in range(3):  # server radar kadang menolak sambungan pertama (banner reset)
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
                self.sftp.get_channel().settimeout(60)
                return
            except Exception as e:  # noqa: BLE001
                galat = e
                time.sleep(2 + percobaan * 4)
        raise galat

    @classmethod
    def radar(cls, jaringan: str, profil: dict) -> "Sftp":
        """Sesi ke server radar; Monopoles lewat server observasi bila HFRADAR_MONO_VIA_OBSERVASI aktif."""
        if jaringan == "MONO" and mono_lewat_observasi():
            po = profil_observasi()
            if not po:
                raise LookupError("Kredensial server observasi (jalur ke Monopoles) belum diisi")
            lewat = cls(po)
            try:
                return cls(profil, lewat)
            except Exception:
                lewat.tutup()
                raise
        return cls(profil)

    def listdir(self, path: str) -> list[str]:
        try:
            return self.sftp.listdir(path)
        except FileNotFoundError:
            return []

    def listdir_attr(self, path: str):
        try:
            return self.sftp.listdir_attr(path)
        except FileNotFoundError:
            return []

    def ada(self, path: str) -> bool:
        try:
            self.sftp.stat(path)
            return True
        except FileNotFoundError:
            return False

    def baca(self, path: str) -> bytes:
        cache = DIR_CACHE / "berkas" / re.sub(r"[^A-Za-z0-9_.-]+", "_", path.strip("/"))
        if cache.exists():
            return cache.read_bytes()
        with self.sftp.open(path, "rb") as f:
            f.prefetch()
            isi = f.read()
        try:
            cache.parent.mkdir(parents=True, exist_ok=True)
            cache.write_bytes(isi)
            _rapikan_cache()
        except OSError:
            pass
        return isi

    def tutup(self):
        try:
            self.sftp.close()
        finally:
            self.client.close()
            if self.lewat:
                self.lewat.tutup()


def _rapikan_cache(batas_mb: int | None = None):
    # /tmp di container berupa tmpfs (memori), jadi cache dibatasi kecil.
    batas_mb = batas_mb or int(os.environ.get("HFRADAR_CACHE_MB") or 150)
    folder = DIR_CACHE / "berkas"
    berkas = sorted(folder.glob("*"), key=lambda p: p.stat().st_mtime)
    total = sum(p.stat().st_size for p in berkas)
    while berkas and total > batas_mb * 1024 * 1024:
        p = berkas.pop(0)
        total -= p.stat().st_size
        p.unlink(missing_ok=True)


# ---------------------------------------------------------------- geometri
def jarak_km(lat1, lon1, lat2, lon2):
    r = 6371.0088
    p1, p2 = np.radians(lat1), np.radians(lat2)
    h = np.sin((p2 - p1) / 2) ** 2 + np.cos(p1) * np.cos(p2) * np.sin(np.radians(lon2 - lon1) / 2) ** 2
    return 2 * r * np.arcsin(np.sqrt(h))


def jarak_ke_kotak(lat: float, lon: float, kotak: list[float]) -> float:
    """Jarak (km) dari titik ke kotak cakupan [lat_min, lat_max, lon_min, lon_max]; 0 bila di dalam."""
    la = min(max(lat, kotak[0]), kotak[1])
    lo = min(max(lon, kotak[2]), kotak[3])
    return float(jarak_km(lat, lon, la, lo))


def arah_menuju(u: float, v: float) -> float:
    """Arah arus MENUJU (konvensi oseanografi), derajat dari utara searah jarum jam."""
    return (math.degrees(math.atan2(u, v)) + 360) % 360


# ---------------------------------------------------------------- pembaca berkas
def baca_netcdf(isi: bytes):
    import xarray as xr
    return xr.open_dataset(io.BytesIO(isi), engine="scipy", mask_and_scale=True, decode_times=True)


def _valid(a):
    a = np.asarray(a, dtype="float64")
    return np.isfinite(a) & (np.abs(a) < NILAI_ISIAN)


def titik_wera(ds, produk: str, lat0: float, lon0: float, radius: float) -> dict | None:
    """Titik grid valid terdekat untuk satu berkas WERA."""
    lat2d, lon2d = np.meshgrid(ds["latitude"].values, ds["longitude"].values, indexing="ij")
    jarak = jarak_km(lat0, lon0, lat2d, lon2d)
    if produk == "arus":
        u = ds["ewct"].isel(time=0).values
        v = ds["nsct"].isel(time=0).values
        ok = _valid(u) & _valid(v)
    elif produk == "gelombang":
        hs = ds["Hs"].isel(time=0).values
        ok = _valid(hs) & (hs > 0)
    else:
        ws = ds["U10"].isel(time=0).values
        ok = _valid(ws) & (ws >= 0)
    ok &= jarak <= radius
    if not ok.any():
        return None
    i, j = np.unravel_index(np.argmin(np.where(ok, jarak, np.inf)), jarak.shape)
    waktu = np.datetime_as_string(ds["time"].values[0], unit="s") + "Z"
    dasar = {"waktuUtc": waktu, "latitude": float(lat2d[i, j]), "longitude": float(lon2d[i, j]), "jarakKm": float(jarak[i, j]),
             "titikValid": int(ok.sum())}
    if produk == "arus":
        uu, vv = float(u[i, j]), float(v[i, j])
        return {**dasar, "nilai": {"current_speed": round(math.hypot(uu, vv), 3), "current_direction": round(arah_menuju(uu, vv), 1)},
                "qc": {"current_speed": "UNKNOWN", "current_direction": "UNKNOWN"},
                "flagSumber": {"kl_qual": _angka_atau_none(ds["kl_qual"].isel(time=0).values[i, j]) if "kl_qual" in ds else None}}
    if produk == "gelombang":
        return {**dasar, "nilai": {"wave_height": round(float(hs[i, j]), 2)}, "qc": {"wave_height": "UNKNOWN"},
                "flagSumber": {"qual": _angka_atau_none(ds["qual"].isel(time=0).values[i, j]) if "qual" in ds else None,
                               "Wdir": _angka_atau_none(ds["Wdir"].isel(time=0).values[i, j]) if "Wdir" in ds else None}}
    return {**dasar, "nilai": {"wind_speed": round(float(ws[i, j]), 2)}, "qc": {"wind_speed": "UNKNOWN"},
            "flagSumber": {"qual": _angka_atau_none(ds["qual"].isel(time=0).values[i, j]) if "qual" in ds else None,
                           # Konvensi arah angin WERA belum dikonfirmasi, sehingga hanya disimpan sebagai flag.
                           "UdirMentah": _angka_atau_none(ds["Udir"].isel(time=0).values[i, j]) if "Udir" in ds else None}}


def _angka_atau_none(v):
    v = float(v)
    return None if not math.isfinite(v) or abs(v) >= NILAI_ISIAN else round(v, 3)


def baca_tuv(teks: str) -> dict:
    """Berkas total CODAR LLUV: waktu, kolom tabel pertama (LLUV TOT), dan baris datanya."""
    waktu = None
    kolom: list[str] = []
    baris: list[list[float]] = []
    dalam_tabel = False
    for b in teks.splitlines():
        if b.startswith("%TimeStamp:"):
            p = b.split(":", 1)[1].split()
            waktu = datetime(int(p[0]), int(p[1]), int(p[2]), int(p[3]), int(p[4]), int(p[5]), tzinfo=timezone.utc)
        elif b.startswith("%TableColumnTypes:") and not kolom:
            kolom = b.split(":", 1)[1].split()
        elif b.startswith("%TableStart:") and not baris:
            dalam_tabel = True
        elif b.startswith("%TableEnd:"):
            dalam_tabel = False if baris else dalam_tabel
        elif dalam_tabel and b.strip() and not b.startswith("%"):
            try:
                baris.append([float(x) for x in b.split()[:len(kolom)]])
            except ValueError:
                continue
    return {"waktu": waktu, "kolom": kolom, "data": np.array(baris) if baris else np.empty((0, len(kolom)))}


def titik_tuv(tuv: dict, lat0: float, lon0: float, radius: float) -> dict | None:
    k = {nama: i for i, nama in enumerate(tuv["kolom"])}
    d = tuv["data"]
    if not len(d) or not {"LOND", "LATD", "VELU", "VELV"} <= set(k):
        return None
    lon, lat = d[:, k["LOND"]], d[:, k["LATD"]]
    jarak = jarak_km(lat0, lon0, lat, lon)
    vflg = d[:, k["VFLG"]] if "VFLG" in k else np.zeros(len(d))
    ok = (jarak <= radius) & np.isfinite(d[:, k["VELU"]]) & np.isfinite(d[:, k["VELV"]])
    if not ok.any():
        return None
    i = int(np.argmin(np.where(ok, jarak, np.inf)))
    u, v = d[i, k["VELU"]] / 100, d[i, k["VELV"]] / 100   # cm/s -> m/s
    status = "PASS" if vflg[i] == 0 else "FAIL"
    return {
        "waktuUtc": tuv["waktu"].strftime("%Y-%m-%dT%H:%M:%SZ"), "latitude": float(lat[i]), "longitude": float(lon[i]),
        "jarakKm": float(jarak[i]), "titikValid": int(ok.sum()),
        "nilai": {"current_speed": round(math.hypot(u, v), 3), "current_direction": round(arah_menuju(u, v), 1)},
        "qc": {"current_speed": status, "current_direction": status},
        "flagSumber": {"VFLG": int(vflg[i])},
    }


def baca_nc_codar(isi: bytes) -> dict:
    """Total CODAR NetCDF4: lat/lon 2-D, u/v (cm/s) -> m/s; nilai isian (-999.9) menjadi NaN."""
    import h5py
    with h5py.File(io.BytesIO(isi), "r") as f:
        def ambil(nama):
            d = f[nama]
            a = np.asarray(d[...], dtype=float)
            isian = d.attrs.get("_FillValue")
            if isian is not None:
                a[a == float(np.ravel(isian)[0])] = np.nan
            a[np.abs(a) > 1e5] = np.nan
            return a
        u, v = ambil("u"), ambil("v")
        return {"lat": ambil("lat"), "lon": ambil("lon"), "u": u.reshape(u.shape[-2:]) / 100, "v": v.reshape(v.shape[-2:]) / 100}


def titik_nc_codar(nc: dict, waktu: datetime, lat0: float, lon0: float, radius: float) -> dict | None:
    lat, lon, u, v = nc["lat"].ravel(), nc["lon"].ravel(), nc["u"].ravel(), nc["v"].ravel()
    jarak = jarak_km(lat0, lon0, lat, lon)
    ok = (jarak <= radius) & np.isfinite(u) & np.isfinite(v) & np.isfinite(lat) & np.isfinite(lon)
    if not ok.any():
        return None
    i = int(np.argmin(np.where(ok, jarak, np.inf)))
    return {
        "waktuUtc": waktu.strftime("%Y-%m-%dT%H:%M:%SZ"), "latitude": float(lat[i]), "longitude": float(lon[i]),
        "jarakKm": float(jarak[i]), "titikValid": int(ok.sum()),
        "nilai": {"current_speed": round(math.hypot(u[i], v[i]), 3), "current_direction": round(arah_menuju(u[i], v[i]), 1)},
        # NetCDF total tidak membawa VFLG; vektor yang ada sudah lolos penggabungan CODAR.
        "qc": {"current_speed": "UNKNOWN", "current_direction": "UNKNOWN"},
        "flagSumber": {"format": "netcdf"},
    }


# ---------------------------------------------------------------- daftar berkas
def pilih_per_jam(berkas: list[tuple[datetime, str]], mulai: datetime, akhir: datetime) -> list[tuple[datetime, str]]:
    """Satu berkas terdekat untuk tiap jam bulat di jendela (toleransi ±30 menit)."""
    if not berkas:
        return []
    keluar = []
    jam_ini = mulai.replace(minute=0, second=0, microsecond=0)
    if jam_ini < mulai:
        jam_ini += timedelta(hours=1)
    while jam_ini <= akhir:
        t, p = min(berkas, key=lambda x: abs(x[0] - jam_ini))
        if abs(t - jam_ini) <= TOLERANSI_JAM and (not keluar or keluar[-1][1] != p):
            keluar.append((t, p))
        jam_ini += timedelta(hours=1)
    return keluar


def berkas_wera(s: Sftp, area: str, produk: str, mulai: datetime, akhir: datetime) -> list[tuple[datetime, str]]:
    """Berkas satu produk di jendela, per hari dari folder <YYYY>/<DOY>: folder data dulu, lalu arsip NAS."""
    folder, akhiran = PRODUK_ARRAY[produk]
    akar = [f"{ROOT_ARRAY}/{ARRAY[area]['base']}", *NAS_ARRAY.get(area, [])]
    hasil = []
    hari = (mulai - timedelta(hours=1)).date()
    while hari <= (akhir + timedelta(hours=1)).date():
        doy = hari.timetuple().tm_yday
        for a in akar:
            path = f"{a}/combined/{folder}/{hari.year}/{doy:03d}"
            try:
                daftar = s.listdir(path)
            except OSError:  # NAS tidak terpasang atau tidak dapat dibaca: coba salinan berikutnya
                continue
            cocok = []
            for nama in daftar:
                m = re.match(rf"^(\d{{4}})(\d{{3}})(\d{{2}})(\d{{2}})(\d{{2}})_{akhiran}\.nc$", nama)
                if m:
                    t = datetime(int(m[1]), 1, 1, int(m[3]), int(m[4]), int(m[5]), tzinfo=timezone.utc) + timedelta(days=int(m[2]) - 1)
                    if mulai - TOLERANSI_JAM <= t <= akhir + TOLERANSI_JAM:
                        cocok.append((t, f"{path}/{nama}"))
            if daftar:
                # Folder hari itu berisi: dipakai walau tidak ada yang masuk jendela, NAS tidak perlu dibuka.
                hasil += cocok
                break
        hari += timedelta(days=1)
    return sorted(hasil)


def _bulan_codar(t: datetime) -> str:
    return f"{t.year}_{t.month:02d}_{NAMA_BULAN[t.month - 1]}"


def _jam_jendela(mulai: datetime, akhir: datetime) -> list[datetime]:
    jam = mulai.replace(minute=0, second=0, microsecond=0)
    if jam < mulai:
        jam += timedelta(hours=1)
    keluar = []
    while jam <= akhir:
        keluar.append(jam)
        jam += timedelta(hours=1)
    return keluar


def _tuv_di(s: Sftp, path: str, site: str, mulai: datetime, akhir: datetime) -> list[tuple[datetime, str]]:
    hasil = []
    for nama in s.listdir(path):
        m = re.match(rf"^TOTL_{site}_(\d{{4}})_(\d{{2}})_(\d{{2}})_(\d{{2}})(\d{{2}})\.tuv$", nama)
        if m:
            t = datetime(int(m[1]), int(m[2]), int(m[3]), int(m[4]), int(m[5]), tzinfo=timezone.utc)
            if mulai - TOLERANSI_JAM <= t <= akhir + TOLERANSI_JAM:
                hasil.append((t, f"{path}/{nama}"))
    return hasil


def berkas_codar(s: Sftp, site: str, mulai: datetime, akhir: datetime) -> list[tuple[datetime, str]]:
    """Berkas total CODAR di sekitar jendela: TUV terbaru dan arsip bulanan, lalu NetCDF untuk jam yang belum terisi."""
    awal, ujung = mulai - TOLERANSI_JAM, akhir + TOLERANSI_JAM
    bulan = sorted({_bulan_codar(awal), _bulan_codar(ujung), *(_bulan_codar(j) for j in _jam_jendela(mulai, akhir))})
    hasil = _tuv_di(s, f"{DIR_MONO}/Totals_{site}", site, mulai, akhir)
    for b in bulan:
        hasil += _tuv_di(s, ARSIP_MONO_TUV.format(site=site, bulan=b), site, mulai, akhir)

    # Jam yang belum punya TUV dalam ±30 menit dicari di NetCDF dengan menebak nama berkasnya.
    kosong = [j for j in _jam_jendela(mulai, akhir) if not any(abs(t - j) <= TOLERANSI_JAM for t, _ in hasil)]
    if kosong:
        folder_nc = [DIR_MONO_NC.format(site=site)] + [ARSIP_MONO_NC.format(site=site, bulan=b) for b in bulan]
        folder_nc = [f for f in folder_nc if s.ada(f)]
        for jam in kosong:
            for geser in GESER_PROBE_MENIT:
                t = jam + timedelta(minutes=geser)
                nama = f"TOTL_{site}_{t:%Y_%m_%d_%H%M}.nc"
                path = next((f"{f}/{nama}" for f in folder_nc if s.ada(f"{f}/{nama}")), None)
                if path:
                    hasil.append((t, path))
                    break
    # Satu waktu bisa ada di folder terbaru dan arsip; cukup satu.
    unik: dict[datetime, str] = {}
    for t, path in sorted(hasil, key=lambda x: (x[0], x[1].endswith(".nc"))):
        unik.setdefault(t, path)
    return sorted(unik.items())


# ---------------------------------------------------------------- cakupan radar
def _muat_cakupan() -> dict:
    try:
        return json.loads(BERKAS_CAKUPAN.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def _simpan_cakupan(isi: dict):
    try:
        BERKAS_CAKUPAN.parent.mkdir(parents=True, exist_ok=True)
        BERKAS_CAKUPAN.write_text(json.dumps(isi), encoding="utf-8")
    except OSError:
        pass


def _berkas_terbaru_wera(s: Sftp, base: str) -> str | None:
    folder = f"{ROOT_ARRAY}/{base}/combined/cur_asc_netcdf"
    for _ in range(2):
        tahun = sorted((a.filename for a in s.listdir_attr(folder) if stat.S_ISDIR(a.st_mode) and a.filename.isdigit()), reverse=True)
        for th in tahun:
            hari = sorted((a.filename for a in s.listdir_attr(f"{folder}/{th}") if stat.S_ISDIR(a.st_mode)), reverse=True)
            for h in hari[:5]:
                nc = sorted(n for n in s.listdir(f"{folder}/{th}/{h}") if n.endswith(".nc"))
                if nc:
                    return f"{folder}/{th}/{h}/{nc[-1]}"
    return None


def cakupan(jaringan: str, kode: str, s: Sftp) -> list[float] | None:
    """Kotak cakupan grid radar [lat_min, lat_max, lon_min, lon_max]; dipelajari dari satu berkas lalu disimpan."""
    kunci = f"{jaringan}:{kode}"
    with _kunci_cakupan:
        tersimpan = _muat_cakupan()
    if kunci in tersimpan:
        return tersimpan[kunci]
    if jaringan == "ARRAY":
        path = _berkas_terbaru_wera(s, ARRAY[kode]["base"])
        if not path:
            return None
        ds = baca_netcdf(s.baca(path))
        kotak = [float(ds["latitude"].min()), float(ds["latitude"].max()), float(ds["longitude"].min()), float(ds["longitude"].max())]
    else:
        nama = sorted(n for n in s.listdir(f"{DIR_MONO}/Totals_{kode}") if n.endswith(".tuv"))
        if not nama:
            return None
        tuv = baca_tuv(s.baca(f"{DIR_MONO}/Totals_{kode}/{nama[-1]}").decode("latin-1"))
        k = {n: i for i, n in enumerate(tuv["kolom"])}
        d = tuv["data"]
        if not len(d):
            return None
        kotak = [float(d[:, k["LATD"]].min()), float(d[:, k["LATD"]].max()), float(d[:, k["LOND"]].min()), float(d[:, k["LOND"]].max())]
    with _kunci_cakupan:
        tersimpan = _muat_cakupan()
        tersimpan[kunci] = kotak
        _simpan_cakupan(tersimpan)
    return kotak


# ---------------------------------------------------------------- pengambilan
def _rekaman(platform_id: str, nama: str, jenis_produk: str, t: dict) -> dict:
    return {"platformId": platform_id, "platformNama": nama, "waktuUtc": t["waktuUtc"],
            "latitude": t["latitude"], "longitude": t["longitude"], "nilai": t["nilai"], "qc": t["qc"],
            "flagSumber": {**t["flagSumber"], "produk": jenis_produk, "titikValidDalamRadius": t["titikValid"],
                           "jenisBukti": "GRID_PRODUCT"}}


def _ambil_satu(jaringan: str, kode: str, q: dict) -> dict:
    info = ARRAY[kode] if jaringan == "ARRAY" else MONO[kode]
    pid = f"HFR-{jaringan}-{kode}"
    dasar = {"dataset": pid, "nama": info["nama"], "jaringan": jaringan}
    profil = profil_radar(jaringan, kode)
    if not profil:
        return {**dasar, "status": "SKIPPED", "pesan": "Kredensial radar belum diisi", "rekaman": []}
    # Cakupan yang sudah diketahui dicek sebelum menyambung, supaya radar jauh tidak dihubungi.
    kotak = _muat_cakupan().get(f"{jaringan}:{kode}")
    if kotak and jarak_ke_kotak(q["lat"], q["lon"], kotak) > q["radiusKm"]:
        return {**dasar, "status": "OUT_OF_COVERAGE", "pesan": "Lokasi kejadian di luar cakupan radar", "rekaman": []}
    try:
        s = Sftp.radar(jaringan, profil)
    except Exception as e:  # noqa: BLE001
        log.warning("HF Radar %s tidak dapat dihubungi: %s", pid, type(e).__name__)
        return {**dasar, "status": "UNAVAILABLE", "pesan": "Server radar tidak dapat dihubungi dari layanan analisis", "rekaman": []}
    try:
        kotak = kotak or cakupan(jaringan, kode, s)
        if kotak is None:
            return {**dasar, "status": "NO_DATA", "pesan": "Tidak ada berkas radar terbaru", "rekaman": []}
        if jarak_ke_kotak(q["lat"], q["lon"], kotak) > q["radiusKm"]:
            return {**dasar, "status": "OUT_OF_COVERAGE", "pesan": "Lokasi kejadian di luar cakupan radar", "rekaman": []}
        rekaman = []
        if jaringan == "ARRAY":
            for produk in PRODUK_ARRAY:
                for _, path in pilih_per_jam(berkas_wera(s, kode, produk, q["mulai"], q["akhir"]), q["mulai"], q["akhir"]):
                    try:
                        t = titik_wera(baca_netcdf(s.baca(path)), produk, q["lat"], q["lon"], q["radiusKm"])
                    except Exception as e:  # noqa: BLE001 - satu berkas rusak tidak menggagalkan yang lain
                        log.warning("Berkas %s gagal dibaca: %s", path.rsplit("/", 1)[-1], type(e).__name__)
                        continue
                    if t:
                        rekaman.append(_rekaman(pid, info["nama"], produk, t))
        else:
            for waktu, path in pilih_per_jam(berkas_codar(s, kode, q["mulai"], q["akhir"]), q["mulai"], q["akhir"]):
                try:
                    if path.endswith(".nc"):
                        t = titik_nc_codar(baca_nc_codar(s.baca(path)), waktu, q["lat"], q["lon"], q["radiusKm"])
                    else:
                        t = titik_tuv(baca_tuv(s.baca(path).decode("latin-1")), q["lat"], q["lon"], q["radiusKm"])
                except Exception as e:  # noqa: BLE001
                    log.warning("Berkas %s gagal dibaca: %s", path.rsplit("/", 1)[-1], type(e).__name__)
                    continue
                if t:
                    rekaman.append(_rekaman(pid, info["nama"], "arus", t))
        return {**dasar, "status": "SUCCESS" if rekaman else "NO_DATA",
                "pesan": "" if rekaman else "Tidak ada data radar di dalam radius dan jendela waktu", "rekaman": rekaman}
    except Exception as e:  # noqa: BLE001
        log.warning("HF Radar %s gagal: %s", pid, type(e).__name__)
        return {**dasar, "status": "ERROR", "pesan": "Pengambilan data radar gagal", "rekaman": []}
    finally:
        s.tutup()


# ---------------------------------------------------------------- ketersediaan harian
# Port dari hf_radar_array.pyw (calculate_availability) dan hf_radar_monopoles.pyw
# (check_status): jumlah berkas satu hari UTC per site dan produk.
LOKASI_ARRAY = {
    # area: (mode, [(kode lokasi, folder live)])
    "SUNDA": ("TSUNAMI", [("CARITA", "A1-Carita"), ("TANJUNG", "A1-Tanjung")]),
    "YOGYAKARTA": ("TSUNAMI", [("PANDAN", "A5-Pandan"), ("GLAGAH", "A5-Glagah")]),
    "PADANG": ("TSUNAMI", [("ANAS", "A4-Anas"), ("AL_HAKIM", "A4-AlHakim")]),
    "NATUNA": ("OCEANOGRAPHY", [("A3_TANJUNG", "A3-Tanjung"), ("A3_TELUK", "A3-Teluk")]),
}
FREKUENSI_MODE = {"TSUNAMI": ["L"], "OCEANOGRAPHY": ["L", "H"]}
FOLDER_SITE = {"DEFAULT": {"Current": "crad", "Wave": "wrad", "Wind": "wrad"},
               "YOGYAKARTA": {"Current": "crad", "Wave": "wav_asc", "Wind": "wav_asc"}}
FOLDER_GABUNGAN = {"Current": "cur_asc", "Wave": "wav_asc", "Wind": "win_asc"}
BASE_AREA = {"SUNDA": "SundaStrait", "YOGYAKARTA": "Yogyakarta", "PADANG": "Padang", "NATUNA": "Natuna"}
HARAPAN_MONO = 144                     # 24 jam x 6 slot 10-menitan
# Ambang status ketersediaan (persen) untuk halaman monitoring MOAMS.
AMBANG_OK = 80.0
AMBANG_WARNING = 50.0


def status_ketersediaan(persen: float | None) -> str:
    if persen is None:
        return "TIDAK TERBACA"
    return "OK" if persen >= AMBANG_OK else "WARNING" if persen >= AMBANG_WARNING else "NOT OK"


def _ketersediaan_array(area: str, tanggal) -> list[dict]:
    mode, lokasi = LOKASI_ARRAY[area]
    profil = profil_radar("ARRAY", area)
    baris = []
    tahun, doy = tanggal.year, f"{tanggal.timetuple().tm_yday:03d}"
    target = []
    for suf in FREKUENSI_MODE[mode]:
        base = f"{ROOT_ARRAY}/{BASE_AREA[area]}{suf}"
        folder = FOLDER_SITE.get(area, FOLDER_SITE["DEFAULT"])
        for kode, live in lokasi:
            target.append((f"{live}{suf}", "SITE", {p: f"{base}/{live}{suf}/{folder[p]}/{tahun}/{doy}" for p in folder}))
        target.append((f"Combined {'Low' if suf == 'L' else 'High'}", "COMBINED",
                       {p: f"{base}/combined/{FOLDER_GABUNGAN[p]}/{tahun}/{doy}" for p in FOLDER_GABUNGAN}))
    s = None
    galat = ""
    if profil:
        try:
            s = Sftp(profil)
        except Exception as e:  # noqa: BLE001
            galat = "Server radar tidak dapat dihubungi"
            log.warning("Ketersediaan HF Radar %s: %s", area, type(e).__name__)
    else:
        galat = "Kredensial radar belum diisi"
    try:
        for nama, jenis, folder in target:
            entri = {"jaringan": "ARRAY", "area": area, "nama": ARRAY[area]["nama"], "site": nama, "jenis": jenis,
                     "mode": mode, "produk": {}, "pesan": galat}
            for produk, path in folder.items():
                # Harapan per hari mengikuti skrip asal: Natuna 48 (2 data/jam per frekuensi),
                # selain itu arus 96 dan gelombang/angin 72.
                harapan = 48 if area == "NATUNA" else (96 if produk == "Current" else 72)
                jumlah = None
                if s:
                    try:
                        jumlah = len([n for n in s.sftp.listdir(path) if not n.startswith(".")])
                    except Exception:  # noqa: BLE001 - folder hari itu belum ada
                        jumlah = None
                persen = round(jumlah / harapan * 100, 2) if jumlah is not None else None
                entri["produk"][produk] = {"jumlah": jumlah, "harapan": harapan, "persen": persen}
            nilai = [p["persen"] for p in entri["produk"].values() if p["persen"] is not None]
            entri["persen"] = round(sum(nilai) / len(nilai), 2) if nilai else None
            entri["status"] = status_ketersediaan(entri["persen"])
            baris.append(entri)
    finally:
        if s:
            s.tutup()
    return baris


def _slot_mono(s: Sftp, site: str, tanggal) -> set[str]:
    """Slot 10 menit (HHMM) yang berisi berkas total pada satu hari UTC, dari folder terbaru, arsip TUV, atau NetCDF."""
    tgl = tanggal.strftime("%Y_%m_%d")
    bulan = f"{tanggal.year}_{tanggal.month:02d}_{NAMA_BULAN[tanggal.month - 1]}"
    pola = re.compile(rf"^TOTL_{site}_{tgl}_([01][0-9]|2[0-3])(00|10|20|30|40|50)\.(tuv|nc)$")
    slot: set[str] = set()
    for folder in (f"{DIR_MONO}/Totals_{site}", ARSIP_MONO_TUV.format(site=site, bulan=bulan)):
        slot |= {m.group(1) + m.group(2) for n in s.listdir(folder) if (m := pola.match(n))}
    if not slot:
        folder = ARSIP_MONO_NC.format(site=site, bulan=bulan)
        slot |= {m.group(1) + m.group(2) for n in s.listdir(folder) if (m := pola.match(n))}
    if not slot:
        # Folder NetCDF tunggal (Bali, Labuan Bajo) terlalu besar untuk didaftar; slot dicoba satu per satu.
        folder = DIR_MONO_NC.format(site=site)
        if s.ada(folder):
            for jam in range(24):
                for menit in range(0, 60, 10):
                    if s.ada(f"{folder}/TOTL_{site}_{tgl}_{jam:02d}{menit:02d}.nc"):
                        slot.add(f"{jam:02d}{menit:02d}")
    return slot


def _ketersediaan_mono(profil_kode: str, sites: list[str], tanggal) -> list[dict]:
    profil = _profil(f"HFRADAR_MONO_{profil_kode}_")
    baris = []
    s = None
    galat = ""
    if profil:
        try:
            s = Sftp(profil)
        except Exception as e:  # noqa: BLE001
            galat = "Server radar tidak dapat dihubungi"
            log.warning("Ketersediaan HF Radar Monopoles %s: %s", profil_kode, type(e).__name__)
    else:
        galat = "Kredensial radar belum diisi"
    try:
        for site in sites:
            jumlah = None
            if s:
                jumlah = len(_slot_mono(s, site, tanggal))
            persen = round(jumlah / HARAPAN_MONO * 100, 2) if jumlah is not None else None
            baris.append({"jaringan": "MONO", "area": site, "nama": MONO[site]["nama"], "site": f"Totals {site}", "jenis": "TOTAL",
                          "mode": "", "produk": {"Current": {"jumlah": jumlah, "harapan": HARAPAN_MONO, "persen": persen}},
                          "persen": persen, "status": status_ketersediaan(persen), "pesan": galat})
    finally:
        if s:
            s.tutup()
    return baris


def ketersediaan(tanggal_iso: str | None = None) -> dict:
    """Ketersediaan data satu hari UTC (bawaan: kemarin) untuk semua site HF Radar."""
    from datetime import date
    tanggal = date.fromisoformat(tanggal_iso) if tanggal_iso else (datetime.now(timezone.utc).date() - timedelta(days=1))
    tugas = [lambda a=a: _ketersediaan_array(a, tanggal) for a in LOKASI_ARRAY]
    tugas += [lambda: _ketersediaan_mono("FTP_EXISTING", ["BALI", "KALA"], tanggal),
              lambda: _ketersediaan_mono("FTP_MMS", ["BADA", "SEGA"], tanggal)]
    with ThreadPoolExecutor(MAKS_THREAD) as ex:
        baris = [b for hasil in ex.map(lambda f: f(), tugas) for b in hasil]
    terbaca = [b for b in baris if b["persen"] is not None]
    return {
        "tanggal": tanggal.isoformat(),
        "dibuat": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "ambang": {"ok": AMBANG_OK, "warning": AMBANG_WARNING},
        "ringkasan": {
            "total": len(baris), "terbaca": len(terbaca),
            "ok": sum(b["status"] == "OK" for b in baris), "warning": sum(b["status"] == "WARNING" for b in baris),
            "notOk": sum(b["status"] == "NOT OK" for b in baris), "tidakTerbaca": sum(b["persen"] is None for b in baris),
            "rataRata": round(sum(b["persen"] for b in terbaca) / len(terbaca), 2) if terbaca else None,
        },
        "baris": baris,
    }


def ambil(payload: dict) -> dict:
    """Arus permukaan (dan gelombang/angin HF Radar Array) di sekitar kejadian dari radar yang mencakup lokasi.

    `jaringan` (opsional): ["ARRAY"], ["MONO"], atau keduanya (bawaan), karena MOAMS
    memperlakukan HF Radar Array dan Monopoles sebagai dua sumber terpisah.
    """
    kejadian = datetime.fromisoformat(payload["waktuKejadianUtc"].replace("Z", "+00:00"))
    q = {
        "lat": float(payload["latitude"]), "lon": float(payload["longitude"]), "radiusKm": float(payload["radiusKm"]),
        "mulai": max(datetime.fromisoformat(payload["mulaiUtc"].replace("Z", "+00:00")), kejadian - BATAS_JENDELA),
        "akhir": min(datetime.fromisoformat(payload["akhirUtc"].replace("Z", "+00:00")), kejadian + BATAS_JENDELA),
    }
    if q["akhir"] <= q["mulai"]:
        raise ValueError("Jendela waktu tidak valid")
    jaringan = {str(j).upper() for j in (payload.get("jaringan") or ["ARRAY", "MONO"])}
    if not jaringan <= {"ARRAY", "MONO"}:
        raise ValueError("Jaringan HF Radar harus ARRAY dan/atau MONO")
    tugas = ([("ARRAY", k) for k in ARRAY] if "ARRAY" in jaringan else []) + ([("MONO", k) for k in MONO] if "MONO" in jaringan else [])
    with ThreadPoolExecutor(MAKS_THREAD) as ex:
        hasil = list(ex.map(lambda t: _ambil_satu(t[0], t[1], q), tugas))
    rekaman = []
    for h in hasil:
        rekaman.extend(h.pop("rekaman"))
        h["jumlah"] = sum(1 for r in rekaman if r["platformId"] == h["dataset"])
    return {"rekaman": rekaman, "dataset": hasil,
            "jendela": {"mulaiUtc": q["mulai"].strftime("%Y-%m-%dT%H:%M:%SZ"), "akhirUtc": q["akhir"].strftime("%Y-%m-%dT%H:%M:%SZ")}}
