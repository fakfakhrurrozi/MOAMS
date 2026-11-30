"""Job tahunan (PRD 04 §4.3): rata-rata tahunan dan tren SST.

`klimatologi/<p>_tahunan.nc` (variabel `nilai`, dimensi tahun/lat/lon) berisi
rata-rata tahunan historis yang disalin sekali dari hasil notebook. Tiap tahun
yang 12 bulannya final ditambahkan, lalu tren dihitung ulang dengan tahun dari
data (MG-05).
"""
from __future__ import annotations

import logging
import time

import numpy as np
import xarray as xr

from .. import __version__, catatan, hitung, lokasi, waktu
from .. import konfigurasi as kf
from ..jenis import HasilRun
from ..render import grafik
from . import umum

log = logging.getLogger("satelit.job.tahunan")
TAHUN_MIN_TREN = 10


def jalankan(tahun: int | None = None, pemicu: str = "cli", run_id: str | None = None) -> list[HasilRun]:
    run_id = run_id or f"{waktu.sekarang_utc():%Y%m%dT%H%M%S}-tahunan"
    tahun = tahun or waktu.hari_ini().year - 1
    hasil = []
    for kode in kf.produk_aktif():
        p = kf.produk(kode)
        if not p.tren:
            continue
        mulai = time.monotonic()
        h = HasilRun(run_id=run_id, job="tahunan", produk=kode, mulai=waktu.iso_utc(), pemicu=pemicu,
                     versi=__version__)
        try:
            h.pesan = _proses(p, tahun)
            h.tanggal_diproses.append(str(tahun))
        except Exception as e:  # noqa: BLE001
            log.exception("tahunan %s gagal", kode)
            h.hasil, h.pesan = "gagal", f"{type(e).__name__}: {e}"[:300]
        h.selesai = waktu.iso_utc()
        h.durasi_s = round(time.monotonic() - mulai, 1)
        catatan.tulis_run(h)
        hasil.append(h)
    from .. import manifest
    manifest.tulis()
    return hasil


def _proses(p, tahun: int) -> str:
    status = umum.baca_status_bulan(p)
    bulan_final = [m for m in range(1, 13) if status.get(waktu.teks_bulan(tahun, m), {}).get("status") == "final"]
    if len(bulan_final) < 12:
        return f"Tahun {tahun} tidak dimasukkan ke tren: baru {len(bulan_final)}/12 bulan final"
    lapis = [umum.rata_dari_nc(p, tahun, m)["nilai"] for m in bulan_final]
    rata_tahun = xr.concat(lapis, "bulan").mean("bulan").expand_dims(tahun=[tahun])

    path = lokasi.klim_dir() / f"{p.kode}_tahunan.nc"
    if path.exists():
        with xr.open_dataset(path) as ds:
            lama = hitung.seragamkan(ds)["nilai"].load()
        lama = lama.drop_sel(tahun=[tahun], errors="ignore")
        rata_tahun = hitung.samakan_grid(rata_tahun.isel(tahun=0), lama.isel(tahun=0)).expand_dims(tahun=[tahun])
        tahunan = xr.concat([lama, rata_tahun], "tahun").sortby("tahun")
    else:
        tahunan = rata_tahun
    lokasi.simpan_netcdf(tahunan.rename("nilai").to_dataset(), path)

    if tahunan.sizes["tahun"] < TAHUN_MIN_TREN:
        return f"Rata-rata {tahun} disimpan; tren butuh ≥ {TAHUN_MIN_TREN} tahun (ada {tahunan.sizes['tahun']})"
    tren = hitung.tren_per_dekade(tahunan)
    th = tahunan["tahun"].values
    periode = f"{int(th.min())}–{int(th.max())}"
    ds_tren = tren.rename(p.tren.variabel).to_dataset()
    ds_tren.attrs["periode"] = periode
    lokasi.simpan_netcdf(ds_tren, lokasi.klim_dir() / p.tren.berkas)
    umum.pastikan_tren(p, paksa=True)
    seri = [hitung.rata_wilayah(hitung.potong(tahunan.sel(tahun=t), kf.DOMAIN_TAMPIL), True)[0] for t in th]
    tren_wilayah = float(np.polyfit(th.astype(float), seri, 1)[0] * 10)
    grafik.tahunan(p, [int(t) for t in th], seri, tren_wilayah, lokasi.tren(p.kode, "tahunan.png"))
    return f"Tren {periode} dihitung ulang ({tren_wilayah:+.3f} {p.satuan}/dekade)"
