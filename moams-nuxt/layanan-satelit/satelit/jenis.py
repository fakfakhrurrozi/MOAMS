"""Tipe data registry produk dan hasil run (PRD 03 §5, 05 §8)."""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Callable, Optional

import xarray as xr


@dataclass(frozen=True)
class Skala:
    """Skala warna satu tampilan. `cmap` memakai nama cmocean (thermal, balance)
    atau nama matplotlib (viridis, RdBu_r, turbo)."""
    cmap: str
    vmin: float
    vmax: float
    ticks: tuple[float, ...]
    log: bool = False
    satuan: Optional[str] = None          # bila berbeda dari satuan produk (tren)
    label_kiri: Optional[str] = None      # keterangan ujung colorbar (anomali)
    label_kanan: Optional[str] = None
    langkah: Optional[float] = None       # level kontur tetap (SLA); None → 60 level


@dataclass(frozen=True)
class Vektor:
    u: str
    v: str
    jarang: int = 8                       # ambil tiap n sel (PNG resmi)
    jarang_peta: int = 2                  # medan arus untuk animasi/panah Leaflet (0,25°)
    referensi: float = 0.3                # m/s untuk legenda panah


@dataclass(frozen=True)
class Sumber:
    jenis: str                            # cmems | cds | sintetis
    label: str
    dataset: str
    variabel: tuple[str, ...]
    latensi_hari: int
    url: str = ""
    kunci_unduh: Optional[str] = None     # produk yang berbagi unduhan (ssh & sla)
    resolusi: str = ""
    keterangan_nrt: str = "NRT"
    # Dataset untuk tanggal di luar jendela NRT (CHL NRT hanya ±11 hari terakhir)
    dataset_cadangan: Optional[str] = None


@dataclass(frozen=True)
class Klimatologi:
    berkas: str                           # nama berkas di klimatologi/
    variabel: str
    periode: str


@dataclass(frozen=True)
class Produk:
    kode: str
    nama: str
    nama_en: str
    satuan: str
    desimal: int
    sumber: Sumber
    variabel_nilai: str                   # variabel sumber yang menjadi "nilai"
    konversi: Callable[[xr.DataArray], xr.DataArray]
    skala: Skala
    tampilan: tuple[str, ...]
    grid_resolusi: float                  # derajat (PR-11)
    presisi_grid: float                   # DF-12
    bertanda: bool = False
    angka_penting: Optional[int] = None   # CHL: 2 angka penting
    skala_anomali: Optional[Skala] = None
    anomali_log: bool = False             # CHL: log10(nilai/klim)
    vektor: Optional[Vektor] = None
    tutup_darat: bool = True              # OLR False: berlaku di darat juga
    klimatologi: Optional[Klimatologi] = None
    tren: Optional[Klimatologi] = None
    skala_tren: Optional[Skala] = None
    judul_anomali_en: Optional[str] = None
    footnote_anomali: Optional[str] = None
    bulanan_mulai_tanggal: int = 3        # PL-17 (OLR 8)
    deskripsi: str = ""
    metode_rata: str = "Rata-rata berbobot cos(lintang), sel laut"
    warna_grafik: str = "#005bac"


@dataclass
class HasilRun:
    run_id: str
    job: str
    produk: str
    mulai: str
    selesai: str = ""
    durasi_s: float = 0.0
    hasil: str = "sukses"                 # sukses | tanpa_perubahan | sebagian | gagal | dilewati_lock
    tanggal_diproses: list[str] = field(default_factory=list)
    tanggal_gagal: list[str] = field(default_factory=list)
    pesan: Optional[str] = None
    pemicu: str = "cli"
    versi: str = ""

    def ke_dict(self) -> dict:
        return dict(self.__dict__)
