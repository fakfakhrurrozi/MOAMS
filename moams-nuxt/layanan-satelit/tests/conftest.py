"""Lingkungan uji: data sintetis resolusi kasar di folder sementara (tanpa jaringan)."""
from __future__ import annotations

import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


@pytest.fixture
def lingkungan(tmp_path, monkeypatch):
    env = {
        "SATELIT_DATA_DIR": str(tmp_path / "data"),
        "SATELIT_SUMBER": "sintetis",
        "SATELIT_SINTETIS_RES": "1.0",
        "SATELIT_RESOLUSI_PANTAI": "110m",
        "SATELIT_HARI_INI": "2026-11-11",
        "SATELIT_JEDA_ULANG": "0,0",
        "SATELIT_DPI_RESMI": "40",
        "SATELIT_PNG_HARIAN": "false",
        "SATELIT_HARI_MUNDUR_MAKS": "3",
        "SATELIT_LOG_LEVEL": "WARNING",
    }
    for k, v in env.items():
        monkeypatch.setenv(k, v)
    monkeypatch.delenv("SATELIT_PRODUK_AKTIF", raising=False)
    monkeypatch.delenv("SATELIT_SINTETIS_HILANG", raising=False)
    return tmp_path / "data"


@pytest.fixture
def dengan_klim(lingkungan):
    from satelit import konfigurasi as kf
    from satelit import lokasi
    from satelit.unduh import sintetis
    for k in ("sst", "chl", "olr"):
        p = kf.produk(k)
        sintetis.buat_klimatologi(p, lokasi.klim_dir())
    sintetis.buat_tren(kf.produk("sst"), lokasi.klim_dir())
    return lingkungan
