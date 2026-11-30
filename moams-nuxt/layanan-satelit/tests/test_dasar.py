"""Uji nama berkas, unduh ulang, lock, penyaringan rahasia."""
from datetime import date

import pytest

from satelit import catatan, kunci, lokasi, unduh
from satelit import konfigurasi as kf


def test_nama_berkas_sesuai_prd(lingkungan):
    t = date(2026, 11, 10)
    akar = lokasi.akar()
    assert lokasi.harian("sst", t, "grid.bin.gz").relative_to(akar).as_posix() == \
        "produk/sst/harian/2026/11/sst_20261110.grid.bin.gz"
    assert lokasi.bulanan("sla", 2026, 10, "nc").relative_to(akar).as_posix() == "produk/sla/bulanan/2026/sla_2026_10.nc"
    assert lokasi.anomali("sst", 2026, 10, "png").relative_to(akar).as_posix() == "produk/sst/anomali/2026/ssta_2026_10.png"
    assert lokasi.klimatologi("chl", 3, "overlay.png").name == "chl_klim_03.overlay.png"
    assert lokasi.ts_harian("olr", 2026).name == "olr_harian_2026.json"


def test_produk_aktif_tolak_kode_asing(lingkungan, monkeypatch):
    monkeypatch.setenv("SATELIT_PRODUK_AKTIF", "sst,xyz")
    with pytest.raises(ValueError):
        kf.produk_aktif()


def test_label_sintetis_tidak_bisa_tertukar(lingkungan):
    assert "SINTETIS" in kf.produk("sst").sumber.label


class _ModulPalsu:
    def __init__(self, gagal_n, galat=RuntimeError):
        self.gagal_n, self.galat, self.panggil = gagal_n, galat, 0

    def unduh(self, sumber, t, tujuan):
        self.panggil += 1
        tujuan.write_bytes(b"sebagian")
        if self.panggil <= self.gagal_n:
            raise self.galat("putus")
        tujuan.write_bytes(b"ok")


def test_unduh_diulang_lalu_berhasil(lingkungan, monkeypatch, tmp_path):
    palsu = _ModulPalsu(2)
    monkeypatch.setattr(unduh, "_modul", lambda s: palsu)
    hasil = unduh.unduh(kf.produk("sst").sumber, date(2026, 11, 1), tmp_path / "a.nc")
    assert hasil.read_bytes() == b"ok" and palsu.panggil == 3
    assert not (tmp_path / "a.nc.part").exists()


def test_unduh_menyerah_setelah_dua_ulangan(lingkungan, monkeypatch, tmp_path):
    palsu = _ModulPalsu(5)
    monkeypatch.setattr(unduh, "_modul", lambda s: palsu)
    with pytest.raises(unduh.GagalUnduh):
        unduh.unduh(kf.produk("sst").sumber, date(2026, 11, 1), tmp_path / "b.nc")
    assert palsu.panggil == 3
    assert not (tmp_path / "b.nc").exists() and not (tmp_path / "b.nc.part").exists()


def test_data_belum_tersedia_tidak_diulang(lingkungan, monkeypatch, tmp_path):
    palsu = _ModulPalsu(5, unduh.DataBelumTersedia)
    monkeypatch.setattr(unduh, "_modul", lambda s: palsu)
    with pytest.raises(unduh.DataBelumTersedia):
        unduh.unduh(kf.produk("sst").sumber, date(2026, 11, 1), tmp_path / "c.nc")
    assert palsu.panggil == 1


def test_lock_global(lingkungan):
    with kunci.kunci_job("harian", "r1"):
        with pytest.raises(kunci.LockDipakai):
            with kunci.kunci_job("bulanan", "r2"):
                pass
    with kunci.kunci_job("bulanan", "r3"):      # dilepas setelah selesai
        pass


def test_lock_basi_diambil_alih(lingkungan):
    path = lokasi.akar() / ".lock-job"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text('{"pid": 999999, "waktu": 0, "job": "harian"}')
    with kunci.kunci_job("harian", "baru"):
        assert kunci.baca_info()["run_id"] == "baru"


def test_saring_rahasia(monkeypatch):
    monkeypatch.setenv("COPERNICUSMARINE_SERVICE_PASSWORD", "RahasiaSekali123")
    monkeypatch.setenv("CDSAPI_KEY", "abcd-1234-efgh")
    teks = catatan.saring("login RahasiaSekali123 gagal, key abcd-1234-efgh")
    assert "RahasiaSekali123" not in teks and "abcd-1234-efgh" not in teks and teks.count("***") == 2


# ------------------------------------------------- temuan dari uji data asli (16 Nov 2026)

def test_cmems_pilih_dataset_cadangan_di_luar_jendela_nrt(monkeypatch):
    """CHL NRT hanya ±11 hari terakhir; tanggal lebih lama diambil dari dataset MY."""
    from satelit.unduh import cmems
    rentang = {
        "nrt": (date(2026, 11, 4), date(2026, 11, 14)),
        "my": (date(1997, 9, 4), date(2026, 11, 8)),
    }
    monkeypatch.setattr(cmems, "_rentang", lambda ds, var: rentang[ds])
    from dataclasses import replace
    s = replace(kf.produk("chl").sumber, dataset="nrt", dataset_cadangan="my")
    assert cmems.pilih_dataset(s, date(2026, 11, 10)) == "nrt"
    assert cmems.pilih_dataset(s, date(2026, 10, 15)) == "my"
    with pytest.raises(unduh.DataBelumTersedia):
        cmems.pilih_dataset(s, date(2026, 11, 15))          # belum terbit
    tanpa = replace(s, dataset_cadangan=None)
    assert cmems.pilih_dataset(tanpa, date(2026, 10, 15)) == "nrt"   # biar toolbox yang menolak


def test_cmems_akhiran_nc_dari_toolbox(monkeypatch, tmp_path):
    """Toolbox menulis 'x.nc.part' sebagai 'x.nc.part.nc'; berkas harus tetap sampai di tujuan."""
    import sys, types
    from satelit.unduh import cmems
    monkeypatch.setattr(cmems, "pilih_dataset", lambda s, t: "ds")

    def subset(**kw):
        nama = kw["output_filename"]
        if not nama.endswith(".nc"):
            nama += ".nc"
        (tmp_path / nama).write_bytes(b"isi")

    monkeypatch.setitem(sys.modules, "copernicusmarine", types.SimpleNamespace(subset=subset))
    tujuan = tmp_path / "20261114.nc.part"
    cmems.unduh(kf.produk("sst").sumber, date(2026, 11, 14), tujuan)
    assert tujuan.read_bytes() == b"isi"
    assert not list(tmp_path.glob("*.part.nc"))
