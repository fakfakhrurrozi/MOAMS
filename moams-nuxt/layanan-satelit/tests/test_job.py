"""Uji integrasi job dengan sumber sintetis (PRD 11 §3.2) dan kriteria AC-04, AC-05, AC-06."""
import hashlib
import json
from datetime import date

import numpy as np
import pytest
import xarray as xr

from satelit import lokasi, manifest, pengatur, unduh, waktu
from satelit import konfigurasi as kf
from satelit.job import bulanan, portal_lama, retensi, umum
from satelit.render import grid


def _jalankan(job, **kw):
    return {h.produk: h for h in pengatur.jalankan(job, **kw)}


def _manifest():
    return json.loads(lokasi.manifest().read_text(encoding="utf-8"))


def _hash(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def test_hari_normal_menghasilkan_semua_berkas(dengan_klim):
    hasil = _jalankan("harian")
    assert {h.hasil for h in hasil.values()} == {"sukses"}
    # HARI_MUNDUR_MAKS=3 dengan hari ini 11 Nov: SST (latensi 2) 7–9 Nov, OLR (latensi 6) 3–5 Nov
    assert hasil["sst"].tanggal_diproses == ["2026-11-07", "2026-11-08", "2026-11-09"]
    assert hasil["olr"].tanggal_diproses == ["2026-11-03", "2026-11-04", "2026-11-05"]
    t = date(2026, 11, 9)
    for jenis in ("overlay.png", "grid.bin.gz"):
        assert lokasi.harian("sst", t, jenis).exists()
    assert lokasi.harian("sla", date(2026, 11, 10), "vektor.json.gz").exists()
    assert not lokasi.harian("sst", t, "png").exists()             # SATELIT_PNG_HARIAN=false
    for jenis in ("png", "overlay.png", "grid.bin.gz", "nc"):
        assert lokasi.bulanan("sst", 2026, 11, jenis).exists()
    assert lokasi.anomali("sst", 2026, 11, "grid.bin.gz").exists()
    assert lokasi.anomali("chl", 2026, 11, "png").exists()
    assert not lokasi.anomali("ssh", 2026, 11, "png").exists()     # SSH tanpa klimatologi
    assert lokasi.klimatologi("olr", 7, "overlay.png").exists() and lokasi.klim_siklus("sst").exists()
    assert lokasi.tren("sst", "grid.bin.gz").exists()
    assert lokasi.grafik_harian("sst", 2026, 11).exists()
    assert not list(lokasi.akar().glob("raw/**/*.nc")), "raw harus dihapus setelah diproses"

    m = _manifest()
    sst = m["produk"]["sst"]
    assert m["sintetis"] is True and sst["sintetis"] is True
    assert sst["harian"] == {"awal": "2026-11-07", "akhir": "2026-11-09", "hilang": [], "png": False}
    assert sst["bulanan"]["bulan"]["2026-11"]["status"] == "sementara"
    assert sst["bulanan"]["bulan"]["2026-11"]["jumlah_hari"] == 3
    assert sst["tampilan"] == ["harian", "bulanan", "anomali", "klimatologi", "tren"]
    assert m["produk"]["ssh"]["tampilan"] == ["harian", "bulanan"]
    assert sst["status"]["kondisi"] == "ok"
    assert 24 < sst["ringkasan"]["rata_wilayah"] < 32 and sst["ringkasan"]["anomali"] is not None
    assert len(sst["skala"]["nilai"]["warna"]) == 256
    assert lokasi.manifest().stat().st_size < 100_000                # DF-09


def test_netcdf_bulanan_cf_dan_nama_variabel(dengan_klim):
    _jalankan("harian", produk=["sst", "sla"])
    with xr.open_dataset(lokasi.bulanan("sst", 2026, 11, "nc")) as ds:
        assert "sst" in ds and ds.attrs["status"] == "sementara" and ds.attrs["days"] == 3
        assert "Direktorat Meteorologi Maritim" in ds.attrs["institution"] and ds["sst"].attrs["units"] == "°C"
        rata = umum.rata_dari_nc(kf.produk("sst"), 2026, 11)
        assert "nilai" in rata
    with xr.open_dataset(lokasi.bulanan("sla", 2026, 11, "nc")) as ds:
        assert {"sla", "ugosa", "vgosa"} <= set(ds.data_vars)


def test_nilai_grid_sama_dengan_netcdf_bulanan(dengan_klim):
    """AC-10: nilai saat kursor diarahkan = nilai NetCDF di titik yang sama (dalam presisi)."""
    _jalankan("harian", produk=["olr"])
    kepala, nilai = grid.decode(lokasi.bulanan("olr", 2026, 11, "grid.bin.gz").read_bytes())
    with xr.open_dataset(lokasi.bulanan("olr", 2026, 11, "nc")) as ds:
        da = ds["olr"]
        for lat, lon in [(-5.5, 120.5), (2.5, 100.5), (-10.5, 140.5)]:
            asli = float(da.sel(lat=lat, lon=lon, method="nearest"))
            assert grid.nilai_di(kepala, nilai, lat, lon) == pytest.approx(asli, abs=0.01)


def test_idempoten_ulang_tanpa_perubahan(dengan_klim):
    """AC-04: menjalankan ulang tidak mengubah berkas dan tidak menggandakan time series."""
    _jalankan("harian", produk=["sst"])
    path_ts = lokasi.ts_harian("sst", 2026)
    jumlah = len(json.loads(path_ts.read_text(encoding="utf-8"))["data"])
    hash_grid = _hash(lokasi.harian("sst", date(2026, 11, 9), "grid.bin.gz"))
    kedua = _jalankan("harian", produk=["sst"])
    assert kedua["sst"].hasil == "tanpa_perubahan"
    _jalankan("harian", produk=["sst"], tanggal=date(2026, 11, 9), paksa=True)
    assert len(json.loads(path_ts.read_text(encoding="utf-8"))["data"]) == jumlah
    assert _hash(lokasi.harian("sst", date(2026, 11, 9), "grid.bin.gz")) == hash_grid


def test_bulan_final_tidak_ditimpa_tanpa_paksa(dengan_klim, monkeypatch):
    monkeypatch.setenv("SATELIT_HARI_INI", "2026-11-03")
    pengatur.jalankan("isi-mundur", produk=["sla"], dari=date(2026, 10, 1), sampai=date(2026, 10, 31))
    assert umum.baca_status_bulan(kf.produk("sla"))["2026-10"]["status"] == "final"   # lengkap → final
    path = lokasi.bulanan("sla", 2026, 10, "nc")
    sebelum = _hash(path)
    pengatur.jalankan("isi-mundur", produk=["sla"], dari=date(2026, 10, 30), sampai=date(2026, 11, 1))
    assert _hash(path) == sebelum


def test_tanggal_hilang_dicatat_bukan_galat(dengan_klim, monkeypatch):
    monkeypatch.setenv("SATELIT_SINTETIS_HILANG", "2026-11-08")
    hasil = _jalankan("harian", produk=["sst"])
    assert hasil["sst"].hasil == "sukses" and "2026-11-08" not in hasil["sst"].tanggal_diproses
    assert _manifest()["produk"]["sst"]["harian"]["hilang"] == ["2026-11-08"]
    monkeypatch.delenv("SATELIT_SINTETIS_HILANG")
    hasil = _jalankan("harian", produk=["sst"])                     # menyusul di run berikutnya
    assert hasil["sst"].tanggal_diproses == ["2026-11-08"]
    assert _manifest()["produk"]["sst"]["harian"]["hilang"] == []


def test_data_rusak_satu_tanggal_tidak_menghentikan_lainnya(dengan_klim, monkeypatch):
    from satelit.unduh import sintetis
    asli = sintetis.unduh

    def rusak(sumber, t, tujuan):
        if t == date(2026, 11, 9):
            tujuan.write_bytes(b"bukan netcdf")
            return
        asli(sumber, t, tujuan)

    monkeypatch.setattr(sintetis, "unduh", rusak)
    hasil = _jalankan("harian", produk=["sst"])
    assert hasil["sst"].hasil == "sebagian"
    assert hasil["sst"].tanggal_gagal == ["2026-11-09"]
    assert hasil["sst"].tanggal_diproses == ["2026-11-07", "2026-11-08"]
    assert _manifest()["produk"]["sst"]["status"]["kondisi"] == "peringatan"


def test_kredensial_ditolak_terisolasi_per_produk(dengan_klim, monkeypatch):
    """AC-05: OLR gagal karena kredensial, produk lain tetap terbit."""
    asli = unduh.tanggal_terakhir

    def palsu(sumber):
        if "ERA5" in sumber.dataset or "era5" in sumber.dataset:
            raise unduh.KredensialDitolak("Kredensial atau lisensi CDS ditolak")
        return asli(sumber)

    monkeypatch.setattr(unduh, "tanggal_terakhir", palsu)
    hasil = _jalankan("harian")
    assert hasil["olr"].hasil == "gagal" and "Kredensial" in hasil["olr"].pesan
    assert all(hasil[k].hasil == "sukses" for k in ("sst", "ssh", "sla", "chl"))
    m = _manifest()["produk"]
    assert m["olr"]["status"]["kondisi"] == "gagal" and m["sst"]["status"]["kondisi"] == "ok"


def test_pergantian_tahun(dengan_klim, monkeypatch):
    """AC-06: 31 Des → 1 Jan tanpa perubahan kode."""
    monkeypatch.setenv("SATELIT_HARI_INI", "2027-01-03")   # latensi SST 2 hari → data s.d. 1 Jan
    pengatur.jalankan("isi-mundur", produk=["sst"], dari=date(2026, 12, 30), sampai=date(2027, 1, 1))
    assert lokasi.ts_harian("sst", 2026).exists() and lokasi.ts_harian("sst", 2027).exists()
    status = umum.baca_status_bulan(kf.produk("sst"))
    assert status["2026-12"]["status"] == "sementara" and status["2027-01"]["status"] == "sementara"
    m = _manifest()["produk"]["sst"]
    assert m["harian"]["akhir"] == "2027-01-01" and m["timeseries"]["tahun"] == [2026, 2027]
    assert lokasi.harian("sst", date(2027, 1, 1), "grid.bin.gz").exists()


def test_putuskan_status_bulanan():
    assert bulanan.putuskan_status(31, 31, 3, False) == "final"
    assert bulanan.putuskan_status(25, 31, 5, False) is None          # tunggu
    assert bulanan.putuskan_status(29, 31, 15, False) == "final"      # ≥ 90%
    assert bulanan.putuskan_status(20, 31, 15, False) == "tidak_lengkap"
    assert bulanan.putuskan_status(20, 31, 4, True) == "tidak_lengkap"


def test_job_bulanan_tunda_lalu_tidak_lengkap(dengan_klim, monkeypatch):
    monkeypatch.setenv("SATELIT_HARI_INI", "2026-11-04")
    pengatur.jalankan("isi-mundur", produk=["chl"], dari=date(2026, 10, 1), sampai=date(2026, 10, 20))
    h = _jalankan("bulanan", produk=["chl"])["chl"]
    assert h.hasil == "tanpa_perubahan" and "Menunggu" in h.pesan
    monkeypatch.setenv("SATELIT_HARI_INI", "2026-11-15")
    h = _jalankan("bulanan", produk=["chl"])["chl"]
    assert h.hasil == "sukses" and "tidak_lengkap" in h.pesan
    assert _manifest()["produk"]["chl"]["bulanan"]["bulan"]["2026-10"]["status"] == "tidak_lengkap"
    h = _jalankan("bulanan", produk=["chl"])["chl"]
    assert h.hasil == "tanpa_perubahan"


def test_olr_finalisasi_mulai_tanggal_8(dengan_klim, monkeypatch):
    monkeypatch.setenv("SATELIT_HARI_INI", "2026-11-05")
    h = _jalankan("bulanan", produk=["olr"])["olr"]
    assert h.hasil == "tanpa_perubahan" and "tanggal 8" in h.pesan


def test_pemulihan_dari_netcdf(dengan_klim, monkeypatch):
    """OP-17: tampilan bulanan dibangun ulang dari NetCDF bila berkas harian sudah dihapus."""
    monkeypatch.setenv("SATELIT_HARI_INI", "2026-11-03")
    pengatur.jalankan("isi-mundur", produk=["ssh"], dari=date(2026, 10, 1), sampai=date(2026, 10, 31))
    for f in umum.hari_kerja(kf.produk("ssh"), 2026, 10):
        f.unlink()
    lokasi.bulanan("ssh", 2026, 10, "overlay.png").unlink()
    h = _jalankan("bulanan", produk=["ssh"], bulan="2026-10", paksa=True)["ssh"]
    assert h.hasil == "sukses" and "NetCDF" in h.pesan
    assert lokasi.bulanan("ssh", 2026, 10, "overlay.png").exists()


def test_retensi(dengan_klim, monkeypatch):
    monkeypatch.setenv("SATELIT_HARI_INI", "2026-11-03")
    pengatur.jalankan("isi-mundur", produk=["sst"], dari=date(2026, 10, 1), sampai=date(2026, 11, 2))
    p = kf.produk("sst")
    status = umum.baca_status_bulan(p)
    status["2026-10"]["diperbarui"] = "2026-10-01T00:00:00Z"        # final > 7 hari lalu
    lokasi.tulis_json(lokasi.status_bulan("sst"), status)
    monkeypatch.setenv("SATELIT_RETENSI_HARIAN", "20")
    monkeypatch.setenv("SATELIT_PRODUK_AKTIF", "sst")
    pengatur.jalankan("retensi")
    assert not umum.hari_kerja(p, 2026, 10), "field kerja bulan final harus dihapus"
    assert umum.hari_kerja(p, 2026, 11), "bulan berjalan tetap"
    assert not lokasi.harian("sst", date(2026, 10, 5), "grid.bin.gz").exists()
    assert lokasi.harian("sst", date(2026, 10, 20), "grid.bin.gz").exists()
    assert lokasi.bulanan("sst", 2026, 10, "nc").exists()             # arsip bulanan selamanya
    m = _manifest()["produk"]["sst"]
    assert m["harian"]["awal"] == "2026-10-14"                         # PL-20: manifest ikut
    assert lokasi.harian("sst", date.fromisoformat(m["harian"]["awal"]), "grid.bin.gz").exists()


def test_manifest_bisa_dibangun_ulang(dengan_klim):
    _jalankan("harian", produk=["sst", "chl"])
    lama = _manifest()
    lokasi.manifest().unlink()
    pengatur.jalankan("manifest")
    baru = _manifest()
    for m in (lama, baru):
        m.pop("dibuat")
    assert baru == lama


def test_portal_lama_nama_berkas_sama(dengan_klim, tmp_path, monkeypatch):
    _jalankan("harian", produk=["sst"])
    hasil = portal_lama.jalankan(tmp_path / "modis_portal", ["sst"])
    data = tmp_path / "modis_portal" / "satellite" / "sst" / "data"
    assert (data / "nrt" / "2026" / "sst_2026_11.png").exists()
    assert (data / "timeseries" / "nrt" / "sst_2026_11.png").exists()
    assert (data / "climatology" / "sst_jan.png").exists() and (data / "climatology" / "sst_dec.png").exists()
    assert (data / "timeseries" / "sst_climatology.png").exists()
    assert json.loads((data / "tersedia.json").read_text(encoding="utf-8"))["tahun"] == {"2026": [11]}
    assert hasil["sst"] == 15
    assert portal_lama.jalankan(tmp_path / "modis_portal", ["sst"])["sst"] == 0   # tidak menyalin ulang


def test_tahunan_tren_dari_tahun_data(dengan_klim, monkeypatch):
    p = kf.produk("sst")
    from satelit.unduh import sintetis
    lon, lat, _ = sintetis.bidang("analysed_sst", date(2025, 6, 1))
    m_lat = (lat >= -12) & (lat <= 10)
    m_lon = (lon >= 90) & (lon <= 145)
    LAT = np.broadcast_to(lat[m_lat][:, None], (m_lat.sum(), m_lon.sum()))
    # 10 tahun historis (2015–2024) dengan kenaikan 0,02 °C/tahun
    tahun = list(range(2015, 2025))
    hist = xr.DataArray(np.stack([28 + 0.02 * (t - 2015) + LAT * 0 for t in tahun]).astype("float32"),
                        dims=("tahun", "lat", "lon"), coords={"tahun": tahun, "lat": lat[m_lat], "lon": lon[m_lon]})
    lokasi.simpan_netcdf(hist.rename("nilai").to_dataset(), lokasi.klim_dir() / "sst_tahunan.nc")
    for m in range(1, 13):
        ds = xr.Dataset({"nilai": hist.isel(tahun=0) * 0 + 28 + 0.02 * 10})
        umum.bangun_bulanan(p, 2025, m, status="final", ds_rata=ds)
    h = _jalankan("tahunan", tahun=2025)["sst"]
    assert h.hasil == "sukses" and "2015–2025" in h.pesan
    with xr.open_dataset(lokasi.klim_dir() / "sst_trend.nc") as ds:
        assert ds.attrs["periode"] == "2015–2025"
        np.testing.assert_allclose(np.nanmean(ds["trend"].values), 0.2, atol=1e-3)
    assert lokasi.tren("sst", "tahunan.png").exists()
    assert _manifest()["produk"]["sst"]["tren"]["periode"] == "2015–2025"


def test_disk_hampir_penuh_menghentikan(dengan_klim, monkeypatch):
    monkeypatch.setenv("SATELIT_SISA_DISK_MIN_GB", "1000000")
    hasil = _jalankan("harian", produk=["sst"])
    assert hasil["sst"].hasil == "gagal" and "Disk" in hasil["sst"].pesan
    assert not list(lokasi.akar().glob("produk/sst/harian/**/*.gz"))


def test_status_produk_tidak_tertutup_run_bulanan(dengan_klim, monkeypatch):
    """Run bulanan 'tanpa perubahan' tidak boleh menutupi run harian yang gagal, dan bulan
    tanpa data sama sekali bukan kegagalan (temuan uji data asli OLR, 16 Nov 2026)."""
    monkeypatch.setenv("SATELIT_PRODUK_AKTIF", "olr")
    h = _jalankan("bulanan", bulan="2026-09")["olr"]
    assert h.hasil == "tanpa_perubahan" and "Tidak ada data" in h.pesan
    from satelit import unduh as u
    monkeypatch.setattr(u, "tanggal_terakhir", lambda s: (_ for _ in ()).throw(u.KredensialDitolak("Kredensial CDS ditolak")))
    assert _jalankan("harian")["olr"].hasil == "gagal"
    monkeypatch.undo()
    monkeypatch.setenv("SATELIT_PRODUK_AKTIF", "olr")
    for k, v in {"SATELIT_DATA_DIR": str(lokasi.akar()), "SATELIT_SUMBER": "sintetis", "SATELIT_HARI_INI": "2026-11-11",
                 "SATELIT_SINTETIS_RES": "1.0", "SATELIT_RESOLUSI_PANTAI": "110m", "SATELIT_DPI_RESMI": "40", "SATELIT_PNG_HARIAN": "false"}.items():
        monkeypatch.setenv(k, v)
    _jalankan("bulanan", bulan="2026-08")                     # tanpa perubahan, lebih baru
    assert _manifest()["produk"]["olr"]["status"]["kondisi"] == "gagal"
