"""Uji unit perhitungan (PRD 11 §3.1)."""
import numpy as np
import pandas as pd
import pytest
import xarray as xr

from satelit import hitung
from satelit import konfigurasi as kf


def _grid(nilai_fn, lat=np.arange(-12, 10.5, 0.5), lon=np.arange(90, 145.5, 0.5)):
    LON, LAT = np.meshgrid(lon, lat)
    return xr.DataArray(nilai_fn(LON, LAT).astype("float64"), dims=("lat", "lon"), coords={"lat": lat, "lon": lon})


def test_konversi_kelvin_dan_ttr(lingkungan):
    sst = kf.produk("sst")
    assert float(sst.konversi(xr.DataArray(300.15))) == pytest.approx(27.0)
    olr = kf.produk("olr")
    # ttr = −240 W/m² × 3600 s → OLR 240 W/m² (tanda dibalik)
    assert float(olr.konversi(xr.DataArray(-240 * 3600.0))) == pytest.approx(240.0)


def test_seragamkan_koordinat_dan_arah_lintang():
    ds = xr.Dataset({"ttr": (("valid_time", "latitude", "longitude"), np.zeros((1, 3, 2)))},
                    coords={"valid_time": pd.to_datetime(["2026-11-01"]), "latitude": [5, 0, -5],
                            "longitude": [100, 101]})
    hasil = hitung.seragamkan(ds)
    assert set(hasil.dims) == {"time", "lat", "lon"}
    assert list(hasil.lat.values) == [-5, 0, 5]


def test_rata_wilayah_berbobot_cos_lintang_dan_abaikan_nan():
    da = _grid(lambda lon, lat: lat)
    da = da.where(~((da.lon > 110) & (da.lon < 115)))        # "darat" NaN
    v, n = hitung.rata_wilayah(da, berbobot=True)
    lat = da.lat.values
    w = np.cos(np.deg2rad(lat))
    harapan = (lat * w).sum() / w.sum()                      # tiap baris punya jumlah sel valid sama
    assert v == pytest.approx(harapan, abs=1e-9)
    assert n == int(np.isfinite(da.values).sum())
    v_biasa, _ = hitung.rata_wilayah(da, berbobot=False)
    assert v_biasa == pytest.approx(lat.mean(), abs=1e-9)
    assert v != pytest.approx(v_biasa, abs=1e-6)             # bobot berpengaruh (MG-06)


def test_rata_wilayah_kosong():
    da = _grid(lambda lon, lat: lat * np.nan)
    assert hitung.rata_wilayah(da) == (None, 0)


def test_maks_min_lokasi():
    da = _grid(lambda lon, lat: lon + lat)
    mm = hitung.maks_min(da)
    assert mm["maks"]["lon"] == 145 and mm["maks"]["lat"] == 10
    assert mm["min"]["lon"] == 90 and mm["min"]["lat"] == -12


def test_rata_bulanan_idempoten():
    harian = [xr.Dataset({"nilai": _grid(lambda lon, lat, i=i: lat + i * 0.1)}) for i in range(5)]
    a = hitung.rata_bulanan(harian)
    b = hitung.rata_bulanan(list(reversed(harian)))
    np.testing.assert_array_equal(a["nilai"].values, hitung.rata_bulanan(harian)["nilai"].values)
    np.testing.assert_allclose(a["nilai"].values, b["nilai"].values, rtol=1e-6)
    np.testing.assert_allclose(a["nilai"].values, _grid(lambda lon, lat: lat + 0.2).values, atol=1e-5)


def test_anomali_selisih_dan_log():
    klim = _grid(lambda lon, lat: 28 + lat * 0)
    assert np.allclose(hitung.anomali(klim + 1, klim).values, 1.0)
    chl_klim = _grid(lambda lon, lat: 0.3 + lat * 0)
    assert np.allclose(hitung.anomali(chl_klim * 10, chl_klim, log=True).values, 1.0)
    assert np.allclose(hitung.anomali(chl_klim / 10, chl_klim, log=True).values, -1.0)


def test_samakan_grid_interpolasi():
    kasar = _grid(lambda lon, lat: lon * 2.0, lat=np.arange(-12, 11, 1.0), lon=np.arange(90, 146, 1.0))
    halus = _grid(lambda lon, lat: lon * 0)
    hasil = hitung.samakan_grid(kasar, halus)
    assert hasil.shape == halus.shape
    np.testing.assert_allclose(hasil.values, (halus.lon * 2.0).broadcast_like(halus).values, atol=1e-9)


def test_tren_memakai_tahun_dari_data_bukan_urutan():
    tahun = [2000, 2001, 2003, 2004]        # 2002 hilang (MG-05)
    lapis = [_grid(lambda lon, lat, t=t: lat * 0 + 0.02 * t) for t in tahun]
    tahunan = xr.concat(lapis, "tahun").assign_coords(tahun=tahun)
    tren = hitung.tren_per_dekade(tahunan)
    np.testing.assert_allclose(tren.values, 0.2, atol=1e-4)     # 0,02/tahun = 0,2/dekade
