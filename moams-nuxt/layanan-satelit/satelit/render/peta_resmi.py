"""PNG resmi gaya notebook (06_NRT / images_final_v3): judul, colorbar, footnote (PR-06..10)."""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
import xarray as xr

from .. import konfigurasi as kf
from .. import lokasi
from ..jenis import Produk, Skala, Vektor
from . import gaya


@lru_cache(maxsize=2)
def _fitur(resolusi: str):
    """Geometri Natural Earth dimuat sekali per proses (PL-27)."""
    import cartopy.feature as cfeature
    darat = cfeature.NaturalEarthFeature("physical", "land", resolusi, facecolor=gaya.WARNA_DARAT,
                                         edgecolor="none")
    pantai = cfeature.NaturalEarthFeature("physical", "coastline", resolusi, facecolor="none",
                                          edgecolor=gaya.WARNA_PANTAI)
    list(darat.geometries())
    list(pantai.geometries())
    return darat, pantai


def gambar(p: Produk, da: xr.DataArray, skala: Skala, judul: str, subjudul: str, tujuan: Path,
           vektor: tuple[xr.Dataset, Vektor] | None = None, footnote_tambahan: str | None = None,
           sumber_data: str | None = None) -> None:
    import cartopy.crs as ccrs

    proj = ccrs.PlateCarree()
    darat, pantai = _fitur(kf.resolusi_pantai())
    fig = plt.figure(figsize=gaya.UKURAN_PETA)
    try:
        ax = fig.add_axes(gaya.POSISI_PETA, projection=proj)
        lon_min, lon_max, lat_min, lat_max = kf.DOMAIN_TAMPIL
        ax.set_extent([lon_min, lon_max, lat_min, lat_max], crs=proj)

        data = da.values
        if skala.log:
            data = np.where(data > 0, data, np.nan)
        cf = ax.contourf(da.lon, da.lat, data, levels=gaya.levels(skala), cmap=gaya.cmap(skala.cmap),
                         norm=gaya.norm(skala), extend="both", transform=proj, zorder=1)

        if vektor is not None:
            ds, v = vektor
            s = v.jarang
            q = ax.quiver(ds.lon.values[::s], ds.lat.values[::s], ds["u"].values[::s, ::s], ds["v"].values[::s, ::s],
                          color="black", scale=30, width=0.0012, headwidth=3, pivot="middle",
                          transform=proj, zorder=2)
            ax.quiverkey(q, X=0.95, Y=-0.09, U=v.referensi, coordinates="axes", labelpos="W",
                         label=f"Geostrophic Velocity Scale: {v.referensi:g} m/s",
                         fontproperties={"weight": "bold", "size": 9})

        if p.tutup_darat:
            ax.add_feature(darat, zorder=3)
        ax.add_feature(pantai, linewidth=gaya.LEBAR_PANTAI, zorder=4)

        gl = ax.gridlines(draw_labels=True, linewidth=0.3, linestyle="--", color="black", alpha=0.3, zorder=5)
        gl.top_labels = False
        gl.right_labels = False
        gl.xlabel_style = {"size": 9}
        gl.ylabel_style = {"size": 9}

        fig.text(0.05, 0.93, judul, fontsize=16, weight="bold")
        fig.text(0.05, 0.89, subjudul, fontsize=11)

        cax = fig.add_axes(gaya.POSISI_COLORBAR)
        cbar = fig.colorbar(cf, cax=cax, orientation="horizontal", ticks=list(skala.ticks))
        cbar.ax.set_xticklabels([f"{t:g}" for t in skala.ticks])
        cbar.set_label(f"{p.nama_en.split(' (')[0].title()} ({gaya.label_satuan(p, skala)})", fontsize=10)

        catatan = f"Data: {sumber_data}\n{gaya.DIBUAT_OLEH}" if sumber_data else gaya.footnote(p)
        if footnote_tambahan:
            catatan = footnote_tambahan + "\n" + catatan
        # Footnote turun sesuai jumlah baris agar tidak bertumpuk dengan colorbar (bbox tight ikut melebar).
        baris = catatan.count("\n") + 1
        fig.text(0.05, 0.0 - 0.03 * max(0, baris - 2), catatan, fontsize=9, va="bottom")
        lokasi.simpan_figure(fig, tujuan, kf.dpi_resmi())
    finally:
        plt.close(fig)
