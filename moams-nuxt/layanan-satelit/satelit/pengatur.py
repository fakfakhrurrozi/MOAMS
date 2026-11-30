"""Satu pintu menjalankan job (dipakai CLI dan API) dengan lock global (PL-23)."""
from __future__ import annotations

from datetime import date

from . import kunci, waktu
from .jenis import HasilRun

JOB_BERAT = {"harian", "bulanan", "tahunan", "isi-mundur", "render-ulang"}
JOB_VALID = JOB_BERAT | {"retensi", "manifest"}


def buat_run_id(job: str) -> str:
    return f"{waktu.sekarang_utc():%Y%m%dT%H%M%S}-{job}"


def jalankan(job: str, *, produk: list[str] | None = None, tanggal: date | None = None, bulan: str | None = None,
             tahun: int | None = None, dari: date | None = None, sampai: date | None = None, paksa: bool = False,
             pemicu: str = "cli", run_id: str | None = None) -> list[HasilRun]:
    if job not in JOB_VALID:
        raise ValueError(f"Job tidak dikenal: {job}")
    run_id = run_id or buat_run_id(job)
    if job == "manifest":
        from . import manifest
        manifest.tulis()
        return []
    with kunci.kunci_job(job, run_id):
        if job == "harian":
            from .job import harian
            return harian.jalankan(produk, tanggal=tanggal, paksa=paksa, pemicu=pemicu, run_id=run_id)
        if job == "isi-mundur":
            from .job import harian
            return harian.jalankan(produk, dari=dari, sampai=sampai, paksa=paksa, pemicu=pemicu, run_id=run_id)
        if job == "bulanan":
            from .job import bulanan
            return bulanan.jalankan(produk, bulan=bulan, paksa=paksa, pemicu=pemicu, run_id=run_id)
        if job == "render-ulang":
            from .job import render_ulang
            return render_ulang.jalankan(produk, pemicu=pemicu, run_id=run_id)
        if job == "tahunan":
            from .job import tahunan
            return tahunan.jalankan(tahun, pemicu=pemicu, run_id=run_id)
        from .job import retensi
        return retensi.jalankan(pemicu=pemicu, run_id=run_id)
