"""Pengunduh data sumber (PL-10..PL-13).

Setiap sumber menyediakan `tanggal_terakhir(sumber)` dan `unduh(sumber, t, tujuan)`.
Unduhan ditulis ke `<tujuan>.part` lalu di-rename (PL-12). Kegagalan jaringan
diulang dua kali dengan jeda (PL-13).
"""
from __future__ import annotations

import logging
import os
import time
from datetime import date
from pathlib import Path

from .. import konfigurasi as kf
from ..jenis import Sumber

log = logging.getLogger("satelit.unduh")


class DataBelumTersedia(Exception):
    """Tanggal belum terbit di sumber — bukan galat (dok. 04 §6)."""


class KredensialDitolak(Exception):
    pass


class GagalUnduh(Exception):
    pass


def _modul(sumber: Sumber):
    jenis = "sintetis" if kf.mode_sumber() == "sintetis" else sumber.jenis
    if jenis == "cmems":
        from . import cmems as m
    elif jenis == "cds":
        from . import cds as m
    elif jenis == "sintetis":
        from . import sintetis as m
    else:
        raise ValueError(f"Jenis sumber tidak dikenal: {jenis}")
    return m


def _jeda() -> list[float]:
    teks = os.environ.get("SATELIT_JEDA_ULANG", "30,120")
    return [float(x) for x in teks.split(",") if x.strip()]


def tanggal_terakhir(sumber: Sumber) -> date:
    return _modul(sumber).tanggal_terakhir(sumber)


def unduh(sumber: Sumber, t: date, tujuan: Path) -> Path:
    if tujuan.exists():
        return tujuan
    tujuan.parent.mkdir(parents=True, exist_ok=True)
    part = tujuan.with_name(tujuan.name + ".part")
    modul = _modul(sumber)
    jeda = _jeda()
    for percobaan in range(len(jeda) + 1):
        try:
            part.unlink(missing_ok=True)
            modul.unduh(sumber, t, part)
            os.replace(part, tujuan)
            return tujuan
        except (DataBelumTersedia, KredensialDitolak):
            part.unlink(missing_ok=True)
            raise
        except Exception as e:  # noqa: BLE001 — galat jaringan/sumber diulang
            part.unlink(missing_ok=True)
            if percobaan >= len(jeda):
                raise GagalUnduh(f"Unduh {sumber.dataset} {t} gagal: {type(e).__name__}") from e
            log.warning("unduh %s %s gagal (%s), ulang dalam %ss", sumber.dataset, t, type(e).__name__,
                        jeda[percobaan])
            time.sleep(jeda[percobaan])
    raise GagalUnduh("tidak terjangkau")


def bersihkan_part(akar: Path) -> int:
    """Hapus sisa `.part` dari job yang terputus (PL-12)."""
    n = 0
    for f in [*akar.glob("raw/**/*.part"), *akar.glob("raw/**/*.part.nc"), *akar.glob("raw/**/*.unduh")]:
        f.unlink(missing_ok=True)
        n += 1
    return n
