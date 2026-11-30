"""Klimatologi periode standar WMO 1991–2020 (keputusan K6, 16 Nov 2026).

Dihitung sekali (bukan job terjadwal) dari data rata-rata bulanan agar unduhan kecil:
- SST: ERA5 monthly means `sea_surface_temperature` 0,25° (CDS). OSTIA reprocessed hanya
  tersedia harian 0,05° (±21 GB untuk 30 tahun); ERA5 sejak 2007 memakai OSTIA sebagai
  masukan SST. Unduhan 1982–2025 sekaligus dipakai untuk rata-rata tahunan dan tren.
- OLR: ERA5 monthly means `top_net_thermal_radiation` (CDS).
- CHL: GlobColour MY bulanan 4 km (CMEMS). Data warna laut baru ada sejak Sep 1997,
  jadi periode yang dipakai 1998–2020 (tahun penuh terdekat di dalam jendela WMO).
"""
from __future__ import annotations

import logging
import tempfile
import warnings
from pathlib import Path

import numpy as np
import xarray as xr

from . import hitung, lokasi
from . import konfigurasi as kf

log = logging.getLogger("satelit.klimatologi_wmo")

AWAL, AKHIR = 1991, 2020
AWAL_CHL = 1998
DATASET_CHL_BULANAN = "cmems_obs-oc_glo_bgc-plankton_my_l4-multi-4km_P1M"


def _isi_tepi(da: xr.DataArray, ulang: int = 3) -> xr.DataArray:
    """Perluas nilai laut beberapa sel ke darat (rata-rata tetangga) agar interpolasi grid
    kasar → halus tidak meninggalkan celah di garis pantai. Masker darat tetap dari data NRT."""
    data = da.values.astype("float64")
    for _ in range(ulang):
        kosong = ~np.isfinite(data)
        if not kosong.any():
            break
        pad = np.pad(data, [(0, 0)] * (data.ndim - 2) + [(1, 1), (1, 1)], constant_values=np.nan)
        tetangga = np.stack([pad[..., 1 + di:pad.shape[-2] - 1 + di, 1 + dj:pad.shape[-1] - 1 + dj]
                             for di in (-1, 0, 1) for dj in (-1, 0, 1) if di or dj])
        with np.errstate(invalid="ignore"), warnings.catch_warnings():
            warnings.simplefilter("ignore", RuntimeWarning)      # sel darat jauh: tetangga semua NaN
            isi = np.nanmean(tetangga, axis=0)
        data = np.where(kosong & np.isfinite(isi), isi, data)
    return da.copy(data=data.astype("float32"))


def _waktu(ds: xr.Dataset) -> xr.Dataset:
    return hitung.seragamkan(ds)


def _skala_akumulasi_bulanan(da_mentah: xr.DataArray) -> float:
    """ERA5 monthly means: akumulasi per hari (J m⁻² per hari) menurut dokumentasi ERA5;
    dipastikan empiris dari besarnya nilai agar tidak salah satuan."""
    rata = float(np.nanmean(np.abs(da_mentah.values)))
    if rata > 5e6:          # ±2,1e7 J m⁻² = 240 W/m² × 86400 s → per hari
        return -86400.0
    return -3600.0          # per jam


def olr(sumber: Path) -> Path:
    with xr.open_dataset(sumber) as ds:
        ds = _waktu(ds)
        nama = "ttr" if "ttr" in ds else "top_net_thermal_radiation"
        mentah = ds[nama].load()
    skala = _skala_akumulasi_bulanan(mentah)
    olr_bulanan = mentah / skala
    rata = float(olr_bulanan.mean())
    if not 180 < rata < 300:
        raise ValueError(f"OLR rata-rata {rata:.1f} W/m² tidak wajar; cek satuan ERA5 monthly means")
    pilih = olr_bulanan.sel(time=slice(f"{AWAL}-01-01", f"{AKHIR}-12-31"))
    klim = pilih.groupby("time.month").mean("time").astype("float32")
    return _tulis(klim.rename("olr"), "olr_climatology.nc", f"{AWAL}–{AKHIR}",
                  f"ERA5 monthly means top_net_thermal_radiation / {skala:g} ({pilih.sizes['time']} bulan)")


def sst(sumber: Path) -> list[Path]:
    with xr.open_dataset(sumber) as ds:
        ds = _waktu(ds)
        nama = "sst" if "sst" in ds else "sea_surface_temperature"
        bulanan = (ds[nama].load() - 273.15).astype("float32")
    # Perluasan ke tepi darat hanya untuk klimatologi (daratannya ditutup masker NRT saat
    # anomali dihitung). Rata-rata tahunan dan tren memakai data asli agar darat tetap kosong.
    pilih = _isi_tepi(bulanan.sel(time=slice(f"{AWAL}-01-01", f"{AKHIR}-12-31")))
    klim = pilih.groupby("time.month").mean("time")
    keluar = [_tulis(klim.rename("sst"), "sst_climatology.nc", f"{AWAL}–{AKHIR}",
                     f"ERA5 monthly means sea_surface_temperature ({pilih.sizes['time']} bulan)")]

    tahunan = bulanan.groupby("time.year").mean("time").rename(year="tahun")
    jumlah = bulanan.groupby("time.year").count("time").rename(year="tahun").max(("lat", "lon"))
    tahunan = tahunan.sel(tahun=jumlah["tahun"][jumlah == 12])          # hanya tahun 12 bulan penuh
    th = tahunan["tahun"].values
    ds_tahunan = tahunan.rename("nilai").to_dataset()
    ds_tahunan.attrs.update(sumber="ERA5 monthly means sea_surface_temperature", periode=f"{th.min()}–{th.max()}")
    lokasi.simpan_netcdf(ds_tahunan, lokasi.klim_dir() / "sst_tahunan.nc")
    keluar.append(lokasi.klim_dir() / "sst_tahunan.nc")

    tren = hitung.tren_per_dekade(tahunan)
    keluar.append(_tulis(tren.rename("trend"), "sst_trend.nc", f"{th.min()}–{th.max()}",
                         "Tren linier rata-rata tahunan ERA5 SST, °C/dekade"))
    return keluar


def chl(sementara_dir: Path | None = None) -> Path:
    import copernicusmarine
    lon_min, lon_max, lat_min, lat_max = kf.DOMAIN_TAMPIL
    jumlah = hitung_sel = None
    koordinat = None
    with tempfile.TemporaryDirectory(dir=sementara_dir) as tmp:
        for tahun in range(AWAL_CHL, AKHIR + 1):
            berkas = Path(tmp) / f"chl_{tahun}.nc"
            copernicusmarine.subset(
                dataset_id=DATASET_CHL_BULANAN, variables=["CHL"],
                minimum_longitude=lon_min, maximum_longitude=lon_max,
                minimum_latitude=lat_min, maximum_latitude=lat_max,
                start_datetime=f"{tahun}-01-01T00:00:00", end_datetime=f"{tahun}-12-31T23:59:59",
                output_directory=tmp, output_filename=berkas.name, overwrite=True, disable_progress_bar=True,
            )
            with xr.open_dataset(berkas) as ds:
                da = _waktu(ds)["CHL"].load()
            bulan = da["time.month"].values
            nilai = da.values.astype("float64")
            if jumlah is None:
                jumlah = np.zeros((12,) + nilai.shape[1:])
                hitung_sel = np.zeros((12,) + nilai.shape[1:])
                koordinat = (da.lat.values, da.lon.values)
            for i, m in enumerate(bulan):
                ok = np.isfinite(nilai[i])
                jumlah[m - 1][ok] += nilai[i][ok]
                hitung_sel[m - 1][ok] += 1
            berkas.unlink()
            log.warning("klimatologi CHL: tahun %s selesai", tahun)
    with np.errstate(invalid="ignore", divide="ignore"):
        rata = np.where(hitung_sel >= 5, jumlah / hitung_sel, np.nan).astype("float32")   # min 5 tahun valid
    lat, lon = koordinat
    klim = xr.DataArray(rata, dims=("month", "lat", "lon"), coords={"month": np.arange(1, 13), "lat": lat, "lon": lon})
    return _tulis(klim.rename("CHL"), "chl_climatology.nc", f"{AWAL_CHL}–{AKHIR}",
                  f"GlobColour MY bulanan 4 km ({DATASET_CHL_BULANAN}), rata-rata aritmetika")


def _tulis(da: xr.DataArray, nama: str, periode: str, sumber: str) -> Path:
    ds = da.to_dataset()
    ds.attrs.update(periode=periode, sumber=sumber, standar="WMO 1991–2020 (keputusan K6)")
    tujuan = lokasi.klim_dir() / nama
    lokasi.simpan_netcdf(ds, tujuan, {da.name: {"zlib": True, "complevel": 4}})
    log.warning("ditulis %s (%s)", tujuan, periode)
    return tujuan
