"""Daratan Natural Earth untuk masker overlay/grid dan lapisan peta dasar MOAMS.

Satu sumber geometri (resolusi sama dengan PNG resmi) dipakai untuk:
- menutup piksel overlay dan sel grid di darat (data kasar seperti klimatologi ERA5 0,25°
  tidak lagi "menabrak" daratan);
- `produk/_dasar/darat.json.gz`: GeoJSON daratan yang digambar Leaflet di atas data
  dengan garis pantai tegas.
"""
from __future__ import annotations

import gzip
import json
from functools import lru_cache

import numpy as np

from .. import konfigurasi as kf

MARGIN = 3.0          # derajat di luar domain tampilan, agar tepi peta tetap tertutup


def _kotak() -> list[float]:
    lon_min, lon_max, lat_min, lat_max = kf.DOMAIN_TAMPIL
    return [lon_min - MARGIN, lon_max + MARGIN, lat_min - MARGIN, lat_max + MARGIN]


@lru_cache(maxsize=2)
def geometri(resolusi: str):
    import cartopy.feature as cfeature
    import shapely
    from shapely.geometry import box
    from shapely.ops import unary_union

    k = _kotak()
    fitur = cfeature.NaturalEarthFeature("physical", "land", resolusi)
    geom = unary_union(list(fitur.intersecting_geometries(k))).intersection(box(k[0], k[2], k[1], k[3]))
    shapely.prepare(geom)
    return geom


def masker(lon: np.ndarray, lat: np.ndarray) -> np.ndarray:
    """True di darat untuk grid (lat, lon) — lon & lat 1D pusat sel/piksel."""
    return _masker_cache(tuple(np.round(lon, 6)), tuple(np.round(lat, 6)), kf.resolusi_pantai())


@lru_cache(maxsize=32)
def _masker_cache(lon: tuple, lat: tuple, resolusi: str) -> np.ndarray:
    import shapely
    LON, LAT = np.meshgrid(np.asarray(lon), np.asarray(lat))
    return shapely.contains_xy(geometri(resolusi), LON, LAT)


def geojson(toleransi: float = 0.01) -> bytes:
    """GeoJSON daratan terdomain + margin, disederhanakan (±0,01° ≈ 1 km) lalu di-gzip."""
    import shapely
    geom = shapely.simplify(geometri(kf.resolusi_pantai()), toleransi, preserve_topology=True)
    bentuk = json.loads(shapely.to_geojson(shapely.set_precision(geom, 0.001)))
    isi = {"type": "FeatureCollection", "features": [{"type": "Feature", "properties": {}, "geometry": bentuk}]}
    return gzip.compress(json.dumps(isi, separators=(",", ":")).encode(), compresslevel=9, mtime=0)
