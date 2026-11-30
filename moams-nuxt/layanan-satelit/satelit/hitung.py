"""Perhitungan ilmiah murni: DataArray masuk, DataArray/angka keluar, tanpa I/O (PL-03).

Logika sama dengan notebook (konversi satuan, rata-rata bulanan, anomali), dengan
perbaikan MG-04 (nama koordinat seragam), MG-05 (tahun tren dari data) dan
MG-06 (rata-rata wilayah berbobot cos lintang).
"""
from __future__ import annotations

import numpy as np
import xarray as xr

from .jenis import Produk

_NAMA_KOORDINAT = {"latitude": "lat", "longitude": "lon", "valid_time": "time",
                   "nav_lat": "lat", "nav_lon": "lon"}


def seragamkan(ds: xr.Dataset) -> xr.Dataset:
    """Koordinat menjadi time/lat/lon, lintang dan bujur naik (MG-04)."""
    ganti = {k: v for k, v in _NAMA_KOORDINAT.items() if k in ds.dims or k in ds.coords}
    ds = ds.rename(ganti)
    for dim in [d for d in ds.dims if d not in ("time", "lat", "lon") and ds.sizes[d] == 1]:
        ds = ds.squeeze(dim, drop=True)
    if "lat" in ds.dims and ds.lat.size > 1 and float(ds.lat[0]) > float(ds.lat[-1]):
        ds = ds.sortby("lat")
    if "lon" in ds.dims and ds.lon.size > 1 and float(ds.lon[0]) > float(ds.lon[-1]):
        ds = ds.sortby("lon")
    return ds


def potong(obj, domain: tuple[float, float, float, float]):
    lon_min, lon_max, lat_min, lat_max = domain
    return obj.sel(lon=slice(lon_min, lon_max), lat=slice(lat_min, lat_max))


def ke_harian(p: Produk, ds: xr.Dataset, domain) -> xr.Dataset:
    """Dataset sumber satu hari → Dataset `nilai` (+ `u`, `v`) di domain tampilan."""
    ds = seragamkan(ds)
    nama = p.variabel_nilai if p.variabel_nilai in ds else _cari_alias(ds, p.variabel_nilai)
    keluar = {"nilai": p.konversi(ds[nama])}
    if p.vektor:
        keluar["u"] = ds[p.vektor.u]
        keluar["v"] = ds[p.vektor.v]
    hasil = xr.Dataset(keluar)
    if "time" in hasil.dims:
        hasil = hasil.mean("time", keep_attrs=False)
    hasil = potong(hasil, domain)
    return hasil.astype("float32").drop_vars([c for c in hasil.coords if c not in ("lat", "lon")])


def _cari_alias(ds: xr.Dataset, nama: str) -> str:
    alias = {"ttr": ["top_net_thermal_radiation", "avg_tnlwrf"], "CHL": ["chl"]}
    for kandidat in alias.get(nama, []):
        if kandidat in ds:
            return kandidat
    raise KeyError(f"Variabel {nama} tidak ada di data sumber (tersedia: {', '.join(map(str, ds.data_vars))})")


def bobot_lintang(da: xr.DataArray) -> xr.DataArray:
    return np.cos(np.deg2rad(da.lat)).astype("float64")


def rata_wilayah(da: xr.DataArray, berbobot: bool = True) -> tuple[float | None, int]:
    """Rata-rata spasial sel yang valid (PR-03). Mengembalikan (nilai, jumlah sel)."""
    n = int(da.count())
    if n == 0:
        return None, 0
    if berbobot:
        nilai = float(da.weighted(bobot_lintang(da)).mean(("lat", "lon"), skipna=True))
    else:
        nilai = float(da.mean(skipna=True))
    return nilai, n


def maks_min(da: xr.DataArray) -> dict:
    data = da.values
    if not np.isfinite(data).any():
        return {"maks": None, "min": None}

    def titik(idx):
        i, j = np.unravel_index(idx, data.shape)
        return {"nilai": float(data[i, j]), "lon": round(float(da.lon[j]), 3), "lat": round(float(da.lat[i]), 3)}

    return {"maks": titik(np.nanargmax(data)), "min": titik(np.nanargmin(data))}


def rata_bulanan(harian: list[xr.Dataset]) -> xr.Dataset:
    """Rata-rata dari berkas harian yang tersimpan (PL-19), idempoten."""
    if not harian:
        raise ValueError("Tidak ada data harian untuk dirata-rata")
    gabung = xr.concat(harian, dim="hari", coords="minimal", compat="override", join="override")
    return gabung.mean("hari", skipna=True).astype("float32")


def anomali(nilai: xr.DataArray, klim: xr.DataArray, log: bool = False) -> xr.DataArray:
    if log:
        with np.errstate(divide="ignore", invalid="ignore"):
            hasil = np.log10(nilai.where(nilai > 0) / klim.where(klim > 0))
    else:
        hasil = nilai - klim
    return hasil.astype("float32")


def samakan_grid(klim: xr.DataArray, acuan: xr.DataArray) -> xr.DataArray:
    """Interpolasi bilinear klimatologi ke grid produk NRT (PR-14)."""
    if klim.sizes.get("lat") == acuan.sizes.get("lat") and klim.sizes.get("lon") == acuan.sizes.get("lon") \
            and np.allclose(klim.lat, acuan.lat) and np.allclose(klim.lon, acuan.lon):
        return klim.assign_coords(lat=acuan.lat, lon=acuan.lon)
    return klim.interp(lat=acuan.lat, lon=acuan.lon, method="linear")


def klimatologi_bulanan(da: xr.DataArray) -> xr.DataArray:
    """Rata-rata per bulan kalender (sama dengan notebook `groupby('time.month').mean()`)."""
    return da.groupby("time.month").mean("time")


def tren_per_dekade(tahunan: xr.DataArray) -> xr.DataArray:
    """Tren linier per sel dalam satuan per dekade. Tahun dibaca dari koordinat
    `tahun` (MG-05), bukan dari urutan berkas."""
    tahun = tahunan["tahun"].values.astype("float64")
    if tahun.size < 2:
        raise ValueError("Tren butuh minimal 2 tahun")

    def _slope(y):
        ok = np.isfinite(y)
        if ok.sum() < 2:
            return np.nan
        return np.polyfit(tahun[ok], y[ok], 1)[0]

    tren = xr.apply_ufunc(_slope, tahunan, input_core_dims=[["tahun"]], vectorize=True)
    return (tren * 10).astype("float32")
