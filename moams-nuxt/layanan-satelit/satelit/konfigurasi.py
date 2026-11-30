"""Registry produk dan konfigurasi dari environment (PRD 02 §4.4, 03).

Semua path diturunkan dari SATELIT_DATA_DIR (PL-01). Dataset ID bertanda ⚠ di
PRD 03 harus dicocokkan dengan katalog sumber sebelum dipakai produksi.
"""
from __future__ import annotations

import os
from dataclasses import replace
from pathlib import Path

from .jenis import Klimatologi, Produk, Skala, Sumber, Vektor

# (lon_min, lon_max, lat_min, lat_max)
DOMAIN_UNDUH = (90.0, 150.0, -15.0, 15.0)      # PR-01
DOMAIN_TAMPIL = (90.0, 145.0, -12.0, 10.0)     # PR-02 (extent notebook)


def _env(nama: str, bawaan: str) -> str:
    return os.environ.get(nama, bawaan)


def data_dir() -> Path:
    return Path(_env("SATELIT_DATA_DIR", "./data")).resolve()


def hari_mundur_maks() -> int:
    return int(_env("SATELIT_HARI_MUNDUR_MAKS", "10"))


def retensi_harian() -> int:
    return int(_env("SATELIT_RETENSI_HARIAN", "365"))   # K7: 1 tahun


def dpi_resmi() -> int:
    return int(_env("SATELIT_DPI_RESMI", "150"))


def png_harian() -> bool:
    return _env("SATELIT_PNG_HARIAN", "true").lower() in ("1", "true", "ya")


def resolusi_pantai() -> str:
    """Natural Earth untuk PNG resmi. Produksi 10m (PR-06); uji memakai 110m."""
    return _env("SATELIT_RESOLUSI_PANTAI", "10m")


def mode_sumber() -> str:
    """`asli` memakai Copernicus/CDS; `sintetis` membangkitkan data uji."""
    return _env("SATELIT_SUMBER", "asli")


def produk_aktif() -> list[str]:
    nilai = _env("SATELIT_PRODUK_AKTIF", "")
    kode = [k.strip() for k in nilai.split(",") if k.strip()] if nilai else list(_REGISTRY)
    tak_dikenal = [k for k in kode if k not in _REGISTRY]
    if tak_dikenal:
        raise ValueError(f"Produk tidak dikenal di SATELIT_PRODUK_AKTIF: {', '.join(tak_dikenal)}")
    return kode


def sisa_disk_min_gb() -> float:
    return float(_env("SATELIT_SISA_DISK_MIN_GB", "2"))


# --------------------------------------------------------------------- registry

def _kelvin_ke_celsius(da):
    return da - 273.15


def _ttr_ke_olr(da):
    # ttr ERA5: akumulasi J/m² per jam, negatif ke atas. Dibagi −3600 → W/m².
    # ⚠ PR-17: untuk dataset daily-statistics (daily_mean dari data per jam)
    # konvensinya diharapkan sama, tetapi wajib divalidasi sebelum produksi.
    return da / -3600.0


def _tetap(da):
    return da


_SKALA_ANOM_SST = Skala("balance", -2.0, 2.0, (-2, -1, 0, 1, 2),
                        label_kiri="Lebih dingin dari normal", label_kanan="Lebih hangat dari normal")

_REGISTRY: dict[str, Produk] = {
    "sst": Produk(
        kode="sst",
        nama="Suhu Permukaan Laut (SST)",
        nama_en="SEA SURFACE TEMPERATURE (SST)",
        satuan="°C",
        desimal=2,
        sumber=Sumber(
            jenis="cmems",
            label="Copernicus Marine Service — OSTIA L4 NRT",
            dataset="METOFFICE-GLO-SST-L4-NRT-OBS-SST-V2",   # diverifikasi 16 Nov 2026
            variabel=("analysed_sst",),
            latensi_hari=2,                                   # teramati: data H-2
            url="https://data.marine.copernicus.eu/product/SST_GLO_SST_L4_NRT_OBSERVATIONS_010_001",
            resolusi="0,05°",
        ),
        variabel_nilai="analysed_sst",
        konversi=_kelvin_ke_celsius,
        skala=Skala("thermal", 24.0, 32.0, (24, 26, 28, 30, 32)),
        skala_anomali=_SKALA_ANOM_SST,
        tampilan=("harian", "bulanan", "anomali", "klimatologi", "tren"),
        grid_resolusi=0.1,
        presisi_grid=0.01,
        klimatologi=Klimatologi("sst_climatology.nc", "sst", "1991–2020"),   # WMO (K6), ERA5 bulanan
        tren=Klimatologi("sst_trend.nc", "trend", "1982–2025"),
        skala_tren=Skala("balance", -0.5, 0.5, (-0.5, -0.25, 0, 0.25, 0.5), satuan="°C/dekade",
                         label_kiri="Mendingin", label_kanan="Menghangat"),
        judul_anomali_en="SEA SURFACE TEMPERATURE ANOMALY (SSTA)",
        footnote_anomali="Red = Warmer than normal | Blue = Cooler than normal",
        deskripsi="Suhu permukaan laut harian hasil analisis OSTIA (gabungan satelit dan in situ).",
    ),
    "ssh": Produk(
        kode="ssh",
        nama="Tinggi Muka Laut (SSH)",
        nama_en="SEA SURFACE HEIGHT (ADT) & GEOSTROPHIC VELOCITY",
        satuan="m",
        desimal=3,
        sumber=Sumber(
            jenis="cmems",
            label="Copernicus Marine Service — DUACS L4 NRT",
            dataset="cmems_obs-sl_glo_phy-ssh_nrt_allsat-l4-duacs-0.125deg_P1D",
            variabel=("adt", "ugos", "vgos", "sla", "ugosa", "vgosa"),
            latensi_hari=1,
            url="https://data.marine.copernicus.eu/product/SEALEVEL_GLO_PHY_L4_NRT_008_046",
            kunci_unduh="altimetri",                         # PL-16
            resolusi="0,125°",
        ),
        variabel_nilai="adt",
        konversi=_tetap,
        skala=Skala("viridis", 0.6, 1.6, (0.6, 0.8, 1.0, 1.2, 1.4, 1.6), langkah=0.05),
        vektor=Vektor("ugos", "vgos"),
        tampilan=("harian", "bulanan"),
        grid_resolusi=0.125,
        presisi_grid=0.001,
        deskripsi="Absolute Dynamic Topography (tinggi muka laut terhadap geoid) dan arus geostrofik.",
    ),
    "sla": Produk(
        kode="sla",
        nama="Anomali Tinggi Muka Laut (SLA)",
        nama_en="SEA LEVEL ANOMALY (SLA) & GEOSTROPHIC VELOCITY ANOMALY",
        satuan="m",
        desimal=3,
        bertanda=True,
        sumber=Sumber(
            jenis="cmems",
            label="Copernicus Marine Service — DUACS L4 NRT",
            dataset="cmems_obs-sl_glo_phy-ssh_nrt_allsat-l4-duacs-0.125deg_P1D",
            variabel=("adt", "ugos", "vgos", "sla", "ugosa", "vgosa"),
            latensi_hari=1,
            url="https://data.marine.copernicus.eu/product/SEALEVEL_GLO_PHY_L4_NRT_008_046",
            kunci_unduh="altimetri",
            resolusi="0,125°",
        ),
        variabel_nilai="sla",
        konversi=_tetap,
        skala=Skala("RdBu_r", -0.2, 0.2, (-0.2, -0.1, 0, 0.1, 0.2), langkah=0.02,
                    label_kiri="Lebih rendah dari rata-rata", label_kanan="Lebih tinggi dari rata-rata"),
        vektor=Vektor("ugosa", "vgosa"),
        tampilan=("harian", "bulanan"),
        grid_resolusi=0.125,
        presisi_grid=0.001,
        deskripsi="Anomali tinggi muka laut terhadap rata-rata 20 tahun DUACS dan anomali arus geostrofik.",
    ),
    "chl": Produk(
        kode="chl",
        nama="Klorofil-a (CHL)",
        nama_en="CHLOROPHYLL-A CONCENTRATION",
        satuan="mg/m³",
        desimal=2,
        angka_penting=2,
        sumber=Sumber(
            jenis="cmems",
            label="Copernicus Marine Service — GlobColour L4 gap-free NRT",
            dataset="cmems_obs-oc_glo_bgc-plankton_nrt_l4-gapfree-multi-4km_P1D",   # diverifikasi 16 Nov 2026
            # NRT hanya menyimpan ±11 hari terakhir; tanggal lebih lama dari MY (interim, ±8 hari tertinggal)
            dataset_cadangan="cmems_obs-oc_glo_bgc-plankton_my_l4-gapfree-multi-4km_P1D",
            variabel=("CHL",),
            latensi_hari=2,
            keterangan_nrt="NRT/MY",                         # tanggal lama berasal dari dataset MY
            url="https://data.marine.copernicus.eu/product/OCEANCOLOUR_GLO_BGC_L4_NRT_009_102",
            resolusi="4 km",
        ),
        variabel_nilai="CHL",
        konversi=_tetap,
        skala=Skala("turbo", 0.05, 10.0, (0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10), log=True),
        skala_anomali=Skala("balance", -0.5, 0.5, (-0.5, -0.25, 0, 0.25, 0.5), satuan="log₁₀ rasio",
                            label_kiri="Lebih rendah dari normal", label_kanan="Lebih tinggi dari normal"),
        anomali_log=True,
        tampilan=("harian", "bulanan", "anomali", "klimatologi"),
        grid_resolusi=0.1,
        presisi_grid=0.001,                     # log10
        klimatologi=Klimatologi("chl_climatology.nc", "CHL", "1998–2020"),   # WMO terdekat (data sejak 1997)
        judul_anomali_en="CHLOROPHYLL-A ANOMALY (log10 ratio)",
        footnote_anomali="Red = Higher than normal | Blue = Lower than normal",
        metode_rata="Rata-rata aritmetika, sel laut",
        deskripsi="Konsentrasi klorofil-a permukaan, indikator fitoplankton dan kesuburan perairan.",
        warna_grafik="#15803d",
    ),
    "olr": Produk(
        kode="olr",
        nama="Radiasi Gelombang Panjang Keluar (OLR)",
        nama_en="OUTGOING LONGWAVE RADIATION (OLR)",
        satuan="W/m²",
        desimal=0,
        sumber=Sumber(
            jenis="cds",
            label="Copernicus Climate Data Store — ERA5",
            dataset="derived-era5-single-levels-daily-statistics",   # ⚠ PR-00, PR-17
            variabel=("top_net_thermal_radiation",),
            latensi_hari=6,
            url="https://cds.climate.copernicus.eu/datasets/derived-era5-single-levels-daily-statistics",
            resolusi="0,25°",
            keterangan_nrt="ERA5T",
        ),
        variabel_nilai="ttr",
        konversi=_ttr_ke_olr,
        skala=Skala("thermal", 160.0, 280.0, (160, 180, 200, 220, 240, 260, 280)),
        skala_anomali=Skala("balance", -40.0, 40.0, (-40, -20, 0, 20, 40),
                            label_kiri="Konveksi lebih aktif", label_kanan="Konveksi lebih lemah"),
        tampilan=("harian", "bulanan", "anomali", "klimatologi"),
        grid_resolusi=0.25,
        presisi_grid=0.01,
        tutup_darat=False,
        klimatologi=Klimatologi("olr_climatology.nc", "olr", "1991–2020"),   # WMO (K6)
        judul_anomali_en="OUTGOING LONGWAVE RADIATION ANOMALY",
        footnote_anomali="Negative = More active convection | Positive = Suppressed convection",
        bulanan_mulai_tanggal=8,
        metode_rata="Rata-rata berbobot cos(lintang), semua sel (darat dan laut)",
        deskripsi="Radiasi gelombang panjang di puncak atmosfer; nilai rendah menandakan awan konvektif.",
        warna_grafik="#b45309",
    ),
}


def semua_produk() -> dict[str, Produk]:
    return dict(_REGISTRY)


def produk(kode: str) -> Produk:
    p = _REGISTRY.get(kode)
    if p is None:
        raise KeyError(f"Produk tidak dikenal: {kode}")
    if mode_sumber() == "sintetis":
        # Label jelas agar data uji tidak pernah dikira data asli.
        p = replace(p, sumber=replace(p.sumber, jenis="sintetis",
                                      label="DATA SINTETIS (uji) — bukan data observasi"))
    return p
