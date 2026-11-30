"""Fase 0: salin hasil pipeline ke struktur `modis_portal/satellite/<p>/data/` (PRD 04 §4.5).

Nama berkas sama persis dengan portal statis, ditambah `data/tersedia.json`
yang dibaca halaman portal agar tahun/bulan tidak tertulis di kode (T-01).
"""
from __future__ import annotations

import shutil
from pathlib import Path

from .. import lokasi, waktu
from .. import konfigurasi as kf
from . import umum


def _salin(sumber: Path, tujuan: Path) -> bool:
    if not sumber.exists():
        return False
    if tujuan.exists() and tujuan.stat().st_mtime >= sumber.stat().st_mtime \
            and tujuan.stat().st_size == sumber.stat().st_size:
        return False
    tujuan.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(sumber, tujuan)
    return True


def jalankan(keluaran: Path, kode: list[str] | None = None) -> dict[str, int]:
    hasil = {}
    for k in kode or kf.produk_aktif():
        p = kf.produk(k)
        data = Path(keluaran) / "satellite" / k / "data"
        n = 0
        status = umum.baca_status_bulan(p)
        tersedia: dict[str, list[int]] = {}
        for teks in status:
            y, m = waktu.urai_bulan(teks)
            n += _salin(lokasi.bulanan(k, y, m, "png"), data / "nrt" / f"{y}" / f"{k}_{y}_{m:02d}.png")
            n += _salin(lokasi.grafik_harian(k, y, m), data / "timeseries" / "nrt" / f"{k}_{y}_{m:02d}.png")
            if lokasi.bulanan(k, y, m, "png").exists():
                tersedia.setdefault(str(y), []).append(m)
        for m in range(1, 13):
            n += _salin(lokasi.klimatologi(k, m, "png"), data / "climatology" / f"{k}_{waktu.BULAN_SINGKAT[m - 1]}.png")
        n += _salin(lokasi.klim_siklus(k), data / "timeseries" / f"{k}_climatology.png")
        lokasi.tulis_json(data / "tersedia.json", {"tahun": tersedia, "status": status, "diperbarui": waktu.iso_utc()})
        hasil[k] = n
    return hasil
