"""Sampel colormap untuk manifest (DF-07): frontend menggambar colorbar dari sini."""
from __future__ import annotations

import numpy as np
from matplotlib import colors

from ..jenis import Skala
from . import gaya


def sampel_warna(skala: Skala, n: int = 256) -> list[str]:
    cm = gaya.cmap(skala.cmap)
    return [colors.to_hex(c) for c in cm(np.linspace(0, 1, n))]


def ke_manifest(skala: Skala | None) -> dict | None:
    if skala is None:
        return None
    return {
        "cmap": skala.cmap,
        "vmin": skala.vmin,
        "vmax": skala.vmax,
        "log": skala.log,
        "ticks": list(skala.ticks),
        "satuan": skala.satuan,
        "label_kiri": skala.label_kiri,
        "label_kanan": skala.label_kanan,
        "warna": sampel_warna(skala),
    }
