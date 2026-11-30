"""Adapter Radar X-Band (WaMoS) untuk Laporan Kecelakaan Kapal.

Data dibaca dari server data observasi (OBSERVASI_SFTP_*, 202.90.199.148):
  /data/share/observation/XBAND/<SITE>/<YYYY>/<MM>/<DD>/<HH>/HRC/S<YYYYmmddHHMMSS><id>.HRC.tar.gz
Satu arsip berisi satu berkas teks HRC WaMoS (OceanWaveS). Isinya grid kotak
analisis N x N (N_x) berorientasi utara (baris pertama = utara, kolom pertama =
barat), berjarak DNXY x DX meter, berpusat di radar (LAT/LONG pada kepala berkas):
  SCUS kecepatan arus permukaan (m/s), SCUD arah arus (derajat, ke mana arus mengalir),
  TPk periode puncak gelombang (s), DP arah gelombang (derajat, dari mana datang),
  IQ penanda mutu (0 = lolos semua uji, -99 = di luar area, selain itu ditandai).
Nilai -9 berarti tidak ada hasil. Tinggi gelombang tidak tersedia di HRC.

Setiap jam di dalam jendela diambil satu berkas terdekat (maks. +-30 menit), lalu
kotak dengan IQ = 0 dan arus valid yang terdekat dengan lokasi kejadian di dalam
radius. Karena QC bawaan WaMoS nonaktif (HRCQC = 0) dan nilai per kotak berderau,
nilai yang dilaporkan adalah median kotak valid dalam 1 km dari kotak terdekat
(arah: rerata vektor). Bentuk keluaran sama dengan hfradar.ambil.
"""
from __future__ import annotations

import io
import logging
import math
import re
import tarfile
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

import numpy as np

import hfradar

log = logging.getLogger("layanan-analisis.xband")

AKAR = "/data/share/observation/XBAND"
# Koordinat radar (kepala HRC; sama dengan shared/xband-sites.ts di MOAMS).
SITE = {
    "BATAM": {"nama": "Radar X-Band Batam", "lat": 1.164566667, "lon": 103.9967167},
    "BELAWAN": {"nama": "Radar X-Band Belawan", "lat": 3.78835, "lon": 98.7151},
    "PADANG": {"nama": "Radar X-Band Padang", "lat": -1.04052, "lon": 100.38025},
}
JANGKAUAN_KM = 6.0          # setengah lebar grid HRC (5–5,6 km) ditambah toleransi
UMAX_BAWAAN = 5.0           # batas kecepatan arus fisik WaMoS (UMAX) bila kepala tidak memuatnya
_POLA = re.compile(r"^S(\d{14})[A-Za-z]*\.HRC\.tar\.gz$")
_ANGKA = re.compile(r"^\s*-?\d")


def _kepala(baris: list[str], kunci: str) -> str | None:
    for b in baris:
        if b.startswith(kunci) and (len(b) == len(kunci) or b[len(kunci)] in " \t"):
            return b[len(kunci):].split("CC")[0].strip()
    return None


def _derajat(teks: str) -> float:
    m = re.match(r"(\d+)\D+([\d.]+)\s*([NSEW])", teks)
    if not m:
        raise ValueError("posisi tidak dikenali")
    v = int(m[1]) + float(m[2]) / 60
    return -v if m[3] in "SW" else v


def baca_hrc(isi: bytes) -> dict:
    """Grid HRC: posisi radar, ukuran grid, dan blok SCUS/SCUD/TPk/DP/IQ sebagai larik N x N."""
    with tarfile.open(fileobj=io.BytesIO(isi), mode="r:gz") as tf:
        anggota = [m for m in tf.getmembers() if m.isfile()]
        if not anggota:
            raise ValueError("arsip HRC tanpa isi")
        baris = tf.extractfile(anggota[0]).read().decode("latin-1").splitlines()
    n = int(_kepala(baris, "N_x").split()[0])
    dnxy = float(_kepala(baris, "DNXY").split()[0])
    dx = float(_kepala(baris, "DX").split()[0])
    umax = _kepala(baris, "UMAX")
    blok: dict[str, list[float]] = {}
    nama = None
    for b in baris:
        if _ANGKA.match(b):
            if nama:
                blok[nama] += [float(x) for x in b.split()]
            continue
        kata = b.split()[0] if b.split() else ""
        if nama and "END" in b:
            nama = None
        elif "START" in b and kata in ("SCUS", "SCUD", "TPk", "DP", "IQ"):
            nama = kata
            blok[nama] = []
    grid = {}
    for k, v in blok.items():
        if len(v) == n * n:
            grid[k] = np.asarray(v, dtype=float).reshape(n, n)
    if "SCUS" not in grid:
        raise ValueError("blok arus SCUS tidak ditemukan atau ukurannya tidak sesuai")
    return {"lat": _derajat(_kepala(baris, "LAT")), "lon": _derajat(_kepala(baris, "LONG")), "n": n,
            "langkah_m": dnxy * dx, "umax": float(umax.split()[0]) if umax else UMAX_BAWAAN, "grid": grid}


def posisi_kotak(h: dict) -> tuple[np.ndarray, np.ndarray]:
    """Lintang/bujur pusat tiap kotak: baris 0 = utara, kolom 0 = barat, pusat grid = radar."""
    n, langkah = h["n"], h["langkah_m"]
    tengah = (n - 1) / 2
    idx = np.arange(n)
    utara = (tengah - idx)[:, None] * langkah           # meter, per baris
    timur = (idx - tengah)[None, :] * langkah           # meter, per kolom
    lat = h["lat"] + utara / 111_320.0 + 0 * timur
    lon = h["lon"] + timur / (111_320.0 * math.cos(math.radians(h["lat"]))) + 0 * utara
    return lat, lon


LINGKUNGAN_KM = 1.0          # kotak valid dalam 1 km dari kotak terdekat ikut dirata-rata (meredam derau per kotak)
TMAX_BAWAAN = 20.0           # batas periode gelombang WaMoS (TMAX)


def _arah_rerata(deg: np.ndarray) -> float | None:
    if not deg.size:
        return None
    r = np.radians(deg)
    return float(np.degrees(np.arctan2(np.sin(r).mean(), np.cos(r).mean())) % 360)


def titik_hrc(h: dict, lat0: float, lon0: float, radius: float) -> dict | None:
    """Kotak valid (IQ = 0, arus dalam batas fisik) terdekat dengan lokasi kejadian di dalam radius.
    Nilai = median kotak valid dalam LINGKUNGAN_KM dari kotak terdekat; arah = rerata vektor/melingkar."""
    g = h["grid"]
    cus = g["SCUS"]
    cud = g.get("SCUD")
    iq = g.get("IQ")
    ok = (cus >= 0) & (cus <= h["umax"])
    if iq is not None:
        ok &= iq == 0
    if cud is not None:
        ok &= (cud >= 0) & (cud <= 360)
    if not ok.any():
        return None
    lat, lon = posisi_kotak(h)
    jarak = np.where(ok, hfradar.jarak_km(lat0, lon0, lat, lon), np.inf)
    i = np.unravel_index(int(np.argmin(jarak)), jarak.shape)
    if not np.isfinite(jarak[i]) or jarak[i] > radius:
        return None
    sekitar = ok & (hfradar.jarak_km(float(lat[i]), float(lon[i]), lat, lon) <= LINGKUNGAN_KM)
    v = cus[sekitar]
    arah = None
    if cud is not None:
        r = np.radians(cud[sekitar])
        arah = float(np.degrees(np.arctan2((v * np.sin(r)).mean(), (v * np.cos(r)).mean())) % 360)
    tpk, dp = g.get("TPk"), g.get("DP")
    periode = arah_gel = None
    if tpk is not None:
        t = tpk[sekitar]
        t = t[(t > 0) & (t <= TMAX_BAWAAN)]
        periode = round(float(np.median(t)), 1) if t.size else None
    if dp is not None:
        d = dp[sekitar]
        arah_gel = _arah_rerata(d[(d >= 0) & (d <= 360)])
    return {
        "latitude": round(float(lat[i]), 5), "longitude": round(float(lon[i]), 5),
        "nilai": {"current_speed": round(float(np.median(v)), 3), "current_direction": round(arah, 1) if arah is not None else None},
        "qc": {"current_speed": "UNKNOWN", "current_direction": "UNKNOWN"},
        "flagSumber": {"kotakDirerata": int(sekitar.sum()), "lingkunganKm": LINGKUNGAN_KM,
                       "periodeGelombangPuncakS": periode,
                       "arahGelombangDariDeg": round(arah_gel, 1) if arah_gel is not None else None},
        "titikValid": int(ok.sum()),
    }


def berkas_hrc(s: hfradar.Sftp, site: str, mulai: datetime, akhir: datetime) -> list[tuple[datetime, str]]:
    """Berkas HRC dalam jendela (+-30 menit di tepi), dari folder per jam."""
    hasil = []
    t = (mulai - hfradar.TOLERANSI_JAM).replace(minute=0, second=0, microsecond=0)
    batas = akhir + hfradar.TOLERANSI_JAM
    while t <= batas:
        folder = f"{AKAR}/{site}/{t:%Y/%m/%d/%H}/HRC"
        for nama in s.listdir(folder):
            m = _POLA.match(nama)
            if m:
                w = datetime.strptime(m[1], "%Y%m%d%H%M%S").replace(tzinfo=timezone.utc)
                hasil.append((w, f"{folder}/{nama}"))
        t += timedelta(hours=1)
    return sorted(hasil)


def _ambil_site(site: str, q: dict) -> dict:
    info = SITE[site]
    pid = f"XBAND-{site}"
    dasar = {"dataset": pid, "nama": info["nama"], "jaringan": "XBAND"}
    if hfradar.jarak_km(q["lat"], q["lon"], info["lat"], info["lon"]) - JANGKAUAN_KM > q["radiusKm"]:
        return {**dasar, "status": "OUT_OF_COVERAGE", "pesan": "Lokasi kejadian di luar cakupan radar", "rekaman": []}
    profil = hfradar.profil_observasi()
    if not profil:
        return {**dasar, "status": "SKIPPED", "pesan": "Kredensial server data observasi belum diisi", "rekaman": []}
    try:
        s = hfradar.Sftp(profil)
    except Exception as e:  # noqa: BLE001
        log.warning("X-Band %s: server observasi tidak dapat dihubungi: %s", site, type(e).__name__)
        return {**dasar, "status": "UNAVAILABLE", "pesan": "Server data observasi tidak dapat dihubungi dari layanan analisis", "rekaman": []}
    try:
        rekaman = []
        for waktu, path in hfradar.pilih_per_jam(berkas_hrc(s, site, q["mulai"], q["akhir"]), q["mulai"], q["akhir"]):
            try:
                t = titik_hrc(baca_hrc(s.baca(path)), q["lat"], q["lon"], q["radiusKm"])
            except Exception as e:  # noqa: BLE001 - satu berkas rusak tidak menggagalkan yang lain
                log.warning("Berkas %s gagal dibaca: %s", path.rsplit("/", 1)[-1], type(e).__name__)
                continue
            if t:
                rekaman.append({"platformId": pid, "platformNama": info["nama"],
                                "waktuUtc": waktu.strftime("%Y-%m-%dT%H:%M:%SZ"),
                                "latitude": t["latitude"], "longitude": t["longitude"], "nilai": t["nilai"], "qc": t["qc"],
                                "flagSumber": {**t["flagSumber"], "produk": "arus", "titikValidDalamRadius": t["titikValid"],
                                               "jenisBukti": "GRID_PRODUCT", "berkas": path.rsplit("/", 1)[-1]}})
        return {**dasar, "status": "SUCCESS" if rekaman else "NO_DATA",
                "pesan": "" if rekaman else "Tidak ada data radar di dalam radius dan jendela waktu", "rekaman": rekaman}
    except Exception as e:  # noqa: BLE001
        log.warning("X-Band %s gagal: %s", site, type(e).__name__)
        return {**dasar, "status": "ERROR", "pesan": "Pengambilan data radar gagal", "rekaman": []}
    finally:
        s.tutup()


def terkonfigurasi() -> bool:
    return bool(hfradar.profil_observasi())


def ambil(payload: dict) -> dict:
    """Arus permukaan (dan periode/arah gelombang) Radar X-Band di sekitar kejadian."""
    kejadian = datetime.fromisoformat(payload["waktuKejadianUtc"].replace("Z", "+00:00"))
    q = {
        "lat": float(payload["latitude"]), "lon": float(payload["longitude"]), "radiusKm": float(payload["radiusKm"]),
        "mulai": max(datetime.fromisoformat(payload["mulaiUtc"].replace("Z", "+00:00")), kejadian - hfradar.BATAS_JENDELA),
        "akhir": min(datetime.fromisoformat(payload["akhirUtc"].replace("Z", "+00:00")), kejadian + hfradar.BATAS_JENDELA),
    }
    if q["akhir"] <= q["mulai"]:
        raise ValueError("Jendela waktu tidak valid")
    with ThreadPoolExecutor(len(SITE)) as ex:
        hasil = list(ex.map(lambda st: _ambil_site(st, q), SITE))
    rekaman = []
    for h in hasil:
        rekaman.extend(h.pop("rekaman"))
        h["jumlah"] = sum(1 for r in rekaman if r["platformId"] == h["dataset"])
    return {"rekaman": rekaman, "dataset": hasil,
            "jendela": {"mulaiUtc": q["mulai"].strftime("%Y-%m-%dT%H:%M:%SZ"), "akhirUtc": q["akhir"].strftime("%Y-%m-%dT%H:%M:%SZ")}}
