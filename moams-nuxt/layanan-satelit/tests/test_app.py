"""Uji API layanan (PRD 06 §1)."""
import time

import pytest
from fastapi.testclient import TestClient


@pytest.fixture
def klien(dengan_klim, monkeypatch):
    monkeypatch.setenv("SATELIT_PRODUK_AKTIF", "sst,sla")
    import app as modul
    modul._berjalan = None
    return TestClient(modul.app), modul


def _tunggu(klien, batas=120):
    akhir = time.time() + batas
    while time.time() < akhir:
        if klien.get("/status").json()["job_berjalan"] is None:
            return
        time.sleep(0.3)
    raise AssertionError("job tidak selesai")


def test_kesehatan_tanpa_rahasia(klien, monkeypatch):
    c, _ = klien
    monkeypatch.setenv("COPERNICUSMARINE_SERVICE_PASSWORD", "JanganBocor99")
    monkeypatch.setenv("COPERNICUSMARINE_SERVICE_USERNAME", "akun")
    r = c.get("/kesehatan")
    assert r.status_code == 200
    assert r.json()["kredensial"]["cmems"] is True and r.json()["sumber"] == "sintetis"
    assert "JanganBocor99" not in r.text and "akun" not in r.text


def test_validasi_permintaan(klien):
    c, _ = klien
    assert c.post("/jalankan", json={"job": "hapus-semua"}).status_code == 400
    assert c.post("/jalankan", json={"job": "harian", "produk": ["xyz"]}).status_code == 400
    assert c.post("/jalankan", json={"job": "harian", "tanggal": "10-11-2026"}).status_code == 422
    assert c.post("/jalankan", json={"job": "bulanan", "tanggal": "2026-11-10"}).status_code == 400
    assert c.post("/jalankan", json={"job": "harian", "tanggal": "2020-01-01"}).status_code == 400


def test_jalankan_202_lalu_409_lalu_selesai(klien):
    c, modul = klien
    r = c.post("/jalankan", json={"job": "harian", "pemicu": "manual:uji"})
    assert r.status_code == 202
    run_id = r.json()["run_id"]
    kedua = c.post("/jalankan", json={"job": "bulanan"})
    if modul._berjalan is not None:                 # job pertama masih berjalan
        assert kedua.status_code == 409 and kedua.json()["run_id"] == run_id
    _tunggu(c)
    detail = c.get(f"/run/{run_id}").json()
    assert {b["produk"] for b in detail["produk"]} == {"sst", "sla"}
    assert all(b["pemicu"] == "manual:uji" and b["hasil"] == "sukses" for b in detail["produk"])
    assert c.get("/run/tidak-ada").status_code == 404
    assert c.get("/status").json()["terakhir"][0]["run_id"] == run_id
