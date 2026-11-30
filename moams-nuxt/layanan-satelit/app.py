"""Layanan pemrosesan produk satelit (PRD 06 §1). Hanya mendengar di 127.0.0.1:8096.

Job berjalan di satu thread latar; permintaan saat job berat berjalan → 409.
Jalankan dengan `uvicorn app:app --workers 1` agar status dalam proses berlaku.
"""
from __future__ import annotations

import logging
import re
import threading
from datetime import timedelta

from fastapi import FastAPI
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from satelit import __version__, catatan, cek, kunci, pengatur, waktu
from satelit import konfigurasi as kf

catatan.atur_logging()
log = logging.getLogger("satelit.app")
app = FastAPI(title="Layanan Produk Satelit", docs_url=None, redoc_url=None, openapi_url=None)

_kunci_proses = threading.Lock()
_berjalan: dict | None = None


class Permintaan(BaseModel):
    job: str
    produk: list[str] | None = None
    tanggal: str | None = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    bulan: str | None = Field(default=None, pattern=r"^\d{4}-\d{2}$")
    tahun: int | None = None
    paksa: bool = False
    pemicu: str = "jadwal"


def _galat(kode: int, pesan: str, **tambahan) -> JSONResponse:
    return JSONResponse({"galat": pesan, **tambahan}, status_code=kode)


@app.get("/kesehatan")
def kesehatan():
    return {
        "status": "ok",
        "versi": __version__,
        "sumber": kf.mode_sumber(),
        "kredensial": cek.kredensial(),
        "data_dir": cek.data_dir(),
        "klimatologi": cek.klimatologi(),
        "job_berjalan": _berjalan,
    }


def _kerja(job: str, run_id: str, opsi: dict) -> None:
    global _berjalan
    try:
        pengatur.jalankan(job, run_id=run_id, **opsi)
    except kunci.LockDipakai:
        log.warning("job %s dilewati: lock dipakai proses lain", job)
    except Exception:  # noqa: BLE001
        log.exception("job %s gagal", job)
    finally:
        with _kunci_proses:
            _berjalan = None


@app.post("/jalankan", status_code=202)
def jalankan(req: Permintaan):
    global _berjalan
    if req.job not in pengatur.JOB_VALID:
        return _galat(400, f"Job tidak dikenal: {req.job}")
    dikenal = kf.produk_aktif()
    if req.produk and (asing := [k for k in req.produk if k not in dikenal]):
        return _galat(400, f"Produk tidak dikenal: {', '.join(asing)}")
    if req.tanggal and req.job != "harian":
        return _galat(400, "tanggal hanya untuk job harian")
    if req.bulan and req.job != "bulanan":
        return _galat(400, "bulan hanya untuk job bulanan")
    opsi: dict = {"produk": req.produk, "paksa": req.paksa, "pemicu": re.sub(r"[^\w:.@-]", "", req.pemicu)[:60]}
    if req.tanggal:
        t = waktu.urai_tanggal(req.tanggal)
        if t < waktu.hari_ini() - timedelta(days=400) or t > waktu.hari_ini():
            return _galat(400, "Tanggal harus dalam 400 hari terakhir")
        opsi["tanggal"] = t
    if req.bulan:
        opsi["bulan"] = req.bulan
    if req.job == "tahunan":
        opsi = {"tahun": req.tahun, "pemicu": opsi["pemicu"]}
    elif req.job in ("retensi", "manifest"):
        opsi = {"pemicu": opsi["pemicu"]} if req.job == "retensi" else {}

    if req.job in pengatur.JOB_BERAT and kf.mode_sumber() != "sintetis":
        kr = cek.kredensial()
        if not kr["cmems"] and not kr["cds"]:
            return _galat(503, "Kredensial Copernicus Marine dan CDS belum diisi")

    with _kunci_proses:
        if _berjalan is not None:
            return _galat(409, f"Job {_berjalan['job']} sedang berjalan sejak {_berjalan['mulai']}",
                          run_id=_berjalan["run_id"])
        info_lock = kunci.baca_info()
        if info_lock and not kunci._basi(info_lock):
            return _galat(409, f"Job {info_lock.get('job')} sedang berjalan (proses lain)",
                          run_id=info_lock.get("run_id"))
        run_id = pengatur.buat_run_id(req.job)
        _berjalan = {"run_id": run_id, "job": req.job, "mulai": waktu.iso_utc(), "produk": req.produk}
    threading.Thread(target=_kerja, args=(req.job, run_id, opsi), daemon=True).start()
    return {"run_id": run_id, "job": req.job, "produk": req.produk or dikenal}


@app.get("/status")
def status():
    return {"job_berjalan": _berjalan, "terakhir": catatan.baca_run(30)}


@app.get("/run/{run_id}")
def run(run_id: str):
    baris = [r for r in catatan.baca_run(2000) if r.get("run_id") == run_id]
    if not baris:
        return _galat(404, "Run tidak ditemukan")
    return {"run_id": run_id, "produk": baris}
