"""Mengisi Template_Analysis.docx menjadi laporan kecelakaan kapal.

Template tetap sumber tata letak: judul, tabel identitas, gaya judul bernomor
(1. VAWS / 1.1 ...), bullet, paragraf gambar, dan keterangan gambar diambil
dari paragraf contoh di template lalu digandakan. Halaman catatan instruksi
di akhir template (petunjuk plot dan contoh) tidak ikut ke laporan.
"""
from __future__ import annotations

import copy
import io
import re
from pathlib import Path

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn
from docx.oxml import OxmlElement
from docx.shared import Cm, Pt, RGBColor
from docx.text.paragraph import Paragraph

import plot_template as pt
from isian import hitung, pilih_lintasan
from waktu_unit import fmt_waktu, zona

TEMPLATE = Path(__file__).with_name("templat") / "Template_Analysis.docx"
VERSI_GENERATOR = "laporan-template-1.7.0"
MERAH = RGBColor(0xB9, 0x1C, 0x1C)

# Urutan bagian narasi yang dapat diedit di website.
BAGIAN = [
    ("vaws_lokasi", "VAWS", "Lokasi Kapal Referensi"),
    ("vaws_tren", "VAWS", "Grafik Kecepatan dan Arah Angin"),
    # MAWS mencakup stasiun AWS Maritim (kode aset AWSM-) sejak keduanya digabung.
    ("maws_lokasi", "MAWS", "Lokasi Stasiun Referensi"),
    ("maws_tren", "MAWS", "Grafik Kecepatan dan Arah Angin"),
    ("hfr_array", "HF Radar Array", ""),
    ("hfr_mono", "HF Radar Monopoles", ""),
    ("xband", "Radar X-Band", ""),
    ("satelit", "SATELIT", ""),
]


def _teks_paragraf(p) -> str:
    return "".join(r.text for r in p.runs)


def _set_teks(p, teks: str):
    """Mengganti isi paragraf dengan mempertahankan format run pertama."""
    runs = p.runs
    if not runs:
        p.add_run(teks)
        return
    runs[0].text = teks
    runs[0].italic = None
    for r in runs[1:]:
        r._r.getparent().remove(r._r)


def _isi_placeholder(teks: str, f: dict) -> str:
    teks = re.sub(r"\s*\(mis\.[^)]*\)", "", teks)
    teks = teks.replace("(±6 jam dari waktu kejadian)", f"({f.get('Jendela_Jam', '±6 jam')} dari waktu kejadian)")
    return re.sub(r"\{([A-Za-z0-9_]+)\}", lambda m: str(f.get(m.group(1), m.group(0))), teks)


def _klon(prototipe, sebelum, induk=None):
    el = copy.deepcopy(prototipe)
    sebelum.addprevious(el)
    return Paragraph(el, induk)


def _tulis_runs(p, teks: str, rpr_normal, rpr_tebal):
    """Mengisi paragraf; bagian bertanda **...** ditulis tebal."""
    for r in list(p.runs):
        r._r.getparent().remove(r._r)
    for i, potong in enumerate(re.split(r"\*\*", teks)):
        if not potong:
            continue
        r = p.add_run(potong)
        sumber = rpr_tebal if i % 2 else rpr_normal
        if sumber is not None:
            lama = r._r.find(qn("w:rPr"))
            if lama is not None:
                r._r.remove(lama)
            r._r.insert(0, copy.deepcopy(sumber))
        r.bold = bool(i % 2)
        r.italic = None


def buat_docx_template(payload: dict) -> bytes:
    kasus, run, hasil, lap = payload["kasus"], payload["run"], payload["hasil"], payload["laporan"]
    zt = kasus["zonaTampilan"]
    tz, _ = zona(zt)
    hit = hitung(kasus, hasil, lap)
    kasus = {**kasus, "_pilihan": lap.get("pilihan") or {}}
    f = {**hit["isian"], **{k: v for k, v in (lap.get("isian") or {}).items() if v not in (None, "")}}
    narasi_edit = lap.get("narasi") or {}
    narasi = {k: (narasi_edit[k] if k in narasi_edit else v) for k, v in hit["narasi"].items()}
    sumber_diminta = set(kasus.get("sumber", []))

    doc = Document(str(TEMPLATE))
    body = doc.element.body
    par = doc.paragraphs

    # Paragraf contoh dari template (lihat struktur Template_Analysis.docx).
    def cari(pola, mulai=0):
        for p in par[mulai:]:
            if re.search(pola, _teks_paragraf(p)):
                return p
        raise ValueError(f"Template tidak memuat paragraf: {pola}")

    p_h1 = cari(r"^VAWS$")
    p_h2 = cari(r"^Lokasi Kapal Referensi")
    p_bul = cari(r"menjadi kapal referensi")
    p_img = cari(r"\[SISIPKAN GAMBAR 1")
    p_cap = cari(r"^Gambar 1\.")
    proto = {k: copy.deepcopy(v._p) for k, v in (("h1", p_h1), ("h2", p_h2), ("bul", p_bul), ("img", p_img), ("cap", p_cap))}
    rpr_bul = [copy.deepcopy(r._r.find(qn("w:rPr"))) for r in p_bul.runs[:4]]
    rpr_normal = next((x for x, r in zip(rpr_bul, p_bul.runs) if not r.bold), rpr_bul[0])
    rpr_tebal = next((x for x, r in zip(rpr_bul, p_bul.runs) if r.bold), rpr_bul[0])
    rpr_cap = [copy.deepcopy(r._r.find(qn("w:rPr"))) for r in p_cap.runs[:2]]

    # ---- Judul dan tabel identitas
    judul = par[0]
    _set_teks(judul, _isi_placeholder(_teks_paragraf(judul).replace("KECEKALAKAAN", "KECELAKAAN"), f).upper())
    for tabel in doc.tables[:1]:
        for row in tabel.rows:
            for cell in row.cells:
                for p in cell.paragraphs:
                    teks = _teks_paragraf(p)
                    if "{Radius_VAWS}" in teks:
                        _set_teks(p, f["Radius_Teks"])
                    elif "{" in teks or "(mis." in teks:
                        _set_teks(p, _isi_placeholder(teks, f))

    # ---- Hapus isi contoh setelah tabel; konten dibangun ulang dari prototipe.
    tabel_el = doc.tables[0]._tbl
    sect = body.find(qn("w:sectPr"))
    hapus = False
    for el in list(body):
        if el is tabel_el:
            hapus = True
            continue
        if hapus and el is not sect:
            body.remove(el)
    jangkar = body.makeelement(qn("w:p"), {})
    sect.addprevious(jangkar)

    # Status draft di bawah judul.
    if lap.get("status") != "FINAL":
        p = Paragraph(copy.deepcopy(par[1]._p), None)
        par[1]._p.addnext(p._p)
        _set_teks(p, "DRAFT — belum disahkan")
        for r in p.runs:
            r.font.size = Pt(10)
            r.font.color.rgb = MERAH

    nomor_gambar = [0]

    # Judul dan gambar ditahan bersama paragraf berikutnya supaya judul tidak tertinggal
    # sendirian di bawah halaman sementara gambarnya pindah ke halaman berikutnya.
    def judul1(teks):
        p = _klon(proto["h1"], jangkar)
        _set_teks(p, teks)
        p.paragraph_format.keep_with_next = True

    def judul2(teks):
        p = _klon(proto["h2"], jangkar)
        _set_teks(p, teks)
        p.paragraph_format.keep_with_next = True

    def bullet(teks):
        p = _klon(proto["bul"], jangkar)
        _tulis_runs(p, teks, rpr_normal, rpr_tebal)

    def kosong(tahan=False):
        el = body.makeelement(qn("w:p"), {})
        jangkar.addprevious(el)
        if tahan:
            Paragraph(el, None).paragraph_format.keep_with_next = True

    def gambar(png: bytes | None, keterangan: str, lebar_cm: float):
        if not png:
            return
        kosong(tahan=True)
        p = _klon(proto["img"], jangkar, doc._body)
        p.paragraph_format.keep_with_next = True
        for r in list(p.runs):
            r._r.getparent().remove(r._r)
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.add_run().add_picture(io.BytesIO(png), width=Cm(lebar_cm))
        nomor_gambar[0] += 1
        c = _klon(proto["cap"], jangkar)
        for r in list(c.runs):
            r._r.getparent().remove(r._r)
        for i, teks in enumerate((f"Gambar {nomor_gambar[0]}. ", keterangan)):
            r = c.add_run(teks)
            if rpr_cap[min(i, len(rpr_cap) - 1)] is not None:
                r._r.insert(0, copy.deepcopy(rpr_cap[min(i, len(rpr_cap) - 1)]))
            r.bold = i == 0
        kosong()

    nomor_tabel = [0]
    tabel_isi = hit.get("tabel") or {}

    def judul_tanpa_nomor(teks):
        p = _klon(proto["h1"], jangkar)
        ppr = p._p.pPr
        if ppr is not None and ppr.numPr is not None:
            ppr.remove(ppr.numPr)
        p.paragraph_format.left_indent = Cm(0)
        p.paragraph_format.first_line_indent = Cm(0)
        _set_teks(p, teks)
        p.paragraph_format.keep_with_next = True

    def tabel(data: dict | None, lebar_cm: list[float]):
        """Tabel data (judul, kolom, baris) dengan keterangan "Tabel n." di atasnya."""
        if not data or not data.get("baris"):
            return
        nomor_tabel[0] += 1
        c = _klon(proto["cap"], jangkar)
        for run in list(c.runs):
            run._r.getparent().remove(run._r)
        for i, teks in enumerate((f"Tabel {nomor_tabel[0]}. ", data["judul"])):
            run = c.add_run(teks)
            if rpr_cap[min(i, len(rpr_cap) - 1)] is not None:
                run._r.insert(0, copy.deepcopy(rpr_cap[min(i, len(rpr_cap) - 1)]))
            run.bold = i == 0
        c.paragraph_format.keep_with_next = True
        kolom = data["kolom"]
        t = doc.add_table(rows=1, cols=len(kolom))
        try:
            t.style = doc.tables[0].style
        except Exception:  # noqa: BLE001
            pass
        jangkar.addprevious(t._tbl)

        def isi_sel(sel, teks, tebal=False, abu=False):
            sel.text = ""
            par_sel = sel.paragraphs[0]
            run = par_sel.add_run(teks)
            run.font.size = Pt(8.5)
            run.bold = tebal
            if abu:
                run.font.color.rgb = RGBColor(0x64, 0x74, 0x8B)
            par_sel.paragraph_format.space_after = Pt(0)
            par_sel.paragraph_format.space_before = Pt(0)

        def arsir(sel, warna):
            tcpr = sel._tc.get_or_add_tcPr()
            shd = OxmlElement("w:shd")
            shd.set(qn("w:val"), "clear")
            shd.set(qn("w:color"), "auto")
            shd.set(qn("w:fill"), warna)
            tcpr.append(shd)

        for i, nama in enumerate(kolom):
            isi_sel(t.rows[0].cells[i], nama, tebal=True)
            arsir(t.rows[0].cells[i], "DCE8F5")
        for b in data["baris"]:
            row = t.add_row()
            if "grup" in b:
                sel = row.cells[0].merge(row.cells[-1])
                isi_sel(sel, b["grup"], tebal=True)
                arsir(sel, "F1F5F9")
                continue
            for i, teks in enumerate(b["sel"]):
                isi_sel(row.cells[i], teks, tebal=(i == 0), abu=bool(b.get("kosong")) and i > 0)
        # Lebar kolom tetap (Word dan LibreOffice membaca tblGrid dan lebar sel).
        t.autofit = False
        for i, kol in enumerate(t._tbl.tblGrid.findall(qn("w:gridCol"))[:len(lebar_cm)]):
            kol.set(qn("w:w"), str(int(Cm(lebar_cm[i]).twips)))
        for row in t.rows:
            for i, sel in enumerate(row._tr.tc_lst):
                if i < len(lebar_cm):
                    tcpr = sel.get_or_add_tcPr()
                    tcw = tcpr.find(qn("w:tcW"))
                    if tcw is None:
                        tcw = OxmlElement("w:tcW")
                        tcpr.insert(0, tcw)
                    rentang = sel.grid_span if hasattr(sel, "grid_span") else 1
                    tcw.set(qn("w:w"), str(int(sum(Cm(x).twips for x in lebar_cm[i:i + rentang]))))
                    tcw.set(qn("w:type"), "dxa")
        kosong()

    def bagian_bullet(kunci):
        for teks in narasi.get(kunci) or []:
            if teks.strip():
                bullet(teks.strip())

    semua_gambar = buat_gambar(kasus, hasil, f, tz)

    def gambar_bagian(kunci):
        for png, ket, lebar in semua_gambar.get(kunci, []):
            gambar(png, ket, lebar)

    # ---- Ringkasan eksekutif (tanpa nomor bab), sebelum bab sumber data
    if tabel_isi.get("ringkasan"):
        kosong()
        judul_tanpa_nomor("RINGKASAN EKSEKUTIF")
        tabel(tabel_isi["ringkasan"], [2.4, 3.4, 3.2, 2.7, 4.6])

    # ---- 1. VAWS, 2. MAWS (kode MAWS- dan AWSM-; hanya sumber yang diminta)
    for sumber, kunci, nama, sub1 in (("VAWS", "vaws", "VAWS", "Lokasi Kapal Referensi"),
                                      ("MAWS", "maws", "MAWS", "Lokasi Stasiun Referensi")):
        if sumber not in sumber_diminta:
            continue
        judul1(nama)
        judul2(sub1)
        gambar_bagian(f"{kunci}_lokasi")
        bagian_bullet(f"{kunci}_lokasi")
        if kunci == "maws":
            bagian_bullet("aws_lokasi")  # draft narasi sebelum AWS Maritim digabung ke MAWS
        # Sub-bagian grafik hanya dicetak bila ada grafik atau teksnya (tidak ada bila tanpa aloptama).
        kunci_grafik = [f"{kunci}_tren"] + (["aws_tren"] if kunci == "maws" else [])
        if any(semua_gambar.get(k) for k in kunci_grafik) or any((t or "").strip() for k in kunci_grafik for t in narasi.get(k) or []):
            judul2("Grafik Kecepatan dan Arah Angin")
            gambar_bagian(f"{kunci}_tren")
            for k in kunci_grafik:
                bagian_bullet(k)

    # ---- HF Radar Array, HF Radar Monopoles, dan Radar X-Band (hanya sumber yang diminta)
    for sumber, kunci, nama in (("HF_RADAR_ARRAY", "hfr_array", "HF Radar Array"),
                                ("HF_RADAR_MONOPOLES", "hfr_mono", "HF Radar Monopoles"),
                                ("XBAND", "xband", "Radar X-Band")):
        if sumber not in sumber_diminta:
            continue
        judul1(nama)
        gambar_bagian(kunci)
        bagian_bullet(kunci)

    # ---- SATELIT
    judul1("SATELIT")
    gambar_bagian("satelit")
    # Lebih dari satu lintasan satelit: rinciannya ditabelkan.
    tabel(tabel_isi.get("satelit"), [0.7, 2.1, 2.2, 2.9, 1.9, 2.4, 2.2, 1.9])
    bagian_bullet("satelit")

    # ---- Catatan analis
    if (lap.get("catatanAnalis") or "").strip():
        judul1("CATATAN ANALIS")
        for baris in lap["catatanAnalis"].splitlines():
            if baris.strip():
                bullet(baris.strip())

    # ---- Keterbatasan dan sumber data (blueprint: wajib ada pada laporan). Catatan teknis
    # per sumber dan status pengambilan data tetap ada di halaman hasil analisis website.
    judul1("KETERBATASAN DAN SUMBER DATA")
    for c in hit["lampiran"]["keterbatasan"]:
        bullet(c)

    # ---- Daftar istilah (hanya istilah sumber yang dipakai laporan)
    judul1("DAFTAR ISTILAH")
    for istilah, arti in hit["lampiran"]["istilah"]:
        bullet(f"**{istilah}**: {arti}")

    kosong()
    p = _klon(proto["bul"], jangkar)
    p._p.remove(p._p.find(qn("w:pPr")))  # tanpa bullet
    _tulis_runs(p, f"Dokumen dibuat otomatis oleh MOAMS pada {fmt_waktu(lap.get('dibuatPada'), zt)} "
                   f"({fmt_waktu(lap.get('dibuatPada'), 'UTC')}) · {kasus['nomor']} versi {lap['versi']} · "
                   f"{'FINAL' if lap.get('status') == 'FINAL' else 'DRAFT'} · run #{run['nomorRun']} · "
                   f"{hasil.get('pipelineVersion', '-')} / {VERSI_GENERATOR}.", rpr_normal, rpr_tebal)
    for r in p.runs:
        r.font.size = Pt(8)
        r.font.color.rgb = RGBColor(0x55, 0x60, 0x70)
    body.remove(jangkar)

    doc.core_properties.title = f"{kasus['nomor']} — Analisis Kecelakaan {f['Ship_Name']}"
    doc.core_properties.comments = f"run {run['id']}; {hasil.get('pipelineVersion')}; {VERSI_GENERATOR}"
    out = io.BytesIO()
    doc.save(out)
    return out.getvalue()


def buat_gambar(kasus: dict, hasil: dict, f: dict, tz: str) -> dict[str, list[tuple[bytes, str, float]]]:
    """Semua gambar laporan per bagian: (png, keterangan, lebar cm).

    Dipakai DOCX dan pratinjau di website, sehingga keduanya selalu sama.
    """
    sumber_diminta = set(kasus.get("sumber", []))
    out: dict[str, list] = {}
    if "VAWS" in sumber_diminta:
        hp = pt.peta_vaws(kasus, hasil)
        if hp:
            out["vaws_lokasi"] = [(hp[0], f"Lokasi AWS Kapal Referensi terhadap Kejadian ({f['Accident_Date']}, "
                                          f"{f.get('Obs_Time_VAWS', f['Accident_Time'])} {tz})", 15)]
            ts = pt.timeseries_angin(kasus, hasil, "VAWS", judul=f"Kecepatan & Arah Angin — Alat Ukur Cuaca di {pt.gabung(hp[1])}")
            if ts:
                out["vaws_tren"] = [(ts, f"Grafik Timeseries Data Angin dari AWS Kapal {pt.gabung(hp[1])}", 16)]
    if "MAWS" in sumber_diminta:
        # Satu peta dan satu grafik untuk stasiun MAWS dan AWS Maritim (kode AWSM-).
        hp = pt.peta_stasiun(kasus, hasil)
        if hp:
            out["maws_lokasi"] = [(hp[0], "Lokasi Stasiun MAWS Referensi terhadap Kejadian", 15)]
            ts = pt.timeseries_stasiun(kasus, hasil)
            if ts:
                out["maws_tren"] = [(ts, f"Grafik Timeseries Data Angin dari {pt.gabung(hp[1])}", 16)]
    for sumber, kunci, nama in (("HF_RADAR_ARRAY", "hfr_array", "HF Radar Array"), ("HF_RADAR_MONOPOLES", "hfr_mono", "HF Radar Monopoles"),
                                ("XBAND", "xband", "Radar X-Band")):
        if sumber not in sumber_diminta:
            continue
        hr = pt.timeseries_arus(kasus, hasil, sumber, nama)
        if hr:
            out[kunci] = [(hr[0], f"Grafik Timeseries Arus Permukaan dari {pt.gabung(hr[1])}", 16)]
    if "COPERNICUS_L3" in sumber_diminta:
        sat = []
        for lin in pilih_lintasan(kasus, hasil, "SAT_SWH"):
            swh = pt.peta_swh(kasus, lin)
            sat.append((swh[0], f"Tinggi Gelombang Signifikan Lintasan {swh[1]} (WAVE_GLO_PHY_SWH_L3_NRT_014_001)", 15))
        for lin in pilih_lintasan(kasus, hasil, "SAT_ANGIN"):
            scat = pt.peta_angin_satelit(kasus, lin)
            sat.append((scat[0], f"Angin Permukaan Scatterometer {scat[1]} (WIND_GLO_PHY_L3_NRT_012_002)", 15))
        if sat:
            out["satelit"] = sat
    return out


def buat_pratinjau(payload: dict) -> list[dict]:
    """Gambar laporan (PNG base64) untuk pratinjau di website, dengan pilihan aloptama yang sama."""
    import base64
    kasus, hasil, lap = payload["kasus"], payload["hasil"], payload.get("laporan") or {}
    hit = hitung(kasus, hasil, lap)
    kasus = {**kasus, "_pilihan": lap.get("pilihan") or {}}
    tz, _ = zona(kasus["zonaTampilan"])
    keluar = []
    for kunci, daftar in buat_gambar(kasus, hasil, hit["isian"], tz).items():
        for png, ket, lebar in daftar:
            keluar.append({"bagian": kunci, "keterangan": ket, "png": base64.b64encode(png).decode()})
    return keluar
