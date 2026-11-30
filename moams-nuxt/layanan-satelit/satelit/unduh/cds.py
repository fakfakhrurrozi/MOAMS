"""Copernicus Climate Data Store (OLR ERA5).

Kredensial dari environment CDSAPI_URL / CDSAPI_KEY (OP-05). Dataset harian
turunan ERA5 dipakai agar tidak mengunduh 24 jam × setahun (N-03). Konversi
satuannya wajib divalidasi dulu (PR-17).
"""
from __future__ import annotations

import os
import shutil
import zipfile
from datetime import date, timedelta
from pathlib import Path

from .. import konfigurasi as kf
from .. import waktu
from ..jenis import Sumber
from . import DataBelumTersedia, KredensialDitolak

_TANDA_BELUM = ("no data", "not available", "none of the data", "outside the available", "invalid date")


def tanggal_terakhir(sumber: Sumber) -> date:
    # CDS tidak menyediakan cara murah membaca tanggal terakhir; perkiraan dari
    # latensi ERA5T. Tanggal yang belum terbit ditolak server → DataBelumTersedia.
    return waktu.hari_ini() - timedelta(days=sumber.latensi_hari)


def unduh(sumber: Sumber, t: date, tujuan: Path) -> None:
    import cdsapi
    if not os.environ.get("CDSAPI_KEY"):
        raise KredensialDitolak("CDSAPI_KEY belum diisi")
    lon_min, lon_max, lat_min, lat_max = kf.DOMAIN_UNDUH
    permintaan = {
        "product_type": "reanalysis",
        "variable": list(sumber.variabel),
        "year": f"{t.year}",
        "month": [f"{t.month:02d}"],
        "day": [f"{t.day:02d}"],
        "daily_statistic": "daily_mean",
        "time_zone": "utc+00:00",
        "frequency": "1_hourly",
        "area": [lat_max, lon_min, lat_min, lon_max],
    }
    sementara = tujuan.with_name(tujuan.name + ".unduh")
    try:
        cdsapi.Client(quiet=True, progress=False).retrieve(sumber.dataset, permintaan, str(sementara))
    except Exception as e:  # noqa: BLE001
        teks = str(e).lower()
        if "401" in teks or "unauthori" in teks or "licence" in teks or "license" in teks:
            raise KredensialDitolak("Kredensial atau lisensi CDS ditolak") from e
        if any(tanda in teks for tanda in _TANDA_BELUM):
            raise DataBelumTersedia(str(t)) from e
        raise
    if zipfile.is_zipfile(sementara):
        with zipfile.ZipFile(sementara) as z:
            nama = next(n for n in z.namelist() if n.endswith(".nc"))
            with z.open(nama) as src, open(tujuan, "wb") as dst:
                shutil.copyfileobj(src, dst)
        sementara.unlink()
    else:
        os.replace(sementara, tujuan)
