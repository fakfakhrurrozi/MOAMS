"""Sumber data SINTETIS untuk pengembangan dan pengujian tanpa kredensial.

Membangkitkan berkas dengan format yang meniru sumber asli (nama variabel,
satuan, nama koordinat, arah lintang), sehingga jalur konversi ikut teruji.
Nilainya dibuat masuk akal (pola musiman, darat dari Natural Earth) tetapi
BUKAN observasi. Semua keluaran diberi label "DATA SINTETIS".

Variabel environment:
  SATELIT_SINTETIS_RES     resolusi (derajat) untuk semua produk; default resolusi asli
  SATELIT_SINTETIS_HILANG  daftar tanggal YYYY-MM-DD yang dianggap tidak tersedia
"""
from __future__ import annotations

import os
from datetime import date, timedelta
from functools import lru_cache
from pathlib import Path

import numpy as np
import pandas as pd
import xarray as xr
from scipy import ndimage

from .. import konfigurasi as kf
from .. import waktu
from ..jenis import Produk, Sumber
from . import DataBelumTersedia

RES_ASLI = {"analysed_sst": 0.05, "adt": 0.125, "CHL": 1 / 24, "top_net_thermal_radiation": 0.25}


def _res(variabel: str) -> float:
    paksa = os.environ.get("SATELIT_SINTETIS_RES")
    return float(paksa) if paksa else RES_ASLI[variabel]


def grid(res: float) -> tuple[np.ndarray, np.ndarray]:
    lon_min, lon_max, lat_min, lat_max = kf.DOMAIN_UNDUH
    lon = np.round(np.arange(lon_min + res / 2, lon_max, res), 6)
    lat = np.round(np.arange(lat_min + res / 2, lat_max, res), 6)
    return lon, lat


@lru_cache(maxsize=8)
def masker_darat(res: float) -> np.ndarray:
    """True di darat, dari Natural Earth dengan resolusi yang sama dengan peta resmi."""
    import cartopy.feature as cfeature
    import shapely
    from shapely.ops import unary_union

    lon, lat = grid(res)
    fitur = cfeature.NaturalEarthFeature("physical", "land", kf.resolusi_pantai())
    geom = unary_union(list(fitur.intersecting_geometries(list(kf.DOMAIN_UNDUH))))
    shapely.prepare(geom)
    LON, LAT = np.meshgrid(lon, lat)
    return shapely.contains_xy(geom, LON, LAT)


def _derau(seed: int, bentuk, halus: float) -> np.ndarray:
    rng = np.random.default_rng(seed)
    z = ndimage.gaussian_filter(rng.standard_normal(bentuk), halus, mode="wrap")
    return z / (z.std() or 1)


def _musim(t: date) -> float:
    return float(np.sin(2 * np.pi * (t.timetuple().tm_yday - 80) / 365.25))


def bidang(variabel: str, t: date, anomali: bool = True) -> tuple[np.ndarray, np.ndarray, dict[str, np.ndarray]]:
    res = _res(variabel)
    lon, lat = grid(res)
    LON, LAT = np.meshgrid(lon, lat)
    s = _musim(t)
    doy = t.timetuple().tm_yday
    sel_per_derajat = 1 / res
    seed = int(t.strftime("%Y%m%d")) + sum(map(ord, variabel))
    d = (lambda k, h=1.5: _derau(seed + k, LON.shape, h * sel_per_derajat)) if anomali else (lambda k, h=1.5: 0)
    a = 1.0 if anomali else 0.0
    out: dict[str, np.ndarray] = {}

    if variabel == "analysed_sst":
        dasar = (28.6 + 1.2 * np.cos(np.deg2rad(LAT * 4)) + 0.7 * s * np.tanh(LAT / 6)
                 - 0.8 * np.exp(-((LON - 112) / 9) ** 2 - ((LAT + 9) / 2.5) ** 2) * (1 - s))
        anom = a * (0.4 * np.sin(2 * np.pi * doy / 180 + LON / 7) * np.cos(LAT / 5)) + 0.15 * d(1)
        out["analysed_sst"] = dasar + anom + 273.15
    elif variabel == "adt":
        sla = a * 0.1 * np.sin(LON / 6 + doy / 25) * np.cos(LAT / 5) + 0.02 * d(2)
        out["sla"] = sla
        out["adt"] = 0.95 + 0.012 * (LAT + 12) + 0.06 * s * np.sin(np.deg2rad(LON * 3)) + sla
        out["ugos"] = -0.25 * np.cos(LAT / 3) * np.sin(LON / 5 + doy / 40) + 0.05 * d(3)
        out["vgos"] = 0.2 * np.sin(LAT / 4) * np.cos(LON / 6) + 0.05 * d(4)
        out["ugosa"] = a * 0.15 * np.cos(LON / 6 + doy / 25) * np.cos(LAT / 5) + 0.03 * d(5)
        out["vgosa"] = a * 0.12 * np.sin(LON / 6 + doy / 25) * np.sin(LAT / 5) + 0.03 * d(6)
    elif variabel == "CHL":
        darat = masker_darat(res)
        jarak = ndimage.distance_transform_edt(~darat) * res
        upwelling = 0.6 * np.exp(-((LAT + 9) / 1.5) ** 2 - ((LON - 112) / 8) ** 2) * max(0.0, -s)
        log_chl = -1.05 + 1.2 * np.exp(-jarak / 1.2) + upwelling + 0.12 * d(7, 0.8)
        out["CHL"] = 10 ** log_chl
    elif variabel == "top_net_thermal_radiation":
        konveksi = 45 * np.exp(-((LAT - 4 * s) / 7) ** 2) * (0.8 + 0.2 * np.cos((LON - 120) / 10))
        olr = 248 - konveksi + a * 12 * np.sin(doy / 15 + LON / 20) + 5 * d(8, 2)
        out["ttr"] = -olr * 3600.0
    else:
        raise ValueError(f"Sintetis tidak mengenal {variabel}")
    return lon, lat, out


def _hilang() -> set[str]:
    return {x.strip() for x in os.environ.get("SATELIT_SINTETIS_HILANG", "").split(",") if x.strip()}


def tanggal_terakhir(sumber: Sumber) -> date:
    return waktu.hari_ini() - timedelta(days=sumber.latensi_hari)


def unduh(sumber: Sumber, t: date, tujuan: Path) -> None:
    if t > tanggal_terakhir(sumber) or t.isoformat() in _hilang():
        raise DataBelumTersedia(str(t))
    variabel = sumber.variabel[0]
    lon, lat, medan = bidang(variabel, t)
    waktu_ = pd.to_datetime([t])
    if variabel == "top_net_thermal_radiation":
        # Meniru ERA5 dari CDS: valid_time, lintang menurun, darat tetap terisi.
        ds = xr.Dataset({"ttr": (("valid_time", "latitude", "longitude"), medan["ttr"][None, ::-1, :].astype("float32"))},
                        coords={"valid_time": waktu_, "latitude": lat[::-1], "longitude": lon})
    else:
        darat = masker_darat(_res(variabel))
        data = {}
        for nama, nilai in medan.items():
            nilai = np.where(darat, np.nan, nilai).astype("float32")
            data[nama] = (("time", "latitude", "longitude"), nilai[None])
        ds = xr.Dataset(data, coords={"time": waktu_, "latitude": lat, "longitude": lon})
        if variabel == "analysed_sst":
            ds["analysed_sst"].attrs["units"] = "kelvin"
    ds.attrs["sumber"] = "DATA SINTETIS (uji) — bukan data observasi"
    ds.to_netcdf(tujuan, engine="netcdf4")


# ------------------------------------------------------------- klimatologi uji

def buat_klimatologi(p: Produk, tujuan_dir: Path) -> Path:
    """Klimatologi sintetis 12 bulan (tanpa anomali) dengan nama variabel seperti asli."""
    if not p.klimatologi:
        raise ValueError(f"{p.kode} tidak memakai klimatologi")
    variabel = p.sumber.variabel[0]
    lapis = []
    for m in range(1, 13):
        hari = [date(2001, m, d) for d in (5, 15, 25)]
        nilai = []
        for t in hari:
            lon, lat, medan = bidang(variabel, t, anomali=False)
            mentah = medan["ttr" if variabel == "top_net_thermal_radiation" else variabel]
            da = xr.DataArray(mentah, dims=("lat", "lon"), coords={"lat": lat, "lon": lon})
            nilai.append(p.konversi(da).values)
        lapis.append(np.mean(nilai, axis=0))
    arr = np.stack(lapis).astype("float32")
    if p.tutup_darat:
        arr = np.where(masker_darat(_res(variabel))[None], np.nan, arr)
    ds = xr.Dataset({p.klimatologi.variabel: (("month", "lat", "lon"), arr)},
                    coords={"month": np.arange(1, 13), "lat": lat, "lon": lon})
    ds.attrs["sumber"] = "KLIMATOLOGI SINTETIS (uji)"
    tujuan_dir.mkdir(parents=True, exist_ok=True)
    tujuan = tujuan_dir / p.klimatologi.berkas
    ds.to_netcdf(tujuan, engine="netcdf4")
    return tujuan


def buat_tren(p: Produk, tujuan_dir: Path) -> Path:
    lon, lat = grid(_res(p.sumber.variabel[0]))
    LON, LAT = np.meshgrid(lon, lat)
    tren = 0.15 + 0.08 * np.cos(LON / 8) * np.cos(LAT / 6)
    tren = np.where(masker_darat(_res(p.sumber.variabel[0])), np.nan, tren).astype("float32")
    ds = xr.Dataset({p.tren.variabel: (("lat", "lon"), tren)}, coords={"lat": lat, "lon": lon})
    ds.attrs["sumber"] = "TREN SINTETIS (uji)"
    tujuan_dir.mkdir(parents=True, exist_ok=True)
    tujuan = tujuan_dir / p.tren.berkas
    ds.to_netcdf(tujuan, engine="netcdf4")
    return tujuan
