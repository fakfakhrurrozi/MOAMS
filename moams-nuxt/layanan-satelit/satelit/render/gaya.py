"""Satu-satunya tempat gaya visual didefinisikan (PL-02)."""
from __future__ import annotations

import cmocean  # noqa: F401 — mendaftarkan colormap cmo.*
import matplotlib
import numpy as np
from matplotlib import colors

from ..jenis import Produk, Skala

WARNA_DARAT = "#eeeeee"
WARNA_PANTAI = "black"
LEBAR_PANTAI = 0.8
UKURAN_PETA = (13, 6)
POSISI_PETA = [0.05, 0.22, 0.90, 0.65]          # PR-07 (gaya 06_NRT)
POSISI_COLORBAR = [0.25, 0.12, 0.5, 0.035]
DIBUAT_OLEH = "Created by Direktorat Meteorologi Maritim"
MERAH_MAKS = "#FF3B30"
ORANYE_MIN = "#FF9F1C"
BIRU_NEGATIF = "#007AFF"

matplotlib.rcParams.update({
    "font.family": "DejaVu Sans",
    "font.size": 11,
    "axes.titlesize": 14,
    "axes.labelsize": 11,
})


def cmap(nama: str):
    import cmocean.cm as cmo
    if hasattr(cmo, nama):
        return getattr(cmo, nama)
    return matplotlib.colormaps[nama]


def norm(skala: Skala):
    if skala.log:
        return colors.LogNorm(vmin=skala.vmin, vmax=skala.vmax)
    return colors.Normalize(vmin=skala.vmin, vmax=skala.vmax)


def levels(skala: Skala) -> np.ndarray:
    """60 level linier (PR-10), level tetap bila `langkah`, logaritmik untuk CHL."""
    if skala.log:
        return np.logspace(np.log10(skala.vmin), np.log10(skala.vmax), 60)
    if skala.langkah:
        return np.arange(skala.vmin, skala.vmax + skala.langkah / 2, skala.langkah)
    return np.linspace(skala.vmin, skala.vmax, 60)


def label_satuan(p: Produk, skala: Skala) -> str:
    return skala.satuan or p.satuan


def footnote(p: Produk) -> str:
    sumber = p.sumber.label.split(" — ")[0]
    if p.sumber.jenis == "sintetis":
        return "DATA SINTETIS UNTUK PENGUJIAN — BUKAN DATA OBSERVASI\n" + DIBUAT_OLEH
    return f"Data: {sumber} ({p.sumber.keterangan_nrt})\n{DIBUAT_OLEH}"
