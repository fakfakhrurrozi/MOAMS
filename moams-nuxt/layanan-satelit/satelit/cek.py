"""Pemeriksaan kesiapan: kredensial, folder data, klimatologi, disk (`python -m satelit cek`)."""
from __future__ import annotations

import os
import shutil

from . import klim, lokasi
from . import konfigurasi as kf


def kredensial() -> dict[str, bool]:
    return {
        "cmems": bool(os.environ.get("COPERNICUSMARINE_SERVICE_USERNAME")
                      and os.environ.get("COPERNICUSMARINE_SERVICE_PASSWORD")),
        "cds": bool(os.environ.get("CDSAPI_KEY")),
    }


def data_dir() -> dict:
    akar = lokasi.akar()
    akar.mkdir(parents=True, exist_ok=True)
    uji = akar / ".uji-tulis"
    try:
        uji.write_text("ok")
        uji.unlink()
        dapat = True
    except OSError:
        dapat = False
    return {"dapat_ditulis": dapat, "sisa_gb": round(shutil.disk_usage(akar).free / 1e9, 1)}


def klimatologi() -> dict[str, bool]:
    return {k: klim.tersedia(kf.produk(k)) for k in kf.produk_aktif() if kf.produk(k).klimatologi}


def laporan() -> tuple[bool, list[str]]:
    baris, ok = [], True
    sintetis = kf.mode_sumber() == "sintetis"
    for nama, ada in kredensial().items():
        perlu = not sintetis and any(kf.produk(k).sumber.jenis == nama for k in kf.produk_aktif())
        baris.append(f"[{'OK' if ada else ('--' if not perlu else 'GAGAL')}] kredensial {nama}")
        ok &= ada or not perlu
    d = data_dir()
    baris.append(f"[{'OK' if d['dapat_ditulis'] else 'GAGAL'}] folder data {lokasi.akar()} (sisa {d['sisa_gb']} GB)")
    ok &= d["dapat_ditulis"] and d["sisa_gb"] >= kf.sisa_disk_min_gb()
    for k, ada in klimatologi().items():
        masalah = klim.periksa(kf.produk(k), kf.DOMAIN_TAMPIL) if ada else ["belum disalin"]
        baris.append(f"[{'OK' if not masalah else 'PERINGATAN'}] klimatologi {k}"
                     + ("" if not masalah else ": " + "; ".join(masalah)))
    if sintetis:
        baris.append("[INFO] SATELIT_SUMBER=sintetis — data uji, bukan observasi")
    return ok, baris
