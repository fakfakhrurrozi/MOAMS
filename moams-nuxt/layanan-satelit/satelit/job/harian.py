"""Job harian (PRD 04 §4.1): unduh hari baru, simpan field harian, render, perbarui bulan berjalan."""
from __future__ import annotations

import logging
import shutil
import time
from datetime import date, datetime, timedelta

import xarray as xr

from .. import __version__, catatan, hitung, lokasi, unduh, waktu
from .. import konfigurasi as kf
from ..jenis import HasilRun, Produk
from . import umum

log = logging.getLogger("satelit.job.harian")


def _kunci_raw(p: Produk) -> str:
    return p.sumber.kunci_unduh or p.kode


def _tanggal_lokal(p: Produk) -> set[date]:
    akar = lokasi.produk_dir(p.kode) / "harian"
    return {t for f in akar.glob("*/*/*.grid.bin.gz") if (t := tanggal_dari_nama(p.kode, f.name))}


def tanggal_dari_nama(kode: str, nama: str) -> date | None:
    """`sst_20261110.grid.bin.gz` → date(2026, 11, 10)."""
    try:
        return datetime.strptime(nama[len(kode) + 1:len(kode) + 9], "%Y%m%d").date()
    except ValueError:
        return None


def daftar_tanggal(p: Produk, akhir_sumber: date, tanggal: date | None, dari: date | None,
                   sampai: date | None, paksa: bool) -> list[date]:
    if tanggal:
        calon = [tanggal]
    elif dari:
        calon = list(waktu.rentang(dari, min(sampai or akhir_sumber, akhir_sumber)))
    else:
        n = kf.hari_mundur_maks()
        calon = list(waktu.rentang(akhir_sumber - timedelta(days=n - 1), akhir_sumber))
    if paksa:
        return calon
    ada = _tanggal_lokal(p)
    return [t for t in calon if t not in ada]


def proses_tanggal(p: Produk, t: date) -> dict:
    """Unduh (atau pakai unduhan bersama), konversi, simpan, render satu tanggal."""
    raw = unduh.unduh(p.sumber, t, lokasi.raw(_kunci_raw(p), t))
    with xr.open_dataset(raw) as ds_sumber:
        ds = hitung.ke_harian(p, ds_sumber.load(), kf.DOMAIN_TAMPIL)
    if not umum.nilai_valid(ds["nilai"]):
        # Data NRT bisa terunduh sebelum produsen selesai mengisinya. Unduhan kosong tidak
        # disimpan, agar jadwal berikutnya mengunduh ulang (bukan memakai cache kosong selamanya).
        raw.unlink(missing_ok=True)
        raise ValueError(f"Data {t} kosong (semua NaN)")
    enc = {v: {"zlib": True, "complevel": 4} for v in ds.data_vars}
    lokasi.simpan_netcdf(ds, lokasi.kerja_harian(p.kode, t), enc)
    umum.render_tampilan(
        p, ds["nilai"], p.skala, lambda j: lokasi.harian(p.kode, t, j),
        judul=p.nama_en, subjudul=f"Daily — {waktu.judul_tanggal_en(t)}",
        png=kf.png_harian(), vektor_ds=ds if p.vektor else None,
    )
    return umum.statistik_harian(p, ds, t)


def jalankan(kode: list[str] | None = None, tanggal: date | None = None, paksa: bool = False,
             pemicu: str = "cli", run_id: str | None = None, dari: date | None = None,
             sampai: date | None = None) -> list[HasilRun]:
    run_id = run_id or f"{waktu.sekarang_utc():%Y%m%dT%H%M%S}-harian"
    kode = kode or kf.produk_aktif()
    hasil_semua: list[HasilRun] = []
    unduh.bersihkan_part(lokasi.akar())
    raw_dipakai: set = set()

    sisa_gb = shutil.disk_usage(lokasi.akar() if lokasi.akar().exists() else ".").free / 1e9
    for k in kode:
        p = kf.produk(k)
        mulai = time.monotonic()
        h = HasilRun(run_id=run_id, job="harian", produk=k, mulai=waktu.iso_utc(), pemicu=pemicu, versi=__version__)
        try:
            if sisa_gb < kf.sisa_disk_min_gb():
                raise RuntimeError(f"Disk hampir penuh (sisa {sisa_gb:.1f} GB)")
            akhir_sumber = unduh.tanggal_terakhir(p.sumber)
            daftar = daftar_tanggal(p, akhir_sumber, tanggal, dari, sampai, paksa)
            entri, bulan = [], set()
            for t in daftar:
                try:
                    entri.append(proses_tanggal(p, t))
                    h.tanggal_diproses.append(t.isoformat())
                    bulan.add((t.year, t.month))
                    raw_dipakai.add(lokasi.raw(_kunci_raw(p), t))
                except unduh.DataBelumTersedia:
                    log.info("%s %s belum tersedia", k, t)
                except unduh.KredensialDitolak:
                    raise
                except Exception as e:  # noqa: BLE001 — satu tanggal gagal, lanjut (PL-09)
                    log.warning("%s %s gagal: %s", k, t, e, exc_info=True)
                    h.tanggal_gagal.append(t.isoformat())
            if entri:
                umum.perbarui_ts_harian(p, entri)
            status_bulan = umum.baca_status_bulan(p)
            for (y, m) in sorted(bulan):
                if status_bulan.get(waktu.teks_bulan(y, m), {}).get("status") == "final" and not paksa:
                    continue
                umum.bangun_bulanan(p, y, m)
            umum.pastikan_peta_dasar()
            umum.pastikan_klimatologi(p)
            umum.pastikan_tren(p)
            if h.tanggal_gagal and h.tanggal_diproses:
                h.hasil = "sebagian"
                h.pesan = f"{len(h.tanggal_gagal)} tanggal gagal diproses"
            elif h.tanggal_gagal:
                h.hasil = "gagal"
                h.pesan = f"Semua tanggal gagal diproses ({', '.join(h.tanggal_gagal[:3])})"
            elif not h.tanggal_diproses:
                h.hasil = "tanpa_perubahan"
        except unduh.KredensialDitolak as e:
            h.hasil, h.pesan = "gagal", str(e)
        except Exception as e:  # noqa: BLE001 — galat per produk (AR-08)
            log.exception("produk %s gagal", k)
            h.hasil, h.pesan = "gagal", f"Pemrosesan gagal: {type(e).__name__}: {e}"[:300]
        h.selesai = waktu.iso_utc()
        h.durasi_s = round(time.monotonic() - mulai, 1)
        catatan.tulis_run(h)
        hasil_semua.append(h)

    for f in raw_dipakai:          # raw dihapus setelah semua produk pemakainya selesai
        f.unlink(missing_ok=True)
    from .. import manifest
    manifest.tulis()
    return hasil_semua
