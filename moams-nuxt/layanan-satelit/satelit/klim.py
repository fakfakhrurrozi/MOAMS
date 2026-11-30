"""Akses klimatologi yang disalin sekali ke klimatologi/ (PR-13, PR-14)."""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path

import numpy as np
import xarray as xr

from . import hitung, lokasi
from .jenis import Produk


def path(p: Produk) -> Path | None:
    return lokasi.klim_dir() / p.klimatologi.berkas if p.klimatologi else None


def tersedia(p: Produk) -> bool:
    pth = path(p)
    return bool(pth and pth.exists())


@lru_cache(maxsize=8)
def _muat(pth: str, mtime: float, variabel: str) -> xr.DataArray:
    with xr.open_dataset(pth) as ds:
        ds = hitung.seragamkan(ds)
        if variabel not in ds:
            pilihan = [v for v in ds.data_vars if "month" in ds[v].dims]
            if len(pilihan) != 1:
                raise KeyError(f"Variabel {variabel} tidak ada di {Path(pth).name}")
            variabel = pilihan[0]
        da = ds[variabel].load()
    if "month" not in da.dims or da.sizes["month"] != 12:
        raise ValueError(f"{Path(pth).name}: dimensi month harus 12")
    return da.astype("float32")


def muat(p: Produk) -> xr.DataArray:
    pth = path(p)
    if not pth or not pth.exists():
        raise FileNotFoundError(f"Klimatologi {p.kode} belum disalin ke {lokasi.klim_dir()}")
    return _muat(str(pth), pth.stat().st_mtime, p.klimatologi.variabel)


def bulan_di_grid(p: Produk, bulan: int, acuan: xr.DataArray) -> xr.DataArray:
    return hitung.samakan_grid(muat(p).sel(month=bulan, drop=True), acuan)


def rata_wilayah_per_bulan(p: Produk, domain, berbobot: bool) -> list[float | None]:
    da = hitung.potong(muat(p), domain)
    return [hitung.rata_wilayah(da.sel(month=m, drop=True), berbobot)[0] for m in range(1, 13)]


def periksa(p: Produk, domain) -> list[str]:
    """Cek-klimatologi: kembalikan daftar masalah (kosong = baik)."""
    masalah = []
    try:
        da = muat(p)
    except Exception as e:  # noqa: BLE001 — laporan ke operator
        return [str(e)]
    lon_min, lon_max, lat_min, lat_max = domain
    if float(da.lon.min()) > lon_min + 0.5 or float(da.lon.max()) < lon_max - 0.5 \
            or float(da.lat.min()) > lat_min + 0.5 or float(da.lat.max()) < lat_max - 0.5:
        masalah.append("Domain klimatologi tidak mencakup domain tampilan 90–145 BT, 12 LS–10 LU")
    contoh = float(np.nanmean(da.sel(month=1).values))
    batas = {"sst": (15, 35), "chl": (0.01, 20), "olr": (100, 320)}.get(p.kode)
    if batas and not (batas[0] <= contoh <= batas[1]):
        masalah.append(f"Nilai rata-rata Januari {contoh:.2f} di luar rentang wajar {batas} — cek satuan")
    return masalah
