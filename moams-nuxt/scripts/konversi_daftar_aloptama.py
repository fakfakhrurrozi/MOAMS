"""Mengubah "Daftar Aloptama (1).xlsx" dan daftar kontak kru VAWS menjadi JSON.

Hasilnya, server/utils/daftar-aloptama.json, dibaca oleh migrasi
server/utils/migrations/daftar-aloptama.ts saat aplikasi dinyalakan. Migrasi
hanya mengisi field yang masih kosong, kecuali koordinat dua AWS Maritim yang
dikoreksi di lembar kerja ini.

Jalankan dari folder moams-nuxt:
  python scripts/konversi_daftar_aloptama.py \
    --aloptama "../Daftar Aloptama (1).xlsx" \
    --kontak "../Daftar Kontak Crew Kapal Project VAWS-1-23042026.xlsx"

Catatan susunan kolom lembar kerja (judul kolom tidak selalu sesuai isinya):
  - "AWS Existing": kolom ke-5 tanpa judul berisi UPT penanggung jawab,
    kolom "KONDISI ALAT" berisi tahun pengadaan, dan kolom "TAHUN PENGADAAN"
    berisi pabrikan dan model data logger.
  - "Lokasi MAWS": blok wilayah kedua (kolom 8-11) adalah wilayah terkoreksi;
    dua kolom LATITUDE/LONGITUDE terakhir bergeser antarbaris, jadi yang dipakai
    kolom LONGITUDE/LATITUDE pertama.
"""

from __future__ import annotations

import argparse
import json
import re
from datetime import date, datetime
from pathlib import Path
from typing import Any

from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parents[1]
KELUARAN = ROOT / "server" / "utils" / "daftar-aloptama.json"


def teks(v: Any) -> str:
    if v is None:
        return ""
    if isinstance(v, float) and v.is_integer():
        return str(int(v))
    return " ".join(str(v).replace("\xa0", " ").replace("�", "-").split())


def angka(v: Any) -> float | None:
    try:
        return float(str(v).strip())
    except (TypeError, ValueError):
        return None


def kunci(v: str) -> str:
    v = re.sub(r"^(MAWS|AWS MARITIM)\s+", "", teks(v).upper())
    return " ".join(re.sub(r"[^A-Z0-9]+", " ", v).split())


def tanggal(v: Any) -> str:
    if isinstance(v, (datetime, date)):
        return v.strftime("%Y-%m-%d")
    return ""


def kondisi(v: str) -> str:
    v = v.lower()
    if v.startswith("baik"):
        return "GOOD"
    if v.startswith("mati") or "rusak" in v:
        return "DAMAGED"
    if v:
        return "NEEDS_ATTENTION"
    return ""


def baca_jaringan(wb) -> list[dict]:
    """Sheet ringkasan: format data, interval, dan periode ketersediaan per jenis alat."""
    hasil, aktif = [], None
    for row in wb["Daftar Aloptama"].iter_rows(min_row=5, values_only=True):
        if teks(row[1]) == "Instruments":
            continue
        if row[1]:
            aktif = {
                "instrument": teks(row[1]),
                "parameters": [],
                "dataFormat": "; ".join(teks(b) for b in str(row[3] or "").splitlines() if teks(b)),
                "amount": int(row[4]) if angka(row[4]) else None,
                "dataInterval": teks(row[5]),
                "availability": teks(row[6]),
            }
            hasil.append(aktif)
        if aktif and row[2]:
            aktif["parameters"].append(teks(row[2]))
        if aktif and row[3] and not row[1]:
            tambahan = teks(row[3])
            if tambahan and tambahan not in aktif["dataFormat"]:
                aktif["dataFormat"] = f"{aktif['dataFormat']}; {tambahan}".strip("; ")
    return hasil


def baca_aws(wb) -> list[dict]:
    hasil = []
    for row in wb["AWS Existing"].iter_rows(min_row=2, values_only=True):
        if not row[1]:
            continue
        logger = teks(row[13])
        hasil.append({
            "bmkgId": teks(row[1]),
            "name": teks(row[2]),
            "port": teks(row[3]),
            "responsibleUnit": teks(row[4]),
            "district": teks(row[7]),
            "village": teks(row[8]),
            "latitude": angka(row[10]),
            "longitude": angka(row[11]),
            "procurementYear": int(row[12]) if angka(row[12]) else None,
            "logger": logger,
        })
    return hasil


def baca_dana_aws(wb) -> dict[str, str]:
    """Sheet "MAWS" (rekap peta) mencatat sumber dana AWS Maritim di kolom Keterangan."""
    hasil = {}
    for row in wb["MAWS"].iter_rows(min_row=2, values_only=True):
        if teks(row[1]) == "AWS Maritim" and teks(row[6]):
            lokasi = re.sub(r"^AWS PELABUHAN\s+", "", teks(row[2]).upper())
            hasil[" ".join(re.sub(r"[^A-Z0-9]+", " ", lokasi).split())] = teks(row[6])
    return hasil


def baca_maws(wb) -> list[dict]:
    hasil = []
    for row in wb["Lokasi MAWS"].iter_rows(min_row=2, values_only=True):
        if not row[1]:
            continue
        keterangan = teks(row[16])
        lahan = keterangan if re.search(r"PKS|Pinjam|izin|Lahan", keterangan, re.I) else ""
        hasil.append({
            "key": kunci(row[1]),
            "name": teks(row[1]),
            "port": teks(row[2]),
            "district": teks(row[9]),
            "village": teks(row[10]),
            "responsibleUnit": teks(row[11]),
            "condition": kondisi(teks(row[14])),
            "procurementYear": int(row[15]) if angka(row[15]) else None,
            "landStatus": lahan,
            "event": "" if lahan else keterangan,
        })
    return hasil


def baca_vaws(wb) -> list[dict]:
    hasil = []
    for row in wb["Lokasi VAWS"].iter_rows(min_row=2, values_only=True):
        if not row[1]:
            continue
        nomor = int(re.search(r"(\d+)$", teks(row[1])).group(1))
        keterangan = teks(row[5])
        hasil.append({
            "number": nomor,
            "vesselName": teks(row[2]),
            "installationDate": tanggal(row[4]),
            "pks": keterangan.upper() == "PKS",
            "event": "" if keterangan.upper() == "PKS" else keterangan,
            "operator": teks(row[6]),
        })
    return hasil


def baca_radar(wb) -> list[dict]:
    hasil = []
    for row in wb["Lokasi Radar"].iter_rows(min_row=2, values_only=True):
        row = tuple(row) + (None,) * (21 - len(row))
        if not row[1]:
            continue
        frekuensi = teks(row[14])
        if frekuensi and re.fullmatch(r"[\d.]+", frekuensi):
            frekuensi = f"{frekuensi} MHz"
        hasil.append({
            "name": teks(row[1]),
            "province": teks(row[2]),
            "district": teks(row[4]),
            "village": teks(row[5]),
            "responsibleUnit": teks(row[6]),
            "manufacturer": teks(row[9]),
            "condition": kondisi(teks(row[10])),
            "procurementYear": int(row[11]) if angka(row[11]) else None,
            "siteCode": teks(row[12]),
            "location": teks(row[13]),
            "frequency": frekuensi,
            "radarType": teks(row[15]),
            "purpose": teks(row[16]),
            "equipmentStatus": teks(row[17]),
            "fundingSource": teks(row[18]),
            "rangeCategory": teks(row[19]),
            "landStatus": teks(row[20]),
        })
    return hasil


def baca_float(wb) -> list[dict]:
    hasil = []
    for row in wb["FLOAT"].iter_rows(min_row=2, values_only=True):
        if not row[0]:
            continue
        hasil.append({
            "code": teks(row[0]),
            "name": teks(row[1]),
            "imei": teks(row[2]),
            "deploymentYear": int(row[5]) if angka(row[5]) else None,
            "manufacturer": teks(row[6]),
        })
    return hasil


def baca_kontak(berkas: Path) -> dict:
    ws = load_workbook(berkas, data_only=True).worksheets[0]
    kapal: dict[int, list[dict]] = {}
    kantor: list[dict] = []
    nomor, bagian_kantor = None, False
    for row in ws.iter_rows(min_row=3, values_only=True):
        if teks(row[1]) == "CP Office":
            bagian_kantor = True
            continue
        if bagian_kantor:
            if teks(row[1]) and teks(row[1]) != "Name":
                kantor.append({"name": teks(row[1]), "phone": teks(row[2]), "area": teks(row[3])})
            continue
        m = re.search(r"VAWS_0*(\d+)", teks(row[1]))
        if m:
            nomor = int(m.group(1))
        nama, telepon = teks(row[3]), teks(row[4])
        if nomor is None or not nama or not re.search(r"\d", telepon):
            # Baris tanpa nomor telepon (misalnya kapal tenggelam) dilewati.
            continue
        kapal.setdefault(nomor, []).append({
            "name": nama,
            "phone": telepon,
            "area": teks(row[5]),
            "vessel": teks(row[2]),
        })
    return {"vessels": kapal, "offices": kantor}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--aloptama", required=True, type=Path)
    ap.add_argument("--kontak", required=True, type=Path)
    ap.add_argument("--out", type=Path, default=KELUARAN)
    a = ap.parse_args()

    wb = load_workbook(a.aloptama, data_only=True)
    kontak = baca_kontak(a.kontak)
    hasil = {
        "version": "daftar-aloptama-2026-10",
        "sources": [a.aloptama.name, a.kontak.name],
        "networks": baca_jaringan(wb),
        "aws": baca_aws(wb),
        "awsFunding": baca_dana_aws(wb),
        "maws": baca_maws(wb),
        "vaws": baca_vaws(wb),
        "radar": baca_radar(wb),
        "floats": baca_float(wb),
        "vawsContacts": {str(k): v for k, v in sorted(kontak["vessels"].items())},
        "operatorOffices": kontak["offices"],
    }
    a.out.write_text(json.dumps(hasil, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"Ditulis: {a.out}")
    for nama in ("networks", "aws", "maws", "vaws", "radar", "floats"):
        print(f"  {nama}: {len(hasil[nama])}")
    print(f"  kontak kru: {sum(len(v) for v in kontak['vessels'].values())} orang untuk {len(kontak['vessels'])} kapal; kantor operator: {len(kontak['offices'])}")


if __name__ == "__main__":
    main()
