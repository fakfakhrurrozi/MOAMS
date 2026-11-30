"""Bangun ulang semua tampilan dari berkas yang tersimpan, tanpa mengunduh ulang.

Dipakai setelah gaya tampilan berubah (mis. masker daratan, medan arus lebih rapat).
Sumber: field harian di kerja/ (selama belum dihapus retensi) dan NetCDF bulanan.
"""
from __future__ import annotations

import logging
import time

from .. import __version__, catatan, lokasi, waktu
from .. import konfigurasi as kf
from ..jenis import HasilRun
from . import umum
from .harian import tanggal_dari_nama

log = logging.getLogger("satelit.job.render_ulang")


def jalankan(kode: list[str] | None = None, png_harian: bool = False, pemicu: str = "cli",
             run_id: str | None = None) -> list[HasilRun]:
    run_id = run_id or f"{waktu.sekarang_utc():%Y%m%dT%H%M%S}-render-ulang"
    umum.pastikan_peta_dasar(paksa=True)
    hasil = []
    for k in kode or kf.produk_aktif():
        p = kf.produk(k)
        mulai = time.monotonic()
        h = HasilRun(run_id=run_id, job="render-ulang", produk=k, mulai=waktu.iso_utc(), pemicu=pemicu, versi=__version__)
        try:
            for f in sorted(lokasi.kerja_harian_dir(k).glob("*.nc")):
                t = tanggal_dari_nama(k, f"{k}_{f.stem}")
                if not t:
                    continue
                ds = umum.buka_harian(f)
                umum.render_tampilan(p, ds["nilai"], p.skala, lambda j, t=t: lokasi.harian(k, t, j),
                                     judul=p.nama_en, subjudul=f"Daily — {waktu.judul_tanggal_en(t)}",
                                     png=png_harian, vektor_ds=ds if p.vektor else None)
                h.tanggal_diproses.append(t.isoformat())
            for teks, info in umum.baca_status_bulan(p).items():
                y, m = waktu.urai_bulan(teks)
                if umum.hari_kerja(p, y, m):
                    umum.bangun_bulanan(p, y, m, status=info["status"])
                else:
                    rata = umum.rata_dari_nc(p, y, m)
                    if rata is not None:
                        umum.bangun_bulanan(p, y, m, status=info["status"], ds_rata=rata)
            umum.pastikan_klimatologi(p, paksa=True)
            umum.pastikan_tren(p, paksa=True)
            h.pesan = f"{len(h.tanggal_diproses)} hari dan {len(umum.baca_status_bulan(p))} bulan dirender ulang"
        except Exception as e:  # noqa: BLE001
            log.exception("render ulang %s gagal", k)
            h.hasil, h.pesan = "gagal", f"{type(e).__name__}: {e}"[:300]
        h.selesai = waktu.iso_utc()
        h.durasi_s = round(time.monotonic() - mulai, 1)
        catatan.tulis_run(h)
        hasil.append(h)
    from .. import manifest
    manifest.tulis()
    return hasil
