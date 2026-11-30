"""Job retensi (PRD 04 §4.4). Tidak menghapus apa pun yang dirujuk manifest (PL-20)."""
from __future__ import annotations

import logging
import time
from datetime import datetime, timedelta, timezone

from .. import __version__, catatan, lokasi, waktu
from .. import konfigurasi as kf
from ..jenis import HasilRun
from . import umum
from .harian import tanggal_dari_nama

log = logging.getLogger("satelit.job.retensi")

SIMPAN_KERJA_SETELAH_FINAL = timedelta(days=7)
SIMPAN_RUN_BULAN = 12


def jalankan(pemicu: str = "cli", run_id: str | None = None) -> list[HasilRun]:
    run_id = run_id or f"{waktu.sekarang_utc():%Y%m%dT%H%M%S}-retensi"
    mulai = time.monotonic()
    h = HasilRun(run_id=run_id, job="retensi", produk="*", mulai=waktu.iso_utc(), pemicu=pemicu, versi=__version__)
    dihapus = 0
    hari_ini = waktu.hari_ini()
    batas_harian = hari_ini - timedelta(days=kf.retensi_harian())
    sekarang = datetime.now(timezone.utc)

    # raw: sisa unduhan lebih dari 1 hari
    for f in lokasi.akar().glob("raw/*/*"):
        if time.time() - f.stat().st_mtime > 86400:
            f.unlink(missing_ok=True)
            dihapus += 1

    for kode in kf.produk_aktif():
        p = kf.produk(kode)
        # tampilan harian lebih lama dari jendela retensi
        for f in (lokasi.produk_dir(kode) / "harian").glob("*/*/*"):
            t = tanggal_dari_nama(kode, f.name)
            if t and t < batas_harian:
                f.unlink(missing_ok=True)
                dihapus += 1
        # field kerja harian: bulan final + 7 hari
        status = umum.baca_status_bulan(p)
        for f in lokasi.kerja_harian_dir(kode).glob("*.nc"):
            bulan = f"{f.stem[:4]}-{f.stem[4:6]}"
            info = status.get(bulan)
            if not info or info.get("status") not in ("final", "tidak_lengkap"):
                continue
            diperbarui = datetime.strptime(info["diperbarui"], "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
            if sekarang - diperbarui > SIMPAN_KERJA_SETELAH_FINAL:
                f.unlink(missing_ok=True)
                dihapus += 1
        _hapus_folder_kosong(lokasi.produk_dir(kode) / "harian")

    # log run lebih dari 12 bulan
    batas_run = (hari_ini.replace(day=1) - timedelta(days=31 * SIMPAN_RUN_BULAN)).strftime("%Y-%m")
    for f in lokasi.runs_dir().glob("*.jsonl"):
        if f.stem < batas_run:
            f.unlink(missing_ok=True)
            dihapus += 1

    h.pesan = f"{dihapus} berkas dihapus"
    h.hasil = "sukses" if dihapus else "tanpa_perubahan"
    h.selesai = waktu.iso_utc()
    h.durasi_s = round(time.monotonic() - mulai, 1)
    catatan.tulis_run(h)
    from .. import manifest
    manifest.tulis()
    return [h]


def _hapus_folder_kosong(akar) -> None:
    if not akar.exists():
        return
    for d in sorted((x for x in akar.rglob("*") if x.is_dir()), key=lambda x: len(x.parts), reverse=True):
        try:
            d.rmdir()
        except OSError:
            pass
