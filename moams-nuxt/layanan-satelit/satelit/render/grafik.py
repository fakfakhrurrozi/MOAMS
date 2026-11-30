"""Grafik time series resmi (PNG untuk unduhan), gaya grafik harian notebook."""
from __future__ import annotations

from pathlib import Path

import matplotlib.dates as mdates
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

from .. import konfigurasi as kf
from .. import lokasi
from ..jenis import Produk
from . import gaya


def _footnote(fig, p: Produk):
    fig.text(0.07, 0.0, gaya.footnote(p), fontsize=9, va="bottom")


def harian_bulan(p: Produk, data: list[dict], klim: float | None, judul_waktu: str, tujuan: Path) -> None:
    """`data`: entri time series harian (t, v) satu bulan."""
    titik = [(pd.Timestamp(d["t"]), d["v"]) for d in data if d.get("v") is not None]
    if not titik:
        return
    tanggal = [t for t, _ in titik]
    nilai = np.array([v for _, v in titik])
    fig, ax = plt.subplots(figsize=(14, 6))
    try:
        fig.subplots_adjust(left=0.07, right=0.97, top=0.85, bottom=0.2)
        if p.bertanda:
            ax.fill_between(tanggal, nilai, 0, where=nilai >= 0, interpolate=True, color=gaya.MERAH_MAKS,
                            alpha=0.35, label="Positive anomaly")
            ax.fill_between(tanggal, nilai, 0, where=nilai <= 0, interpolate=True, color=gaya.BIRU_NEGATIF,
                            alpha=0.35, label="Negative anomaly")
            ax.axhline(0, color="black", linewidth=1.1)
            ax.plot(tanggal, nilai, color="#1C1C1E", linewidth=2.2)
        else:
            lo, hi = float(np.nanmin(nilai)), float(np.nanmax(nilai))
            if klim is not None:
                lo, hi = min(lo, klim), max(hi, klim)
            dasar = lo - ((hi - lo) or 1.0) * 0.2
            ax.fill_between(tanggal, nilai, dasar, color=p.warna_grafik, alpha=0.2)
            ax.plot(tanggal, nilai, color=p.warna_grafik, linewidth=2.2, label=p.kode.upper())
        if klim is not None:
            ax.axhline(klim, color="#00aeef", linestyle="--", linewidth=1.4, label="Climatology")

        i_maks, i_min = int(np.nanargmax(nilai)), int(np.nanargmin(nilai))
        semua = np.append(nilai, klim) if klim is not None else nilai
        bawah, atas = float(np.nanmin(semua)), float(np.nanmax(semua))
        rentang = (atas - bawah) or 1.0
        fmt = f"{{:.{max(p.desimal, 1) + 1}f}} {p.satuan}"
        ax.scatter(tanggal[i_maks], nilai[i_maks], color=gaya.MERAH_MAKS, s=110, zorder=5,
                   edgecolors="black", label="Maximum")
        ax.scatter(tanggal[i_min], nilai[i_min], color=gaya.ORANYE_MIN, s=110, zorder=5,
                   edgecolors="black", label="Minimum")
        ax.annotate(fmt.format(nilai[i_maks]), (tanggal[i_maks], nilai[i_maks] + rentang * 0.06),
                    color=gaya.MERAH_MAKS, ha="center", weight="bold")
        ax.annotate(fmt.format(nilai[i_min]), (tanggal[i_min], nilai[i_min] - rentang * 0.1),
                    color="#E67E22", ha="center", weight="bold")
        ax.set_ylim(bawah - rentang * 0.2, atas + rentang * 0.2)

        ax.xaxis.set_major_formatter(mdates.DateFormatter("%d %b"))
        ax.set_xlabel("Date", weight="bold")
        ax.set_ylabel(f"{p.kode.upper()} ({p.satuan})", weight="bold")
        ax.grid(True, linestyle="--", alpha=0.4)
        ax.legend(loc="upper left", fontsize=9)
        ax.set_title(f"{p.nama_en.split(' &')[0]} DAILY TIME SERIES\nIndonesian Region - {judul_waktu}",
                     loc="left", fontsize=15, weight="bold")
        _footnote(fig, p)
        lokasi.simpan_figure(fig, tujuan, kf.dpi_resmi())
    finally:
        plt.close(fig)


def siklus_klimatologi(p: Produk, nilai: list[float | None], periode: str, tujuan: Path) -> None:
    bulan = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
    y = np.array([np.nan if v is None else v for v in nilai])
    fig, ax = plt.subplots(figsize=(13, 6))
    try:
        fig.subplots_adjust(left=0.07, right=0.97, top=0.85, bottom=0.2)
        ax.plot(bulan, y, color=p.warna_grafik, linewidth=2.4, marker="o")
        ax.fill_between(bulan, y, np.nanmin(y) - (np.nanmax(y) - np.nanmin(y)) * 0.15, color=p.warna_grafik, alpha=0.15)
        ax.set_ylabel(f"{p.kode.upper()} ({p.satuan})", weight="bold")
        ax.grid(True, linestyle="--", alpha=0.4)
        ax.set_title(f"{p.nama_en.split(' &')[0]}\nMonthly Climatology ({periode}) — Indonesian Region",
                     loc="left", fontsize=15, weight="bold")
        _footnote(fig, p)
        lokasi.simpan_figure(fig, tujuan, kf.dpi_resmi())
    finally:
        plt.close(fig)


def tahunan(p: Produk, tahun: list[int], nilai: list[float], tren_dekade: float, tujuan: Path) -> None:
    fig, ax = plt.subplots(figsize=(13, 6))
    try:
        fig.subplots_adjust(left=0.07, right=0.97, top=0.85, bottom=0.2)
        x = np.array(tahun, dtype=float)
        y = np.array(nilai)
        ax.plot(x, y, color=p.warna_grafik, linewidth=2, marker="o")
        coef = np.polyfit(x, y, 1)
        ax.plot(x, np.poly1d(coef)(x), "r--", label=f"Trend {tren_dekade:+.3f} {p.satuan}/decade")
        ax.set_xlabel("Year", weight="bold")
        ax.set_ylabel(f"{p.kode.upper()} ({p.satuan})", weight="bold")
        ax.grid(True, linestyle="--", alpha=0.4)
        ax.legend()
        ax.set_title(f"{p.nama_en}\nAnnual Mean — Indonesian Region ({tahun[0]}–{tahun[-1]})",
                     loc="left", fontsize=15, weight="bold")
        _footnote(fig, p)
        lokasi.simpan_figure(fig, tujuan, kf.dpi_resmi())
    finally:
        plt.close(fig)
