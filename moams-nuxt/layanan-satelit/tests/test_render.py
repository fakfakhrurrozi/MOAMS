"""Uji grid biner, overlay Mercator, colorbar, vektor (PRD 11 §3.1)."""
import gzip
import io
import json

import numpy as np
import pytest
import xarray as xr
from PIL import Image

from satelit import konfigurasi as kf
from satelit.jenis import Skala, Vektor
from satelit.render import colorbar, grid, overlay, vektor

DOMAIN = kf.DOMAIN_TAMPIL


def _da(fn, res=0.25):
    lat = np.arange(-12 + res / 2, 10, res)
    lon = np.arange(90 + res / 2, 145, res)
    LON, LAT = np.meshgrid(lon, lat)
    return xr.DataArray(fn(LON, LAT), dims=("lat", "lon"), coords={"lat": lat, "lon": lon})


def test_grid_roundtrip_presisi_header_nodata():
    da = _da(lambda lon, lat: 28 + np.sin(lon / 5) + lat / 10)
    da[3, 4] = np.nan
    data = grid.encode(da, 0.25, 0.01)
    mentah = gzip.decompress(data)
    assert mentah[:4] == b"MSG1" and len(mentah) == 36 + 2 * da.size
    kepala, nilai = grid.decode(data)
    assert (kepala["nx"], kepala["ny"]) == (da.sizes["lon"], da.sizes["lat"])
    assert kepala["lat0"] == pytest.approx(float(da.lat[-1]))       # baris 0 = utara
    asli = da.values[::-1]
    assert np.isnan(nilai[da.sizes["lat"] - 1 - 3, 4])
    ok = np.isfinite(asli)
    assert np.nanmax(np.abs(nilai[ok] - asli[ok])) <= 0.01 / 2 + 1e-6   # DF-12


def test_grid_log10_chl_dan_lookup():
    da = _da(lambda lon, lat: 10 ** (-1 + (lon - 90) / 55 * 2))       # 0,1 .. 10 mg/m³
    kepala, nilai = grid.decode(grid.encode(da, 0.25, 0.001, log10=True))
    assert kepala["log10"] is True
    v = grid.nilai_di(kepala, nilai, lat=float(da.lat[10]), lon=float(da.lon[100]))
    assert v == pytest.approx(float(da.values[10, 100]), rel=0.003)
    assert grid.nilai_di(kepala, nilai, lat=50, lon=100) is None


def test_grid_diturunkan_ke_resolusi_tujuan():
    da = _da(lambda lon, lat: lat, res=0.05)
    kepala, _ = grid.decode(grid.encode(da, 0.1, 0.01))
    assert kepala["dlon"] == pytest.approx(0.1, abs=1e-6)
    assert kepala["nx"] == da.sizes["lon"] // 2


def test_overlay_baris_mercator_sejajar_lintang():
    """Medan nilai = lintang: hasil sampel tiap baris piksel harus sama dengan lintang pusat
    baris itu menurut proyeksi Mercator, sehingga overlay pas dengan peta dasar (AC-09)."""
    da = _da(lambda lon, lat: lat)
    lebar, tinggi = overlay.ukuran(da, DOMAIN)
    lon_px, lat_px = overlay.koordinat_piksel(lebar, tinggi, DOMAIN)
    hasil = overlay.sampel(da, lon_px, lat_px)
    dalam = (lat_px > float(da.lat[0])) & (lat_px < float(da.lat[-1]))
    np.testing.assert_allclose(hasil[dalam, lebar // 2], lat_px[dalam], atol=1e-9)
    assert lat_px[0] > lat_px[-1]                                  # baris 0 di utara
    # Baris Mercator rata dalam y: jarak antarbaris dalam derajat lintang lebih kecil
    # di 10° LU daripada di ekuator (dlat = dy·cos φ), jadi bukan grid lintang linier.
    ekuator = int(np.argmin(np.abs(lat_px)))
    assert abs(lat_px[0] - lat_px[1]) < abs(lat_px[ekuator] - lat_px[ekuator + 1])
    da_lon = _da(lambda lon, lat: lon)
    np.testing.assert_allclose(overlay.sampel(da_lon, lon_px, lat_px)[tinggi // 2, 5:-5], lon_px[5:-5], atol=1e-9)


def test_overlay_png_transparan_di_nan_dan_warna_ujung():
    skala = Skala("thermal", 24, 32, (24, 32))
    da = _da(lambda lon, lat: np.where(lon < 100, np.nan, np.where(lon > 140, 40.0, 20.0)))
    img = Image.open(io.BytesIO(overlay.buat(da, skala, DOMAIN)))
    assert img.mode == "RGBA"
    arr = np.array(img)
    assert arr[arr.shape[0] // 2, 2, 3] == 0                       # NaN → transparan
    warna = colorbar.sampel_warna(skala)
    kanan = arr[arr.shape[0] // 2, -3, :3]
    kiri = arr[arr.shape[0] // 2, arr.shape[1] // 2, :3]
    hex_rgb = lambda h: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)])
    assert np.abs(kanan.astype(int) - hex_rgb(warna[-1])).max() <= 1   # > vmax → warna ujung atas
    assert np.abs(kiri.astype(int) - hex_rgb(warna[0])).max() <= 1     # < vmin → warna ujung bawah


def test_colorbar_manifest_256_warna():
    m = colorbar.ke_manifest(kf.produk("chl").skala)
    assert len(m["warna"]) == 256 and m["log"] is True and m["ticks"][0] == 0.05


def test_vektor_dijarangkan_dan_lewati_nan():
    ds = xr.Dataset({"u": _da(lambda lon, lat: lon * 0 + 0.1), "v": _da(lambda lon, lat: lat * 0 - 0.2)})
    ds["u"][0, 0] = np.nan
    isi = json.loads(gzip.decompress(vektor.buat(ds, Vektor("u", "v", jarang_peta=4))))
    assert isi["referensi"] == 0.3 and isi["satuan"] == "m/s"
    assert isi["jarak"] == pytest.approx(1.0)
    jumlah = len(range(0, ds.sizes["lat"], 4)) * len(range(0, ds.sizes["lon"], 4)) - 1
    assert len(isi["titik"]) == jumlah
    assert isi["titik"][0][2:] == [0.1, -0.2]


def test_overlay_dan_grid_tutup_darat(lingkungan):
    """Data kasar yang meluber ke darat (klimatologi ERA5) ditutup masker Natural Earth."""
    da = _da(lambda lon, lat: lon * 0 + 28.0)              # nilai di mana-mana, termasuk darat
    from satelit.render import darat
    lebar, tinggi = overlay.ukuran(da, DOMAIN)
    lon_px, lat_px = overlay.koordinat_piksel(lebar, tinggi, DOMAIN)
    m = darat.masker(lon_px, lat_px)
    assert 0.05 < m.mean() < 0.5                            # sebagian domain memang darat
    arr = np.array(Image.open(io.BytesIO(overlay.buat(da, Skala("thermal", 24, 32, (24, 32)), DOMAIN, tutup_darat=True))))
    assert (arr[..., 3][m] == 0).all() and (arr[..., 3][~m] == 255).all()
    kepala, nilai = grid.decode(grid.encode(da, 0.25, 0.01, tutup_darat=True))
    assert grid.nilai_di(kepala, nilai, lat=0.0, lon=114.0) is None          # Kalimantan
    assert grid.nilai_di(kepala, nilai, lat=-5.0, lon=125.0) == pytest.approx(28.0)   # Laut Banda


def test_peta_dasar_geojson(lingkungan):
    from satelit.render import darat
    isi = json.loads(gzip.decompress(darat.geojson()))
    geom = isi["features"][0]["geometry"]
    assert geom["type"] in ("Polygon", "MultiPolygon") and len(json.dumps(geom)) > 1000
