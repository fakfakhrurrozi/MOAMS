"""CLI `python -m satelit ...` (PRD 04 §3). Kode keluar PL-07: 0 sukses, 1 ada produk
gagal, 2 galat konfigurasi/kredensial, 3 lock sedang dipakai."""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

from . import catatan, cek, kunci, pengatur, waktu
from . import konfigurasi as kf


def _produk(teks: str | None) -> list[str] | None:
    return [k.strip() for k in teks.split(",") if k.strip()] if teks else None


def _kode_keluar(hasil) -> int:
    if any(h.hasil == "gagal" and h.pesan and ("Kredensial" in h.pesan or "kredensial" in h.pesan) for h in hasil):
        return 2
    return 1 if any(h.hasil == "gagal" for h in hasil) else 0


def _cetak(hasil) -> None:
    for h in hasil:
        print(f"{h.produk:4} {h.job:8} {h.hasil:16} {len(h.tanggal_diproses):3} diproses "
              f"{len(h.tanggal_gagal):2} gagal  {h.durasi_s:6.1f}s  {h.pesan or ''}")


def main(argv: list[str] | None = None) -> int:
    catatan.atur_logging()
    ap = argparse.ArgumentParser(prog="python -m satelit", description="Pipeline produk satelit maritim")
    sub = ap.add_subparsers(dest="perintah", required=True)

    a = sub.add_parser("harian", help="Proses hari terbaru (atau --tanggal)")
    a.add_argument("--produk"); a.add_argument("--tanggal"); a.add_argument("--paksa", action="store_true")
    a = sub.add_parser("isi-mundur", help="Backfill rentang tanggal (PL-08)")
    a.add_argument("--produk"); a.add_argument("--dari", required=True); a.add_argument("--sampai")
    a.add_argument("--paksa", action="store_true")
    a = sub.add_parser("bulanan", help="Finalisasi bulan (default bulan lalu)")
    a.add_argument("--produk"); a.add_argument("--bulan"); a.add_argument("--paksa", action="store_true")
    a = sub.add_parser("tahunan", help="Rata-rata tahunan dan tren")
    a.add_argument("--tahun", type=int)
    sub.add_parser("retensi", help="Hapus data lama sesuai kebijakan retensi")
    a = sub.add_parser("render-ulang", help="Bangun ulang semua tampilan dari berkas tersimpan (tanpa unduh)")
    a.add_argument("--produk")
    sub.add_parser("manifest", help="Bangun ulang manifest.json dari isi folder")
    sub.add_parser("cek", help="Periksa kredensial, folder, klimatologi")
    sub.add_parser("cek-klimatologi", help="Periksa berkas klimatologi")
    a = sub.add_parser("portal-lama", help="Fase 0: tulis PNG ke struktur modis_portal")
    a.add_argument("--keluaran", required=True); a.add_argument("--produk")
    a = sub.add_parser("sintetis-klimatologi", help="Buat klimatologi & tren SINTETIS untuk uji")
    a.add_argument("--produk")
    a = sub.add_parser("klimatologi-wmo", help="Hitung klimatologi WMO 1991–2020 (sekali jalan)")
    a.add_argument("--produk", default="sst,olr,chl")
    a.add_argument("--sumber", help="Folder berkas ERA5 bulanan (era5_sst_bulanan_*.nc, era5_olr_bulanan_*.nc)")

    arg = ap.parse_args(argv)
    try:
        kf.produk_aktif()
    except ValueError as e:
        print(e, file=sys.stderr)
        return 2

    if arg.perintah in ("cek", "cek-klimatologi"):
        ok, baris = cek.laporan()
        print("\n".join(b for b in baris if arg.perintah == "cek" or "klimatologi" in b))
        return 0 if ok else 2
    if arg.perintah == "portal-lama":
        from .job import portal_lama
        for k, n in portal_lama.jalankan(Path(arg.keluaran), _produk(arg.produk)).items():
            print(f"{k}: {n} berkas disalin")
        return 0
    if arg.perintah == "sintetis-klimatologi":
        from .unduh import sintetis
        from . import lokasi
        for k in _produk(arg.produk) or kf.produk_aktif():
            p = kf.produk(k)
            if p.klimatologi:
                print("dibuat", sintetis.buat_klimatologi(p, lokasi.klim_dir()))
            if p.tren:
                print("dibuat", sintetis.buat_tren(p, lokasi.klim_dir()))
        return 0

    if arg.perintah == "klimatologi-wmo":
        from . import klimatologi_wmo as kw
        sumber = Path(arg.sumber) if arg.sumber else kf.data_dir() / "sumber-klim"
        for k in _produk(arg.produk):
            if k == "chl":
                print("ditulis", kw.chl(kf.data_dir()))
            elif k in ("sst", "olr"):
                berkas = sorted(sumber.glob(f"era5_{k}_bulanan_*.nc"))
                if not berkas:
                    print(f"{k}: berkas ERA5 bulanan tidak ada di {sumber}", file=sys.stderr)
                    return 2
                hasil = kw.sst(berkas[-1]) if k == "sst" else [kw.olr(berkas[-1])]
                for h in hasil:
                    print("ditulis", h)
        return 0

    opsi = dict(produk=_produk(getattr(arg, "produk", None)), paksa=getattr(arg, "paksa", False))
    try:
        if arg.perintah == "harian":
            hasil = pengatur.jalankan("harian", tanggal=waktu.urai_tanggal(arg.tanggal) if arg.tanggal else None, **opsi)
        elif arg.perintah == "isi-mundur":
            hasil = pengatur.jalankan("isi-mundur", dari=waktu.urai_tanggal(arg.dari),
                                      sampai=waktu.urai_tanggal(arg.sampai) if arg.sampai else None, **opsi)
        elif arg.perintah == "bulanan":
            hasil = pengatur.jalankan("bulanan", bulan=arg.bulan, **opsi)
        elif arg.perintah == "tahunan":
            hasil = pengatur.jalankan("tahunan", tahun=arg.tahun)
        elif arg.perintah == "render-ulang":
            hasil = pengatur.jalankan("render-ulang", produk=_produk(arg.produk))
        elif arg.perintah == "retensi":
            hasil = pengatur.jalankan("retensi")
        else:
            pengatur.jalankan("manifest")
            print(f"manifest ditulis: {kf.data_dir() / 'manifest.json'}")
            return 0
    except kunci.LockDipakai as e:
        print(f"Lock dipakai: {e}", file=sys.stderr)
        return 3
    _cetak(hasil)
    return _kode_keluar(hasil)


if __name__ == "__main__":
    sys.exit(main())
