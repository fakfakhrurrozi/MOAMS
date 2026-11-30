"""Langkah bersama job: render satu tampilan, time series, status bulan, klimatologi."""
from __future__ import annotations

import logging
from datetime import date
from functools import lru_cache
from pathlib import Path
from statistics import median

import numpy as np
import xarray as xr

from .. import __version__, hitung, klim, lokasi, waktu
from .. import konfigurasi as kf
from ..jenis import Produk, Skala
from ..render import grafik, grid, overlay, peta_resmi, vektor

log = logging.getLogger("satelit.job")


def berbobot(p: Produk) -> bool:
    return "berbobot" in p.metode_rata


def bulat(p: Produk, v: float | None, tambah: int = 2) -> float | None:
    return None if v is None else round(float(v), p.desimal + tambah)


# ------------------------------------------------------------------ render

def render_tampilan(p: Produk, da: xr.DataArray, skala: Skala, path_dasar, *, judul: str, subjudul: str,
                    png: bool = True, vektor_ds: xr.Dataset | None = None, grid_log: bool | None = None,
                    presisi: float | None = None, footnote_tambahan: str | None = None,
                    sumber_data: str | None = None) -> list[Path]:
    """`path_dasar(jenis)` → Path, misal lambda j: lokasi.bulanan(p.kode, 2026, 10, j)."""
    ditulis = []
    domain = kf.DOMAIN_TAMPIL
    lokasi.tulis_bytes(path_dasar("overlay.png"), overlay.buat(da, skala, domain, tutup_darat=p.tutup_darat))
    ditulis.append(path_dasar("overlay.png"))
    log10 = skala.log if grid_log is None else grid_log
    lokasi.tulis_bytes(path_dasar("grid.bin.gz"),
                       grid.encode(da, p.grid_resolusi, presisi or p.presisi_grid, log10=log10,
                                   tutup_darat=p.tutup_darat))
    ditulis.append(path_dasar("grid.bin.gz"))
    if vektor_ds is not None and p.vektor:
        lokasi.tulis_bytes(path_dasar("vektor.json.gz"), vektor.buat(vektor_ds, p.vektor))
        ditulis.append(path_dasar("vektor.json.gz"))
    if png:
        peta_resmi.gambar(p, da, skala, judul, subjudul, path_dasar("png"),
                          vektor=(vektor_ds, p.vektor) if (vektor_ds is not None and p.vektor) else None,
                          footnote_tambahan=footnote_tambahan, sumber_data=sumber_data)
        ditulis.append(path_dasar("png"))
    return ditulis


# ------------------------------------------------------------- peta dasar

def pastikan_peta_dasar(paksa: bool = False) -> bool:
    """GeoJSON daratan (Natural Earth, resolusi PNG resmi) untuk lapisan garis pantai MOAMS."""
    from ..render import darat
    tujuan = lokasi.peta_dasar()
    if tujuan.exists() and not paksa:
        return False
    lokasi.tulis_bytes(tujuan, darat.geojson())
    log.info("peta dasar daratan ditulis (%d KB)", tujuan.stat().st_size // 1024)
    return True


# ------------------------------------------------------------- klimatologi

@lru_cache(maxsize=16)
def _klim_wilayah(kode: str, path: str, mtime: float) -> tuple:
    p = kf.produk(kode)
    return tuple(klim.rata_wilayah_per_bulan(p, kf.DOMAIN_TAMPIL, berbobot(p)))


def klim_wilayah(p: Produk) -> list[float | None] | None:
    if not klim.tersedia(p):
        return None
    pth = klim.path(p)
    return list(_klim_wilayah(p.kode, str(pth), pth.stat().st_mtime))


def pastikan_klimatologi(p: Produk, paksa: bool = False) -> bool:
    """Render tampilan klimatologi sekali (atau bila berkas klimatologi lebih baru)."""
    if not klim.tersedia(p) or "klimatologi" not in p.tampilan:
        return False
    sumber_mtime = klim.path(p).stat().st_mtime
    penanda = lokasi.klim_siklus(p.kode)
    if not paksa and penanda.exists() and penanda.stat().st_mtime >= sumber_mtime:
        return False
    da_semua = hitung.potong(klim.muat(p), kf.DOMAIN_TAMPIL)
    sumber = sumber_klim(p)
    for m in range(1, 13):
        render_tampilan(
            p, da_semua.sel(month=m, drop=True), p.skala, lambda j, m=m: lokasi.klimatologi(p.kode, m, j),
            judul=p.nama_en, subjudul=f"Monthly Climatology ({p.klimatologi.periode}) — {waktu.BULAN_EN[m - 1]}",
            sumber_data=sumber,
        )
    grafik.siklus_klimatologi(p, klim_wilayah(p), p.klimatologi.periode, penanda)
    log.info("klimatologi %s dirender", p.kode)
    return True


def _attr(path: Path, kunci: str) -> str | None:
    if not path.exists():
        return None
    with xr.open_dataset(path) as ds:
        nilai = ds.attrs.get(kunci)
    return str(nilai) if nilai else None


def singkat(sumber: str | None) -> str | None:
    """'ERA5 monthly means sea_surface_temperature (360 bulan)' → 'ERA5'."""
    if not sumber:
        return None
    return sumber.split(" monthly")[0].split(" bulanan")[0].split(" (")[0].strip()


def sumber_klim(p: Produk) -> str | None:
    """Sumber klimatologi dari atribut berkas (mis. ERA5 / GlobColour MY), untuk footnote PNG."""
    return _attr(klim.path(p), "sumber") if klim.tersedia(p) else None


def periode_tren(p: Produk) -> str | None:
    if not p.tren:
        return None
    path = lokasi.klim_dir() / p.tren.berkas
    if path.exists():
        with xr.open_dataset(path) as ds:
            return str(ds.attrs.get("periode", p.tren.periode))
    return p.tren.periode


def pastikan_tren(p: Produk, paksa: bool = False) -> bool:
    if not p.tren or "tren" not in p.tampilan:
        return False
    sumber = lokasi.klim_dir() / p.tren.berkas
    if not sumber.exists():
        return False
    penanda = lokasi.tren(p.kode, "png")
    if not paksa and penanda.exists() and penanda.stat().st_mtime >= sumber.stat().st_mtime:
        return False
    with xr.open_dataset(sumber) as ds:
        da = hitung.potong(hitung.seragamkan(ds)[p.tren.variabel].load(), kf.DOMAIN_TAMPIL)
    render_tampilan(p, da, p.skala_tren, lambda j: lokasi.tren(p.kode, j),
                    judul=f"{p.nama_en.split(' (')[0]} TREND",
                    subjudul=f"({periode_tren(p)}) [{p.skala_tren.satuan}]", grid_log=False, presisi=0.001,
                    footnote_tambahan="Positive (Red) = Warming | Negative (Blue) = Cooling",
                    sumber_data=_attr(sumber, "sumber"))
    return True


# ------------------------------------------------------------- time series

def statistik_harian(p: Produk, ds: xr.Dataset, t: date) -> dict:
    v, n = hitung.rata_wilayah(ds["nilai"], berbobot(p))
    mm = hitung.maks_min(ds["nilai"])
    kw = klim_wilayah(p)
    k = kw[t.month - 1] if kw else None
    entri = {"t": t.isoformat(), "v": bulat(p, v), "klim": bulat(p, k), "anom": None, "n": n}
    if v is not None and k is not None:
        entri["anom"] = bulat(p, v - k)
    for kunci in ("maks", "min"):
        if mm[kunci]:
            entri[kunci] = [bulat(p, mm[kunci]["nilai"]), mm[kunci]["lon"], mm[kunci]["lat"]]
    return entri


def perbarui_ts_harian(p: Produk, entri: list[dict]) -> None:
    per_tahun: dict[int, list[dict]] = {}
    for e in entri:
        per_tahun.setdefault(int(e["t"][:4]), []).append(e)
    for tahun, baru in per_tahun.items():
        path = lokasi.ts_harian(p.kode, tahun)
        isi = lokasi.baca_json(path) or {"produk": p.kode, "tahun": tahun, "satuan": p.satuan,
                                          "metode": p.metode_rata, "data": []}
        data = {d["t"]: d for d in isi["data"]}
        for e in baru:
            data[e["t"]] = e                      # upsert → idempoten (AC-04)
        urut = [data[k] for k in sorted(data)]
        _tandai_ragu(urut)
        isi["data"] = urut
        lokasi.tulis_json(path, isi)


def _tandai_ragu(data: list[dict]) -> None:
    """`ragu` bila jumlah sel valid < 80% median bulan itu (PRD 05 §6.1)."""
    per_bulan: dict[str, list[int]] = {}
    for d in data:
        per_bulan.setdefault(d["t"][:7], []).append(d.get("n", 0))
    for d in data:
        med = median(per_bulan[d["t"][:7]])
        if med and d.get("n", 0) < 0.8 * med:
            d["ragu"] = True
        else:
            d.pop("ragu", None)


def ts_harian_bulan(p: Produk, tahun: int, bulan: int) -> list[dict]:
    isi = lokasi.baca_json(lokasi.ts_harian(p.kode, tahun)) or {"data": []}
    awalan = waktu.teks_bulan(tahun, bulan)
    return [d for d in isi["data"] if d["t"].startswith(awalan)]


# ------------------------------------------------------------- status bulan

def baca_status_bulan(p: Produk) -> dict:
    return lokasi.baca_json(lokasi.status_bulan(p.kode)) or {}


def tulis_status_bulan(p: Produk, bulan: str, status: str, hari: int, total: int) -> None:
    isi = baca_status_bulan(p)
    isi[bulan] = {"status": status, "jumlah_hari": hari, "hari_dalam_bulan": total, "diperbarui": waktu.iso_utc()}
    lokasi.tulis_json(lokasi.status_bulan(p.kode), dict(sorted(isi.items())))


def hari_kerja(p: Produk, tahun: int, bulan: int) -> list[Path]:
    return sorted(lokasi.kerja_harian_dir(p.kode).glob(f"{tahun:04d}{bulan:02d}??.nc"))


def buka_harian(path: Path) -> xr.Dataset:
    with xr.open_dataset(path) as ds:
        return ds.load()


# ------------------------------------------------------------- bulanan

def status_otomatis(tahun: int, bulan: int, hari: int, total: int) -> str:
    sekarang = waktu.hari_ini()
    if (tahun, bulan) >= (sekarang.year, sekarang.month):
        return "sementara"
    return "final" if hari >= total else "sementara"


def bangun_bulanan(p: Produk, tahun: int, bulan: int, status: str | None = None,
                   ds_rata: xr.Dataset | None = None) -> str:
    """Rata-rata bulanan dari berkas harian + semua tampilan bulan itu. Mengembalikan status."""
    teks = waktu.teks_bulan(tahun, bulan)
    total = waktu.jumlah_hari(tahun, bulan)
    berkas = hari_kerja(p, tahun, bulan)
    if ds_rata is None:
        if not berkas:
            raise FileNotFoundError(f"Tidak ada data harian {p.kode} {teks}")
        ds_rata = hitung.rata_bulanan([buka_harian(f) for f in berkas])
        hari = len(berkas)
    else:
        hari = int(baca_status_bulan(p).get(teks, {}).get("jumlah_hari", total))
    status = status or status_otomatis(tahun, bulan, hari, total)

    ds_simpan = ds_rata.copy()
    ds_simpan["nilai"].attrs.update(units=p.satuan, long_name=p.nama_en)
    ds_simpan.attrs.update({
        "title": f"{p.nama_en} — monthly mean {teks}",
        "institution": "Direktorat Meteorologi Maritim, BMKG",
        "source": f"{p.sumber.label} ({p.sumber.dataset})",
        "history": f"{waktu.iso_utc()} satelit {__version__}",
        "period": teks,
        "status": status,
        "days": hari,
        "climatology_period": p.klimatologi.periode if p.klimatologi else "",
        "references": p.sumber.url,
        "license": "Generated using E.U. Copernicus Marine Service / Copernicus Climate Change Service information",
        "Conventions": "CF-1.8",
    })
    # Nama variabel eksplisit untuk pengguna NetCDF (MG-09): sst, adt/ugos/vgos, ...
    ds_simpan = ds_simpan.rename(_nama_nc(p))
    enc = {v: {"zlib": True, "complevel": 4, "dtype": "float32"} for v in ds_simpan.data_vars}
    lokasi.simpan_netcdf(ds_simpan, lokasi.bulanan(p.kode, tahun, bulan, "nc"), enc)

    label_status = "" if status == "final" else f" (provisional, {hari}/{total} days)"
    subjudul = f"Monthly Mean — {waktu.judul_bulan_en(tahun, bulan)}{label_status}"
    render_tampilan(p, ds_rata["nilai"], p.skala, lambda j: lokasi.bulanan(p.kode, tahun, bulan, j),
                    judul=p.nama_en, subjudul=subjudul, vektor_ds=ds_rata if p.vektor else None)

    anom_rata = None
    if "anomali" in p.tampilan and klim.tersedia(p):
        k = klim.bulan_di_grid(p, bulan, ds_rata["nilai"])
        anom = hitung.anomali(ds_rata["nilai"], k, log=p.anomali_log)
        render_tampilan(p, anom, p.skala_anomali, lambda j: lokasi.anomali(p.kode, tahun, bulan, j),
                        judul=p.judul_anomali_en or f"{p.nama_en} ANOMALY",
                        subjudul=f"{waktu.judul_bulan_en(tahun, bulan)} (Relative to {p.klimatologi.periode})"
                                 f"{label_status}",
                        grid_log=False, presisi=0.001 if p.anomali_log else p.presisi_grid,
                        footnote_tambahan=f"{p.footnote_anomali}\nBaseline: {singkat(sumber_klim(p)) or 'climatology'} {p.klimatologi.periode}")

    harian = ts_harian_bulan(p, tahun, bulan)
    kw = klim_wilayah(p)
    k_bulan = kw[bulan - 1] if kw else None
    grafik.harian_bulan(p, harian, k_bulan, waktu.judul_bulan_en(tahun, bulan),
                        lokasi.grafik_harian(p.kode, tahun, bulan))
    v_bulan, _ = hitung.rata_wilayah(ds_rata["nilai"], berbobot(p))
    if v_bulan is not None and k_bulan is not None:
        anom_rata = v_bulan - k_bulan
    _perbarui_ts_bulanan(p, teks, v_bulan, anom_rata, harian, status, hari)
    tulis_status_bulan(p, teks, status, hari, total)
    return status


def _perbarui_ts_bulanan(p: Produk, teks: str, v, anom, harian: list[dict], status: str, hari: int) -> None:
    path = lokasi.ts_bulanan(p.kode)
    isi = lokasi.baca_json(path) or {"produk": p.kode, "satuan": p.satuan, "data": []}
    kw = klim_wilayah(p)
    isi["klimatologi"] = {"periode": p.klimatologi.periode, "nilai": [bulat(p, x) for x in kw]} if kw else None
    entri = {"b": teks, "v": bulat(p, v), "anom": bulat(p, anom), "status": status, "hari": hari}
    valid = [d for d in harian if d.get("v") is not None]
    if valid:
        maks = max(valid, key=lambda d: d["v"])
        mini = min(valid, key=lambda d: d["v"])
        entri.update(maks=maks["v"], maks_t=maks["t"], min=mini["v"], min_t=mini["t"])
    data = {d["b"]: d for d in isi["data"]}
    data[teks] = entri
    isi["data"] = [data[k] for k in sorted(data)]
    lokasi.tulis_json(path, isi)


def _nama_nc(p: Produk) -> dict[str, str]:
    nama = {"nilai": p.variabel_nilai if p.variabel_nilai in ("adt", "sla", "CHL") else p.kode}
    if p.vektor:
        nama.update(u=p.vektor.u, v=p.vektor.v)
    return nama


def rata_dari_nc(p: Produk, tahun: int, bulan: int) -> xr.Dataset | None:
    """Muat ulang NetCDF bulanan (pemulihan OP-17) dengan nama variabel internal."""
    path = lokasi.bulanan(p.kode, tahun, bulan, "nc")
    if not path.exists():
        return None
    with xr.open_dataset(path) as ds:
        balik = {v: k for k, v in _nama_nc(p).items() if v in ds}
        return ds.load().rename(balik)


def nilai_valid(da: xr.DataArray) -> bool:
    return bool(np.isfinite(da.values).any())
