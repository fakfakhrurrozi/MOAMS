"""Layanan analisis Laporan Kecelakaan Kapal.

Dipanggil MOAMS (Nuxt) di localhost. Tidak menyimpan data dan tidak memegang
kredensial: MOAMS mengirim kasus + hasil run, layanan mengembalikan DOCX.
Sumber berat diambil di sini: Copernicus L3 dan HF Radar (SFTP). Adapter
X-Band menyusul setelah akses datanya tersedia.

Jalankan:  uvicorn app:app --host 127.0.0.1 --port 8095
"""
from __future__ import annotations

import logging
import os
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import Response

import copernicus
import hfradar
import radar_cek
import xband
from datetime import date
from isian import hitung
from laporan_template import BAGIAN, VERSI_GENERATOR, buat_docx_template as buat_docx, buat_pratinjau

log = logging.getLogger("layanan-analisis")


def _muat_env():
    """Membaca .env di samping app.py (lokal). Di Docker variabel datang dari env_file."""
    berkas = Path(__file__).with_name(".env")
    if not berkas.exists():
        return
    for baris in berkas.read_text(encoding="utf-8").splitlines():
        baris = baris.strip()
        if baris and not baris.startswith("#") and "=" in baris:
            kunci, nilai = baris.split("=", 1)
            os.environ.setdefault(kunci.strip(), nilai.strip())


_muat_env()
app = FastAPI(title="Layanan Analisis Kecelakaan Kapal", docs_url=None, redoc_url=None, openapi_url=None)

MAKS_PAYLOAD = 60 * 1024 * 1024


@app.get("/kesehatan")
def kesehatan():
    return {
        "ok": True,
        "versi": VERSI_GENERATOR,
        # Hanya menyatakan ada/tidaknya kredensial, tidak pernah nilainya.
        "copernicus": bool(os.environ.get("COPERNICUSMARINE_SERVICE_USERNAME") and os.environ.get("COPERNICUSMARINE_SERVICE_PASSWORD")),
        "hfradar": hfradar.terkonfigurasi(),
    }


@app.get("/radar/kemajuan")
async def radar_kemajuan():
    """Kemajuan pemeriksaan radar yang sedang berjalan (persen server selesai, berkas dibuka)."""
    return radar_cek.kemajuan()


@app.post("/sumber/xband")
async def sumber_xband(request: Request):
    """Arus permukaan Radar X-Band (HRC WaMoS) di sekitar kejadian, dari server data observasi."""
    payload = await request.json()
    if not xband.terkonfigurasi():
        raise HTTPException(503, "Kredensial server data observasi belum diisi pada layanan analisis")
    try:
        return await run_in_threadpool(xband.ambil, payload)
    except (KeyError, ValueError) as e:
        raise HTTPException(400, str(e))
    except Exception:  # noqa: BLE001
        log.exception("Pengambilan Radar X-Band gagal")
        raise HTTPException(500, "Pengambilan data Radar X-Band gagal")


@app.post("/sumber/hfradar")
async def sumber_hfradar(request: Request):
    payload = await request.json()
    if not hfradar.terkonfigurasi():
        raise HTTPException(503, "Kredensial HF Radar belum diisi pada layanan analisis")
    try:
        return await run_in_threadpool(hfradar.ambil, payload)
    except (KeyError, ValueError) as e:
        raise HTTPException(400, str(e))
    except Exception:  # noqa: BLE001
        log.exception("Pengambilan HF Radar gagal")
        raise HTTPException(500, "Pengambilan data HF Radar gagal")


@app.post("/sumber/copernicus")
async def sumber_copernicus(request: Request):
    payload = await request.json()
    if not os.environ.get("COPERNICUSMARINE_SERVICE_USERNAME"):
        raise HTTPException(503, "Kredensial Copernicus belum diisi pada layanan analisis")
    try:
        return await run_in_threadpool(copernicus.ambil, payload)
    except (KeyError, ValueError) as e:
        raise HTTPException(400, str(e))
    except Exception:  # noqa: BLE001
        log.exception("Pengambilan Copernicus gagal")
        raise HTTPException(500, "Pengambilan data Copernicus gagal")


@app.get("/hfradar/ketersediaan")
async def hfradar_ketersediaan(tanggal: str | None = None):
    """Ketersediaan data HF Radar satu hari UTC (bawaan: kemarin): 8 area Array dan 4 jaringan Monopoles
    (radial, total, NetCDF), mengikuti konfigurasi monitoring-hf-radar. Hanya menghitung berkas."""
    if not hfradar.terkonfigurasi():
        raise HTTPException(503, "Kredensial HF Radar belum diisi pada layanan analisis")
    try:
        return await run_in_threadpool(radar_cek.ketersediaan, tanggal)
    except ValueError:
        raise HTTPException(400, "Format tanggal harus YYYY-MM-DD")
    except Exception:  # noqa: BLE001
        log.exception("Ketersediaan HF Radar gagal")
        raise HTTPException(500, "Perhitungan ketersediaan HF Radar gagal")


@app.get("/radar/periksa")
async def radar_periksa(tanggal: str | None = None):
    """Pemeriksaan ketersediaan dan isi berkas semua radar satu hari UTC (bawaan: hari ini)."""
    if not radar_cek.terkonfigurasi():
        raise HTTPException(503, "Kredensial radar belum diisi pada layanan analisis")
    try:
        if tanggal:
            date.fromisoformat(tanggal)
    except ValueError:
        raise HTTPException(400, "Format tanggal harus YYYY-MM-DD")
    try:
        return await run_in_threadpool(radar_cek.periksa_berurutan, tanggal)
    except Exception:  # noqa: BLE001
        log.exception("Pemeriksaan radar gagal")
        raise HTTPException(500, "Pemeriksaan radar gagal")


@app.post("/laporan/isian")
async def laporan_isian(request: Request):
    """Nilai placeholder template dan narasi bawaan per bagian, untuk diedit analis di website."""
    payload = await request.json()
    try:
        h = hitung(payload["kasus"], payload["hasil"], payload.get("laporan") or {})
    except Exception:  # noqa: BLE001
        log.exception("Gagal menghitung isian laporan")
        raise HTTPException(500, "Gagal menyusun narasi bawaan")
    return {**h, "bagian": [{"kunci": k, "induk": a, "judul": b} for k, a, b in BAGIAN]}


@app.post("/laporan/plot")
async def laporan_plot(request: Request):
    """Gambar laporan yang sama persis dengan DOCX, untuk pratinjau di website."""
    payload = await request.json()
    try:
        return {"gambar": buat_pratinjau(payload)}
    except Exception:  # noqa: BLE001
        log.exception("Gagal membuat pratinjau plot")
        raise HTTPException(500, "Gagal membuat pratinjau plot")


@app.post("/laporan/docx")
async def laporan_docx(request: Request):
    if int(request.headers.get("content-length") or 0) > MAKS_PAYLOAD:
        raise HTTPException(413, "Payload terlalu besar")
    payload = await request.json()
    for kunci in ("kasus", "run", "hasil", "laporan"):
        if kunci not in payload:
            raise HTTPException(400, f"Payload tanpa '{kunci}'")
    try:
        isi = buat_docx(payload)
    except Exception:  # noqa: BLE001
        log.exception("Gagal membuat DOCX untuk run %s", payload.get("run", {}).get("id"))
        raise HTTPException(500, "Gagal membuat DOCX")
    return Response(isi, media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document")
