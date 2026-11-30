"""Copernicus Marine Toolbox v2.

Kredensial dibaca toolbox dari environment COPERNICUSMARINE_SERVICE_USERNAME /
COPERNICUSMARINE_SERVICE_PASSWORD (OP-05) dan tidak pernah dicatat.
"""
from __future__ import annotations

import os
from datetime import date
from functools import lru_cache
from pathlib import Path
import time

import pandas as pd

from .. import konfigurasi as kf
from ..jenis import Sumber
from . import DataBelumTersedia, KredensialDitolak


def _periksa_kredensial(e: Exception) -> None:
    nama = type(e).__name__
    if "Credentials" in nama or "Username" in nama or "Authentication" in nama or "401" in str(e):
        raise KredensialDitolak("Kredensial Copernicus Marine ditolak") from e


@lru_cache(maxsize=16)
def _rentang_cache(dataset: str, variabel: str, jam: int) -> tuple[date, date]:
    import copernicusmarine
    try:
        ds = copernicusmarine.open_dataset(
            dataset_id=dataset, variables=[variabel],
            minimum_longitude=110.0, maximum_longitude=110.5,
            minimum_latitude=-5.0, maximum_latitude=-4.5,
        )
    except Exception as e:  # noqa: BLE001
        _periksa_kredensial(e)
        raise
    waktu = ds["time"].values
    return pd.Timestamp(waktu[0]).date(), pd.Timestamp(waktu[-1]).date()


def _rentang(dataset: str, variabel: str) -> tuple[date, date]:
    # Cache 1 jam (PL-10): kunci jam membuat cache kedaluwarsa tiap jam.
    return _rentang_cache(dataset, variabel, int(time.time() // 3600))


def tanggal_terakhir(sumber: Sumber) -> date:
    return _rentang(sumber.dataset, sumber.variabel[0])[1]


def pilih_dataset(sumber: Sumber, t: date) -> str:
    """Dataset NRT; tanggal sebelum jendela NRT diambil dari dataset cadangan (MY)."""
    awal, akhir = _rentang(sumber.dataset, sumber.variabel[0])
    if t > akhir:
        raise DataBelumTersedia(str(t))
    if t >= awal or not sumber.dataset_cadangan:
        return sumber.dataset
    awal_c, akhir_c = _rentang(sumber.dataset_cadangan, sumber.variabel[0])
    if not (awal_c <= t <= akhir_c):
        raise DataBelumTersedia(f"{t} di luar NRT dan cadangan")
    return sumber.dataset_cadangan


def unduh(sumber: Sumber, t: date, tujuan: Path) -> None:
    import copernicusmarine
    dataset = pilih_dataset(sumber, t)
    lon_min, lon_max, lat_min, lat_max = kf.DOMAIN_UNDUH
    # Toolbox selalu menambahkan ".nc" bila nama berkas tidak berakhiran .nc
    # (teruji: "x.nc.part" menjadi "x.nc.part.nc"), jadi tulis ke nama .nc lalu rename.
    sementara = tujuan.with_name(tujuan.name + ".nc")
    try:
        copernicusmarine.subset(
            dataset_id=dataset,
            variables=list(sumber.variabel),
            minimum_longitude=lon_min, maximum_longitude=lon_max,
            minimum_latitude=lat_min, maximum_latitude=lat_max,
            start_datetime=f"{t:%Y-%m-%d}T00:00:00",
            end_datetime=f"{t:%Y-%m-%d}T23:59:59",
            output_directory=str(sementara.parent),
            output_filename=sementara.name,
            overwrite=True,
            disable_progress_bar=True,
        )
    except Exception as e:  # noqa: BLE001
        sementara.unlink(missing_ok=True)
        _periksa_kredensial(e)
        raise
    if not sementara.exists():
        raise DataBelumTersedia(str(t))
    os.replace(sementara, tujuan)
