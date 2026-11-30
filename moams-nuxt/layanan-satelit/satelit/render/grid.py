"""Grid nilai biner `*.grid.bin.gz` untuk nilai saat kursor diarahkan (PRD 05 §4).

Tata letak little-endian setelah dekompresi:
  magic char[4] "MSG1", nx u16, ny u16, lon0 f32, lat0 f32, dlon f32, dlat f32,
  scale f32, offset f32, nodata i16, log10 u8, cadangan u8, data i16[ny*nx]
Baris 0 = utara, kolom 0 = barat. nilai = raw*scale + offset (lalu 10**nilai bila log10).
"""
from __future__ import annotations

import gzip
import struct

import numpy as np
import xarray as xr

MAGIC = b"MSG1"
HEADER = struct.Struct("<4sHHffffffhBB")   # 36 byte
NODATA = -32768
assert HEADER.size == 36


def turunkan(da: xr.DataArray, resolusi: float) -> xr.DataArray:
    """Rata-rata blok ke resolusi grid (PR-11). Grid yang sudah kasar dibiarkan."""
    dlon = abs(float(da.lon[1] - da.lon[0]))
    faktor = max(1, int(round(resolusi / dlon)))
    if faktor == 1:
        return da
    return da.coarsen(lat=faktor, lon=faktor, boundary="trim").mean(skipna=True)


def encode(da: xr.DataArray, resolusi: float, presisi: float, log10: bool = False, tutup_darat: bool = False) -> bytes:
    da = turunkan(da, resolusi)
    if tutup_darat:
        from . import darat
        da = da.where(~darat.masker(da.lon.values, da.lat.values))
    nilai = da.values.astype("float64")
    if log10:
        with np.errstate(divide="ignore", invalid="ignore"):
            nilai = np.where(nilai > 0, np.log10(nilai), np.nan)
    nilai = nilai[::-1, :]                    # utara → selatan
    lat = da.lat.values[::-1]
    lon = da.lon.values
    ok = np.isfinite(nilai)
    if ok.any():
        lo, hi = float(nilai[ok].min()), float(nilai[ok].max())
    else:
        lo = hi = 0.0
    offset = (lo + hi) / 2
    scale = max(presisi, (hi - lo) / 65000.0)
    raw = np.full(nilai.shape, NODATA, dtype="<i2")
    raw[ok] = np.clip(np.rint((nilai[ok] - offset) / scale), -32767, 32767).astype("<i2")
    kepala = HEADER.pack(MAGIC, lon.size, lat.size, float(lon[0]), float(lat[0]),
                         abs(float(lon[1] - lon[0])), abs(float(lat[1] - lat[0])),
                         scale, offset, NODATA, 1 if log10 else 0, 0)
    return gzip.compress(kepala + raw.tobytes(), compresslevel=9, mtime=0)


def decode(data: bytes) -> tuple[dict, np.ndarray]:
    """Kebalikan encode (untuk uji dan pemeriksaan). Mengembalikan nilai fisik."""
    mentah = gzip.decompress(data)
    magic, nx, ny, lon0, lat0, dlon, dlat, scale, offset, nodata, log10, _ = HEADER.unpack_from(mentah)
    if magic != MAGIC:
        raise ValueError("Bukan berkas grid MSG1")
    raw = np.frombuffer(mentah, dtype="<i2", offset=HEADER.size).reshape(ny, nx)
    nilai = raw.astype("float64") * scale + offset
    nilai[raw == nodata] = np.nan
    if log10:
        nilai = 10 ** nilai
    kepala = dict(nx=nx, ny=ny, lon0=lon0, lat0=lat0, dlon=dlon, dlat=dlat,
                  scale=scale, offset=offset, nodata=nodata, log10=bool(log10))
    return kepala, nilai


def nilai_di(kepala: dict, nilai: np.ndarray, lat: float, lon: float) -> float | None:
    """Rumus lookup DF-15 (sama dengan frontend)."""
    i = int(round((kepala["lat0"] - lat) / kepala["dlat"]))
    j = int(round((lon - kepala["lon0"]) / kepala["dlon"]))
    if not (0 <= i < kepala["ny"] and 0 <= j < kepala["nx"]):
        return None
    v = nilai[i, j]
    return None if not np.isfinite(v) else float(v)
