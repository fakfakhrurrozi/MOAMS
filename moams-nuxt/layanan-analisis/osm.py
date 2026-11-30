"""Basemap OpenStreetMap untuk peta statis laporan.

Tile diunduh dari tile.openstreetmap.org sesuai kebijakan penggunaan OSM
(User-Agent jelas, atribusi, cache lokal, tanpa unduhan massal) lalu disusun
menjadi satu gambar dalam proyeksi Web Mercator. Sumbu peta tetap diberi
label derajat lintang/bujur.
"""
from __future__ import annotations

import io
import math
import os
import threading
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image

URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png"
USER_AGENT = "MOAMS-LaporanKecelakaan/0.3 (BMKG; laporan analisis kecelakaan kapal)"
ATRIBUSI = "© OpenStreetMap contributors"
CACHE = Path(os.environ.get("OSM_CACHE_DIR", Path(os.environ.get("TEMP", "/tmp")) / "moams-osm-tiles"))
R = 6378137.0
_kunci = threading.Lock()


def ke_merc(lon, lat):
    lon = np.asarray(lon, dtype=float)
    lat = np.clip(np.asarray(lat, dtype=float), -85.05, 85.05)
    return R * np.radians(lon), R * np.log(np.tan(np.pi / 4 + np.radians(lat) / 2))


def dari_merc(x, y):
    return np.degrees(np.asarray(x) / R), np.degrees(2 * np.arctan(np.exp(np.asarray(y) / R)) - np.pi / 2)


def _tile_xy(lon, lat, z):
    n = 2 ** z
    x = (lon + 180) / 360 * n
    y = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n
    return x, y


def _ambil_tile(z, x, y) -> Image.Image | None:
    berkas = CACHE / str(z) / str(x) / f"{y}.png"
    if berkas.exists():
        try:
            return Image.open(berkas).convert("RGB")
        except OSError:
            pass
    try:
        req = urllib.request.Request(URL.format(z=z, x=x, y=y), headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(req, timeout=15) as resp:
            data = resp.read()
        with _kunci:
            berkas.parent.mkdir(parents=True, exist_ok=True)
            berkas.write_bytes(data)
        return Image.open(io.BytesIO(data)).convert("RGB")
    except Exception:  # noqa: BLE001 - tile gagal digambar abu-abu, peta tetap jadi
        return None


def pasang_basemap(ax, lon_min, lon_max, lat_min, lat_max, lebar_px=1400, maks_tile=64) -> bool:
    """Menggambar basemap OSM pada ax (koordinat Web Mercator). True bila berhasil."""
    rentang_lon = max(lon_max - lon_min, 1e-4)
    z = int(np.clip(math.floor(math.log2(lebar_px / 256 * 360 / rentang_lon)), 2, 15))
    while True:
        x0, y0 = _tile_xy(lon_min, lat_max, z)
        x1, y1 = _tile_xy(lon_max, lat_min, z)
        xs = range(int(math.floor(x0)), int(math.floor(x1)) + 1)
        ys = range(int(math.floor(y0)), int(math.floor(y1)) + 1)
        if len(xs) * len(ys) <= maks_tile or z <= 2:
            break
        z -= 1
    kanvas = Image.new("RGB", (len(xs) * 256, len(ys) * 256), (230, 230, 230))
    berhasil = 0
    for i, tx in enumerate(xs):
        for j, ty in enumerate(ys):
            tile = _ambil_tile(z, tx % (2 ** z), ty)
            if tile is not None:
                kanvas.paste(tile, (i * 256, j * 256))
                berhasil += 1
    n = 2 ** z
    lon_kiri = xs[0] / n * 360 - 180
    lon_kanan = (xs[-1] + 1) / n * 360 - 180
    lat_atas = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * ys[0] / n))))
    lat_bawah = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (ys[-1] + 1) / n))))
    (xa, xb), (ya, yb) = ke_merc([lon_kiri, lon_kanan], [lat_bawah, lat_atas])
    ax.imshow(np.asarray(kanvas), extent=(xa, xb, ya, yb), origin="upper", zorder=0, interpolation="bilinear")
    return berhasil > 0


def format_sumbu_derajat(ax):
    """Label sumbu dalam derajat (°LU/°LS, °BT/°BB) walaupun data dalam Web Mercator."""
    from matplotlib.ticker import FuncFormatter, MaxNLocator

    def fmt_lon(v, _):
        lon = float(dari_merc(v, 0)[0])
        return f"{abs(lon):.2f}°{'BT' if lon >= 0 else 'BB'}"

    def fmt_lat(v, _):
        lat = float(dari_merc(0, v)[1])
        return f"{abs(lat):.2f}°{'LU' if lat >= 0 else 'LS'}"

    ax.xaxis.set_major_locator(MaxNLocator(5))
    ax.yaxis.set_major_locator(MaxNLocator(6))
    ax.xaxis.set_major_formatter(FuncFormatter(fmt_lon))
    ax.yaxis.set_major_formatter(FuncFormatter(fmt_lat))
    ax.set_xlabel("Bujur")
    ax.set_ylabel("Lintang")
    for label in ax.get_xticklabels():
        label.set_rotation(0)


def skala_dan_utara(ax, lat_tengah: float, batas_atas: float | None = None):
    """Batang skala (km) di kiri bawah dan panah utara di kanan atas.

    `batas_atas` (koordinat data Y) menurunkan panah utara agar berada di bawah legenda.
    """
    x0, x1 = ax.get_xlim()
    y0, y1 = ax.get_ylim()
    km_per_unit = math.cos(math.radians(lat_tengah)) / 1000  # Web Mercator: 1 unit = 1 m di ekuator
    lebar_km = (x1 - x0) * km_per_unit
    target = lebar_km / 5
    pangkat = 10 ** math.floor(math.log10(target))
    km = min((1, 2, 5, 10), key=lambda m: abs(m * pangkat - target)) * pangkat
    panjang = km / km_per_unit
    bx = x0 + (x1 - x0) * 0.05
    by = y0 + (y1 - y0) * 0.05
    ax.plot([bx, bx + panjang], [by, by], color="#111827", lw=3, solid_capstyle="butt", zorder=20)
    ax.text(bx + panjang / 2, by + (y1 - y0) * 0.015, f"{km:g} km", ha="center", va="bottom", fontsize=7.5,
            color="#111827", zorder=20, bbox=dict(boxstyle="round,pad=0.15", fc="white", ec="none", alpha=0.7))
    ux = x1 - (x1 - x0) * 0.06
    uy = y1 - (y1 - y0) * 0.16
    if batas_atas is not None:
        uy = min(uy, batas_atas - (y1 - y0) * 0.13)
    ax.annotate("U", xy=(ux, uy + (y1 - y0) * 0.09), xytext=(ux, uy), ha="center", va="bottom", fontsize=10,
                fontweight="bold", color="#111827", zorder=20,
                arrowprops=dict(arrowstyle="-|>", color="#111827", lw=1.6))
    ax.text(0.995, 0.005, ATRIBUSI, transform=ax.transAxes, ha="right", va="bottom", fontsize=6, color="#374151",
            zorder=20, bbox=dict(boxstyle="square,pad=0.15", fc="white", ec="none", alpha=0.7))
