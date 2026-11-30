"""Overlay PNG untuk Leaflet (PRD 05 §3, DF-11).

Dibuat dengan numpy + Pillow tanpa matplotlib/cartopy. Kolom linier dalam bujur,
baris linier dalam y Web Mercator, sehingga `L.imageOverlay` dengan batas
domain tampilan pas dengan peta dasar EPSG:3857.
"""
from __future__ import annotations

import io

import numpy as np
import xarray as xr
from PIL import Image

from ..jenis import Skala
from . import gaya

LEBAR_MAKS = 1400


def merc_y(lat_deg):
    lat = np.deg2rad(lat_deg)
    return np.log(np.tan(np.pi / 4 + lat / 2))


def merc_lat(y):
    return np.rad2deg(2 * np.arctan(np.exp(y)) - np.pi / 2)


def ukuran(da: xr.DataArray, domain) -> tuple[int, int]:
    lon_min, lon_max, lat_min, lat_max = domain
    dlon = abs(float(da.lon[1] - da.lon[0]))
    lebar = int(min(LEBAR_MAKS, max(2, round((lon_max - lon_min) / dlon))))
    tinggi = int(round(lebar * (merc_y(lat_max) - merc_y(lat_min)) / np.deg2rad(lon_max - lon_min)))
    return lebar, max(2, tinggi)


def koordinat_piksel(lebar: int, tinggi: int, domain) -> tuple[np.ndarray, np.ndarray]:
    """Bujur tiap kolom dan lintang tiap baris (baris 0 = utara), di pusat piksel."""
    lon_min, lon_max, lat_min, lat_max = domain
    lon = lon_min + (np.arange(lebar) + 0.5) * (lon_max - lon_min) / lebar
    y0, y1 = merc_y(lat_max), merc_y(lat_min)
    lat = merc_lat(y0 + (np.arange(tinggi) + 0.5) * (y1 - y0) / tinggi)
    return lon, lat


def sampel(da: xr.DataArray, lon_px: np.ndarray, lat_px: np.ndarray) -> np.ndarray:
    """Bilinear, jatuh ke nearest di tepi pantai (tetangga NaN), NaN di luar grid."""
    data = da.values.astype("float64")
    lat0, lon0 = float(da.lat[0]), float(da.lon[0])
    dlat, dlon = float(da.lat[1] - da.lat[0]), float(da.lon[1] - da.lon[0])
    ny, nx = data.shape
    fi = (lat_px - lat0) / dlat
    fj = (lon_px - lon0) / dlon
    FI, FJ = np.meshgrid(fi, fj, indexing="ij")
    luar = (FI < -0.5) | (FI > ny - 0.5) | (FJ < -0.5) | (FJ > nx - 0.5)

    i0 = np.clip(np.floor(FI).astype(int), 0, ny - 1)
    j0 = np.clip(np.floor(FJ).astype(int), 0, nx - 1)
    i1 = np.clip(i0 + 1, 0, ny - 1)
    j1 = np.clip(j0 + 1, 0, nx - 1)
    wi = np.clip(FI - i0, 0, 1)
    wj = np.clip(FJ - j0, 0, 1)
    bilinear = (data[i0, j0] * (1 - wi) * (1 - wj) + data[i1, j0] * wi * (1 - wj)
                + data[i0, j1] * (1 - wi) * wj + data[i1, j1] * wi * wj)
    terdekat = data[np.clip(np.rint(FI).astype(int), 0, ny - 1), np.clip(np.rint(FJ).astype(int), 0, nx - 1)]
    hasil = np.where(np.isfinite(bilinear), bilinear, terdekat)
    hasil[luar] = np.nan
    return hasil


def warnai(nilai: np.ndarray, skala: Skala) -> np.ndarray:
    cm = gaya.cmap(skala.cmap)
    with np.errstate(invalid="ignore", divide="ignore"):
        if skala.log:
            t = (np.log10(np.clip(nilai, skala.vmin, skala.vmax)) - np.log10(skala.vmin)) / \
                (np.log10(skala.vmax) - np.log10(skala.vmin))
        else:
            t = (nilai - skala.vmin) / (skala.vmax - skala.vmin)
    t = np.clip(t, 0, 1)  # extend='both': di luar rentang memakai warna ujung
    rgba = cm(np.nan_to_num(t, nan=0.0), bytes=True)
    rgba[..., 3] = np.where(np.isfinite(nilai), 255, 0)
    return rgba


def buat(da: xr.DataArray, skala: Skala, domain, tutup_darat: bool = False) -> bytes:
    lebar, tinggi = ukuran(da, domain)
    lon_px, lat_px = koordinat_piksel(lebar, tinggi, domain)
    nilai = sampel(da, lon_px, lat_px)
    if tutup_darat:
        # Data kasar (mis. klimatologi ERA5 0,25°) tidak boleh tampil di darat (garis pantai 10m).
        from . import darat
        nilai[darat.masker(lon_px, lat_px)] = np.nan
    rgba = warnai(nilai, skala)
    buf = io.BytesIO()
    Image.fromarray(rgba, "RGBA").save(buf, "PNG", optimize=True)
    return buf.getvalue()
