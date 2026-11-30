"""Job bulanan (PRD 04 §4.2): finalisasi bulan sebelumnya."""
from __future__ import annotations

import logging
import time

from .. import __version__, catatan, waktu
from .. import konfigurasi as kf
from ..jenis import HasilRun
from . import umum

log = logging.getLogger("satelit.job.bulanan")

BATAS_HARI_TUNGGU = 15        # PL-17: setelah tanggal ini bulan diputuskan
AMBANG_FINAL = 0.9            # PR-04


def putuskan_status(hari: int, total: int, tanggal_hari_ini: int, paksa: bool) -> str | None:
    """`final`, `tidak_lengkap`, atau None (tunda, data mungkin masih menyusul)."""
    if hari >= total:
        return "final"
    if tanggal_hari_ini >= BATAS_HARI_TUNGGU or paksa:
        return "final" if hari >= AMBANG_FINAL * total else "tidak_lengkap"
    return None


def jalankan(kode: list[str] | None = None, bulan: str | None = None, paksa: bool = False,
             pemicu: str = "cli", run_id: str | None = None) -> list[HasilRun]:
    run_id = run_id or f"{waktu.sekarang_utc():%Y%m%dT%H%M%S}-bulanan"
    kode = kode or kf.produk_aktif()
    sekarang = waktu.hari_ini()
    tahun, bln = waktu.urai_bulan(bulan) if bulan else waktu.bulan_sebelumnya(sekarang)
    teks = waktu.teks_bulan(tahun, bln)
    total = waktu.jumlah_hari(tahun, bln)
    hasil_semua = []

    for k in kode:
        p = kf.produk(k)
        mulai = time.monotonic()
        h = HasilRun(run_id=run_id, job="bulanan", produk=k, mulai=waktu.iso_utc(), pemicu=pemicu, versi=__version__)
        try:
            lama = umum.baca_status_bulan(p).get(teks, {})
            berkas = umum.hari_kerja(p, tahun, bln)
            if lama.get("status") in ("final", "tidak_lengkap") and not paksa:
                h.hasil, h.pesan = "tanpa_perubahan", f"{teks} sudah {lama['status']}"
            elif not bulan and sekarang.day < p.bulanan_mulai_tanggal:
                h.hasil, h.pesan = "tanpa_perubahan", f"Finalisasi {teks} mulai tanggal {p.bulanan_mulai_tanggal}"
            elif not berkas:
                rata = umum.rata_dari_nc(p, tahun, bln) if paksa else None
                if rata is None:
                    # Bulan tanpa data sama sekali (mis. produk baru mulai diproses
                    # sesudahnya) bukan kegagalan pipeline; kegagalan unduh harian
                    # sudah tercatat oleh job harian.
                    h.hasil, h.pesan = "tanpa_perubahan", f"Tidak ada data harian {teks}"
                else:   # pemulihan dari NetCDF bulanan (OP-17)
                    umum.bangun_bulanan(p, tahun, bln, status=lama.get("status", "final"), ds_rata=rata)
                    h.tanggal_diproses.append(teks)
                    h.pesan = "Dirender ulang dari NetCDF bulanan"
            else:
                status = putuskan_status(len(berkas), total, sekarang.day, paksa)
                if status is None:
                    h.hasil, h.pesan = "tanpa_perubahan", f"Menunggu data {teks} ({len(berkas)}/{total} hari)"
                else:
                    umum.bangun_bulanan(p, tahun, bln, status=status)
                    h.tanggal_diproses.append(teks)
                    h.pesan = f"{teks} {status} ({len(berkas)}/{total} hari)"
        except Exception as e:  # noqa: BLE001
            log.exception("bulanan %s gagal", k)
            h.hasil, h.pesan = "gagal", f"Finalisasi gagal: {type(e).__name__}: {e}"[:300]
        h.selesai = waktu.iso_utc()
        h.durasi_s = round(time.monotonic() - mulai, 1)
        catatan.tulis_run(h)
        hasil_semua.append(h)

    from .. import manifest
    manifest.tulis()
    return hasil_semua
