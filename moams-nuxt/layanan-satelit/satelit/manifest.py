"""Bangun `manifest.json` dari isi folder (DF-10) dan tulis secara atomik (DF-05)."""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone

from . import catatan, klim, lokasi, waktu
from . import konfigurasi as kf
from .jenis import Produk
from .job import umum
from .job.harian import tanggal_dari_nama
from .render import colorbar

VERSI_FORMAT = 1


def _tanggal_harian(p: Produk) -> list[date]:
    akar = lokasi.produk_dir(p.kode) / "harian"
    return sorted({t for f in akar.glob("*/*/*.grid.bin.gz") if (t := tanggal_dari_nama(p.kode, f.name))})


def _kondisi(p: Produk, akhir: date | None, run: dict | None) -> tuple[str, str | None]:
    """DF-06: ok | terlambat | peringatan | gagal | nonaktif."""
    if run and run.get("hasil") == "gagal":
        return "gagal", run.get("pesan")
    if akhir is None:
        return ("gagal", run.get("pesan")) if run else ("nonaktif", "Belum pernah diproses")
    batas = p.sumber.latensi_hari * 2 + 2                       # PL-15
    tertinggal = (waktu.hari_ini() - akhir).days
    if tertinggal > batas:
        return "terlambat", f"Data terakhir {akhir:%d-%m-%Y}, tertinggal {tertinggal} hari"
    if run and run.get("hasil") == "sebagian":
        return "peringatan", run.get("pesan")
    return "ok", None


def bangun_produk(p: Produk, runs: dict, sukses: dict) -> dict:
    tanggal = _tanggal_harian(p)
    akhir = tanggal[-1] if tanggal else None
    hilang = []
    if tanggal:
        ada = set(tanggal)
        hilang = [t.isoformat() for t in waktu.rentang(tanggal[0], akhir) if t not in ada][-90:]
    status_bulan = umum.baca_status_bulan(p)
    run = runs.get(p.kode)
    kondisi, pesan = _kondisi(p, akhir, run)

    ringkasan = None
    if akhir:
        isi = lokasi.baca_json(lokasi.ts_harian(p.kode, akhir.year)) or {"data": []}
        terakhir = next((d for d in reversed(isi["data"]) if d["t"] == akhir.isoformat()), None)
        if terakhir:
            ringkasan = {"tanggal": terakhir["t"], "rata_wilayah": terakhir.get("v"),
                         "anomali": terakhir.get("anom"), "klimatologi": terakhir.get("klim")}
            for kunci in ("maks", "min"):
                if terakhir.get(kunci):
                    v, lon, lat = terakhir[kunci]
                    ringkasan[kunci] = {"nilai": v, "lon": lon, "lat": lat}

    tahun_ts = sorted(int(f.stem.rsplit("_", 1)[1]) for f in
                      (lokasi.produk_dir(p.kode) / "timeseries").glob(f"{p.kode}_harian_*.json"))
    klim_ada = klim.tersedia(p) and lokasi.klim_siklus(p.kode).exists()
    tren_ada = bool(p.tren) and lokasi.tren(p.kode, "grid.bin.gz").exists()
    tampilan = [t for t in p.tampilan if not ((t == "anomali" and not klim.tersedia(p))
                                              or (t == "klimatologi" and not klim_ada)
                                              or (t == "tren" and not tren_ada))]
    return {
        "kode": p.kode,
        "nama": p.nama,
        "nama_en": p.nama_en,
        "deskripsi": p.deskripsi,
        "satuan": p.satuan,
        "desimal": p.desimal,
        "angka_penting": p.angka_penting,
        "bertanda": p.bertanda,
        "sintetis": p.sumber.jenis == "sintetis",
        "sumber": {"label": p.sumber.label, "dataset": p.sumber.dataset, "url": p.sumber.url,
                   "resolusi": p.sumber.resolusi, "latensi_hari": p.sumber.latensi_hari},
        "metode": {"rata_wilayah": p.metode_rata,
                   "klimatologi": p.klimatologi.periode if p.klimatologi else None,
                   "anomali": "log10(nilai / klimatologi)" if p.anomali_log else "nilai − klimatologi"},
        "tampilan": tampilan,
        "skala": {"nilai": colorbar.ke_manifest(p.skala),
                  "anomali": colorbar.ke_manifest(p.skala_anomali),
                  "tren": colorbar.ke_manifest(p.skala_tren)},
        "vektor": {"referensi": p.vektor.referensi, "satuan": "m/s"} if p.vektor else None,
        "tutup_darat": p.tutup_darat,
        "harian": {"awal": tanggal[0].isoformat() if tanggal else None,
                   "akhir": akhir.isoformat() if akhir else None,
                   "hilang": hilang, "png": kf.png_harian()},
        "bulanan": {"bulan": status_bulan,
                    "awal": next(iter(status_bulan), None),
                    "akhir": next(reversed(status_bulan), None) if status_bulan else None,
                    "final_terakhir": next((b for b in reversed(status_bulan)
                                            if status_bulan[b]["status"] == "final"), None)},
        "timeseries": {"tahun": tahun_ts},
        "klimatologi": {"tersedia": klim_ada, "periode": p.klimatologi.periode if p.klimatologi else None,
                        "sumber": umum.singkat(umum.sumber_klim(p)) if klim_ada else None},
        "tren": {"tersedia": tren_ada, "periode": umum.periode_tren(p) if tren_ada else None,
                 "sumber": "ERA5" if tren_ada else None},
        "ringkasan": ringkasan,
        "status": {"kondisi": kondisi, "pesan": pesan,
                   "terakhir_sukses": sukses.get(p.kode),
                   "terakhir_dicoba": run.get("selesai") if run else None},
    }


def bangun() -> dict:
    runs = catatan.run_terakhir_per_produk()
    sukses = catatan.sukses_terakhir_per_produk()
    return {
        "versi_format": VERSI_FORMAT,
        "dibuat": waktu.iso_utc(),
        "domain_tampilan": list(kf.DOMAIN_TAMPIL),
        "sintetis": kf.mode_sumber() == "sintetis",
        "peta_dasar": "_dasar/darat.json.gz" if lokasi.peta_dasar().exists() else None,
        "produk": {k: bangun_produk(kf.produk(k), runs, sukses) for k in kf.produk_aktif()},
    }


def tulis() -> dict:
    isi = bangun()
    lokasi.tulis_json(lokasi.manifest(), isi)
    return isi
