"""Vektor arus geostrofik untuk lapisan panah Leaflet (PRD 05 §5)."""
from __future__ import annotations

import gzip
import json

import numpy as np
import xarray as xr

from ..jenis import Vektor


def buat(ds: xr.Dataset, v: Vektor) -> bytes:
    u = ds["u"].values[:: v.jarang_peta, :: v.jarang_peta]
    w = ds["v"].values[:: v.jarang_peta, :: v.jarang_peta]
    lat = ds.lat.values[:: v.jarang_peta]
    lon = ds.lon.values[:: v.jarang_peta]
    titik = []
    for i, la in enumerate(lat):
        for j, lo in enumerate(lon):
            if np.isfinite(u[i, j]) and np.isfinite(w[i, j]):
                titik.append([round(float(lo), 3), round(float(la), 3),
                              round(float(u[i, j]), 3), round(float(w[i, j]), 3)])
    jarak = abs(float(ds.lon[1] - ds.lon[0])) * v.jarang_peta
    isi = {"jarak": round(jarak, 4), "referensi": v.referensi, "satuan": "m/s", "titik": titik}
    return gzip.compress(json.dumps(isi, separators=(",", ":")).encode(), compresslevel=9, mtime=0)
