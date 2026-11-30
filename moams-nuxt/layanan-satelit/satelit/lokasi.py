"""Nama dan lokasi berkas di folder bersama (PRD 05 §1) + penulisan atomik (DF-05)."""
from __future__ import annotations

import gzip
import json
import os
from datetime import date
from pathlib import Path

from . import konfigurasi as kf


def akar() -> Path:
    return kf.data_dir()


def manifest() -> Path:
    return akar() / "manifest.json"


def runs_dir() -> Path:
    return akar() / "runs"


def klim_dir() -> Path:
    return akar() / "klimatologi"


def kerja_harian(p: str, t: date) -> Path:
    return akar() / "kerja" / p / "harian" / f"{t:%Y%m%d}.nc"


def kerja_harian_dir(p: str) -> Path:
    return akar() / "kerja" / p / "harian"


def raw(kunci: str, t: date) -> Path:
    return akar() / "raw" / kunci / f"{t:%Y%m%d}.nc"


def produk_dir(p: str) -> Path:
    return akar() / "produk" / p


def harian(p: str, t: date, jenis: str) -> Path:
    return produk_dir(p) / "harian" / f"{t:%Y}" / f"{t:%m}" / f"{p}_{t:%Y%m%d}.{jenis}"


def bulanan(p: str, tahun: int, bulan: int, jenis: str) -> Path:
    return produk_dir(p) / "bulanan" / f"{tahun:04d}" / f"{p}_{tahun:04d}_{bulan:02d}.{jenis}"


def anomali(p: str, tahun: int, bulan: int, jenis: str) -> Path:
    return produk_dir(p) / "anomali" / f"{tahun:04d}" / f"{p}a_{tahun:04d}_{bulan:02d}.{jenis}"


def klimatologi(p: str, bulan: int, jenis: str) -> Path:
    return produk_dir(p) / "klimatologi" / f"{p}_klim_{bulan:02d}.{jenis}"


def klim_siklus(p: str) -> Path:
    return produk_dir(p) / "klimatologi" / f"{p}_klim_siklus.png"


def tren(p: str, jenis: str) -> Path:
    return produk_dir(p) / "tren" / f"{p}_tren.{jenis}"


def ts_harian(p: str, tahun: int) -> Path:
    return produk_dir(p) / "timeseries" / f"{p}_harian_{tahun:04d}.json"


def ts_bulanan(p: str) -> Path:
    return produk_dir(p) / "timeseries" / f"{p}_bulanan.json"


def grafik_harian(p: str, tahun: int, bulan: int) -> Path:
    return produk_dir(p) / "grafik" / f"{p}_harian_{tahun:04d}_{bulan:02d}.png"


def peta_dasar() -> Path:
    return akar() / "produk" / "_dasar" / "darat.json.gz"


def status_bulan(p: str) -> Path:
    return produk_dir(p) / "status-bulan.json"


# --------------------------------------------------------------- tulis atomik

def _tmp(tujuan: Path) -> Path:
    return tujuan.with_name(tujuan.name + ".tmp")


def siapkan(tujuan: Path) -> Path:
    """Buat folder induk dan kembalikan path sementara untuk ditulis."""
    tujuan.parent.mkdir(parents=True, exist_ok=True)
    return _tmp(tujuan)


def selesaikan(tmp: Path, tujuan: Path) -> None:
    os.replace(tmp, tujuan)


def tulis_bytes(tujuan: Path, data: bytes) -> None:
    tmp = siapkan(tujuan)
    tmp.write_bytes(data)
    selesaikan(tmp, tujuan)


def tulis_json(tujuan: Path, isi, gz: bool = False) -> None:
    teks = json.dumps(isi, ensure_ascii=False, separators=(",", ":") if gz else None,
                      indent=None if gz else 1)
    data = teks.encode("utf-8")
    tulis_bytes(tujuan, gzip.compress(data, mtime=0) if gz else data)


def baca_json(path: Path, bawaan=None):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return bawaan


def simpan_figure(fig, tujuan: Path, dpi: int) -> None:
    tmp = siapkan(tujuan)
    fig.savefig(tmp, dpi=dpi, bbox_inches="tight", format="png")
    selesaikan(tmp, tujuan)


def simpan_netcdf(ds, tujuan: Path, encoding: dict | None = None) -> None:
    tmp = siapkan(tujuan)
    ds.to_netcdf(tmp, encoding=encoding, engine="netcdf4")
    selesaikan(tmp, tujuan)
