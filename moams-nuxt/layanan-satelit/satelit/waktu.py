"""Tanggal dan nama bulan. Semua tanggal data dalam UTC (PL-24)."""
from __future__ import annotations

import calendar
import os
from datetime import date, datetime, timedelta, timezone

BULAN_EN = ["January", "February", "March", "April", "May", "June",
            "July", "August", "September", "October", "November", "December"]
BULAN_SINGKAT = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]


def sekarang_utc() -> datetime:
    return datetime.now(timezone.utc)


def iso_utc(dt: datetime | None = None) -> str:
    return (dt or sekarang_utc()).astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def hari_ini() -> date:
    """Tanggal UTC hari ini. SATELIT_HARI_INI (YYYY-MM-DD) menggantinya untuk uji."""
    paksa = os.environ.get("SATELIT_HARI_INI")
    return urai_tanggal(paksa) if paksa else sekarang_utc().date()


def urai_tanggal(teks: str) -> date:
    return datetime.strptime(teks, "%Y-%m-%d").date()


def urai_bulan(teks: str) -> tuple[int, int]:
    d = datetime.strptime(teks, "%Y-%m")
    return d.year, d.month


def teks_bulan(tahun: int, bulan: int) -> str:
    return f"{tahun:04d}-{bulan:02d}"


def jumlah_hari(tahun: int, bulan: int) -> int:
    return calendar.monthrange(tahun, bulan)[1]


def bulan_sebelumnya(t: date) -> tuple[int, int]:
    pertama = t.replace(day=1) - timedelta(days=1)
    return pertama.year, pertama.month


def rentang(awal: date, akhir: date):
    t = awal
    while t <= akhir:
        yield t
        t += timedelta(days=1)


def judul_bulan_en(tahun: int, bulan: int) -> str:
    return f"{BULAN_EN[bulan - 1]} {tahun}"


def judul_tanggal_en(t: date) -> str:
    return f"{t.day} {BULAN_EN[t.month - 1]} {t.year}"
